package com.werk.core.network

import com.werk.core.auth.SessionStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

/** The sync half of the API, an interface so [com.werk.core.sync.SyncEngine] is testable on the JVM. */
interface SyncApi {
    suspend fun push(ops: List<SyncOpDto>): List<SyncResultDto>
    suspend fun changes(since: String?): ChangesDto
}

/**
 * Thin client over OkHttp + kotlinx.serialization (no Retrofit: four endpoint
 * shapes do not earn a library). OkHttp handles gzip transparently.
 *
 * Throws [ApiException] for a typed server error and [java.io.IOException] when
 * there is no network — callers treat the latter as "offline", never as failure.
 */
class WerkApi(
    baseUrl: String,
    private val http: OkHttpClient,
    private val session: SessionStore,
    private val json: Json = defaultJson,
) : SyncApi {
    private val base = baseUrl.trimEnd('/')
    private val refreshLock = Mutex()

    suspend fun requestOtp(phone: String): OtpRequestResponse =
        call("POST", "/v1/auth/otp/request", buildJsonObject { put("phone", phone) }.toString(), auth = false)
            .let { json.decodeFromString(it) }

    suspend fun verifyOtp(phone: String, code: String, role: String): TokenPair =
        call(
            "POST", "/v1/auth/otp/verify",
            buildJsonObject { put("phone", phone); put("code", code); put("role", role) }.toString(),
            auth = false,
        ).let { json.decodeFromString(it) }

    suspend fun listJobs(cursor: String? = null): JobPage {
        val q = buildString {
            append("/v1/jobs?fields=compact")
            if (cursor != null) append("&cursor=").append(java.net.URLEncoder.encode(cursor, "UTF-8"))
        }
        return json.decodeFromString(call("GET", q))
    }

    suspend fun getJob(id: String): JobDto = json.decodeFromString(call("GET", "/v1/jobs/$id"))

    override suspend fun push(ops: List<SyncOpDto>): List<SyncResultDto> =
        json.decodeFromString<SyncPushResponse>(
            call("POST", "/v1/sync", json.encodeToString(SyncPushRequest.serializer(), SyncPushRequest(ops))),
        ).results

    override suspend fun changes(since: String?): ChangesDto {
        val url = "$base/v1/sync/changes".toHttpUrl().newBuilder()
            .apply { if (since != null) addQueryParameter("since", since) }
            .build()
        return json.decodeFromString(call("GET", url.toString().removePrefix(base)))
    }

    private suspend fun call(method: String, path: String, body: String? = null, auth: Boolean = true): String {
        val first = execute(method, path, body, if (auth) session.current?.accessToken else null)
        if (first.status != 401 || !auth) return first.unwrap()
        // Access tokens live 15 minutes; rotate once and retry.
        if (!refresh()) {
            session.clear()
            throw ApiException(401, "UNAUTHORIZED", "Please sign in again.")
        }
        return execute(method, path, body, session.current?.accessToken).unwrap()
    }

    private suspend fun refresh(): Boolean = refreshLock.withLock {
        val s = session.current ?: return false
        val res = execute(
            "POST", "/v1/auth/token/refresh",
            buildJsonObject { put("refresh_token", s.refreshToken) }.toString(), null,
        )
        if (res.status != 200) return false
        val pair = json.decodeFromString<TokenPair>(res.body)
        session.updateTokens(pair.accessToken, pair.refreshToken)
        true
    }

    private class Raw(val status: Int, val body: String)

    private fun Raw.unwrap(): String {
        if (status in 200..299) return body
        val err = runCatching { json.decodeFromString<ErrorBody>(body).error }.getOrNull()
        throw ApiException(status, err?.code ?: "HTTP_$status", err?.message ?: "")
    }

    private suspend fun execute(method: String, path: String, body: String?, token: String?): Raw =
        withContext(Dispatchers.IO) {
            val req = Request.Builder()
                .url(base + path)
                .header("Accept", "application/json")
                .apply { if (token != null) header("Authorization", "Bearer $token") }
                .method(method, body?.toRequestBody(JSON))
                .build()
            http.newCall(req).execute().use { Raw(it.code, it.body?.string().orEmpty()) }
        }

    companion object {
        private val JSON = "application/json".toMediaType()
        val defaultJson = Json {
            ignoreUnknownKeys = true
            explicitNulls = false
            coerceInputValues = true
        }
    }
}

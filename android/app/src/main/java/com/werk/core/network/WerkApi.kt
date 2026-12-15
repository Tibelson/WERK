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
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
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
) : SyncApi, com.werk.core.push.DevicesApi {
    private val base = baseUrl.trimEnd('/')
    private val refreshLock = Mutex()

    suspend fun requestOtp(phone: String): OtpRequestResponse =
        call("POST", "/v1/auth/otp/request", buildJsonObject { put("phone", phone) }.toString(), auth = false)
            .let { json.decodeFromString(it) }

    suspend fun verifyOtp(phone: String, code: String, role: String, inviteCode: String? = null): TokenPair =
        call(
            "POST", "/v1/auth/otp/verify",
            buildJsonObject {
                put("phone", phone); put("code", code); put("role", role)
                // Agent sign-up is invite-only; the server ignores it for other roles and existing accounts.
                if (role == "agent" && !inviteCode.isNullOrBlank()) put("invite_code", inviteCode.trim())
            }.toString(),
            auth = false,
        ).let { json.decodeFromString(it) }

    /** Browsing: [from] (ISO-8601) hides jobs that have already started. The server defaults it to now too. */
    suspend fun listJobs(cursor: String? = null, from: String? = null): JobPage =
        json.decodeFromString(call("GET", jobsPath(cursor, from)))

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

    // ── me ──
    suspend fun getMe(): MeDto = json.decodeFromString(call("GET", "/v1/me"))

    suspend fun updateMe(update: MeUpdateDto): MeDto =
        json.decodeFromString(call("PATCH", "/v1/me", json.encodeToString(MeUpdateDto.serializer(), update)))

    /** DELETE /v1/me (204). Online only; 409 ACCOUNT_HAS_ACTIVE_WORK comes back as an [ApiException]. */
    suspend fun deleteMe() {
        call("DELETE", "/v1/me")
    }

    override suspend fun putDevice(token: String) {
        call("PUT", "/v1/me/devices", json.encodeToString(DeviceTokenDto.serializer(), DeviceTokenDto("android", token)))
    }

    override suspend fun deleteDevice(token: String) {
        call("DELETE", "/v1/me/devices", buildJsonObject { put("token", token) }.toString())
    }

    /** Multipart; the image is already compressed to ~150 KB. The ID number is never logged. */
    suspend fun submitVerification(idType: String, idNumber: String, jpeg: ByteArray, consent: Boolean): VerificationDto {
        val body = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("id_type", idType)
            .addFormDataPart("id_number", idNumber)
            .addFormDataPart("consent", consent.toString())
            .addFormDataPart("image", "id.jpg", jpeg.toRequestBody(JPEG))
            .build()
        return json.decodeFromString(callBody("POST", "/v1/verifications", body))
    }

    // ── poster ──
    suspend fun createJob(job: JobCreateDto): JobDto =
        json.decodeFromString(call("POST", "/v1/jobs", json.encodeToString(JobCreateDto.serializer(), job)))

    suspend fun listApplicants(jobId: String, cursor: String? = null): ApplicantPage =
        json.decodeFromString(call("GET", "/v1/jobs/$jobId/applications" + cursorQuery(cursor, first = true)))

    suspend fun acceptApplication(applicationId: String, idempotencyKey: String): AgreementDto =
        json.decodeFromString(
            call("POST", "/v1/applications/$applicationId/accept", "{}", headers = mapOf(IDEMPOTENCY to idempotencyKey)),
        )

    suspend fun rejectApplication(applicationId: String, idempotencyKey: String): ApplicationDto =
        json.decodeFromString(
            call("POST", "/v1/applications/$applicationId/reject", "{}", headers = mapOf(IDEMPOTENCY to idempotencyKey)),
        )

    // ── agent ──
    suspend fun agentWorkers(cursor: String? = null): RegisteredWorkerPage =
        json.decodeFromString(call("GET", "/v1/agent/workers" + cursorQuery(cursor, first = true)))

    private fun cursorQuery(cursor: String?, first: Boolean): String =
        if (cursor == null) "" else (if (first) "?" else "&") + "cursor=" + java.net.URLEncoder.encode(cursor, "UTF-8")

    private suspend fun call(
        method: String,
        path: String,
        body: String? = null,
        auth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): String = callBody(method, path, body?.toRequestBody(JSON), auth, headers)

    private suspend fun callBody(
        method: String,
        path: String,
        body: RequestBody?,
        auth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): String {
        val first = execute(method, path, body, if (auth) session.current?.accessToken else null, headers)
        if (first.status != 401 || !auth) return first.unwrap()
        // Access tokens live 15 minutes; rotate once and retry.
        if (!refresh()) {
            session.clear()
            throw ApiException(401, "UNAUTHORIZED", "Please sign in again.")
        }
        return execute(method, path, body, session.current?.accessToken, headers).unwrap()
    }

    private suspend fun refresh(): Boolean = refreshLock.withLock {
        val s = session.current ?: return false
        val res = execute(
            "POST", "/v1/auth/token/refresh",
            buildJsonObject { put("refresh_token", s.refreshToken) }.toString().toRequestBody(JSON), null,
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

    private suspend fun execute(
        method: String,
        path: String,
        body: RequestBody?,
        token: String?,
        headers: Map<String, String> = emptyMap(),
    ): Raw =
        withContext(Dispatchers.IO) {
            val req = Request.Builder()
                .url(base + path)
                .header("Accept", "application/json")
                .apply { if (token != null) header("Authorization", "Bearer $token") }
                .apply { headers.forEach { (k, v) -> header(k, v) } }
                .method(method, body)
                .build()
            http.newCall(req).execute().use { Raw(it.code, it.body?.string().orEmpty()) }
        }

    companion object {
        private val JSON = "application/json".toMediaType()
        private val JPEG = "image/jpeg".toMediaType()
        private const val IDEMPOTENCY = "Idempotency-Key"

        fun jobsPath(cursor: String?, from: String?): String = buildString {
            append("/v1/jobs?fields=compact")
            if (from != null) append("&from=").append(java.net.URLEncoder.encode(from, "UTF-8"))
            if (cursor != null) append("&cursor=").append(java.net.URLEncoder.encode(cursor, "UTF-8"))
        }
        val defaultJson = Json {
            ignoreUnknownKeys = true
            explicitNulls = false
            coerceInputValues = true
        }
    }
}

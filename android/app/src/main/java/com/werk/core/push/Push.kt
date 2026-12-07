package com.werk.core.push

import android.content.Context
import com.werk.core.network.ApiException
import java.io.IOException
import java.util.UUID

/**
 * Where a push token comes from. FCM needs google-services.json, which this
 * repo does not have, so the app ships with [NoPushTokens] and adds no Firebase
 * SDK (docs/android.md §2 size budget). A real FCM provider implements this
 * one method (FirebaseMessaging.getInstance().token.await()) and is chosen in
 * AppContainer when the config file exists.
 */
interface PushTokenProvider {
    /** The current token, or null when push is not configured on this build. */
    suspend fun token(): String?
}

object NoPushTokens : PushTokenProvider {
    override suspend fun token(): String? = null
}

/**
 * Debug builds with -Pwerk.fakePushToken=true: a stable made-up token, so the
 * register/unregister calls can be exercised against the mock or local backend.
 */
class FakePushTokens(context: Context) : PushTokenProvider {
    private val prefs = context.getSharedPreferences("werk_push", Context.MODE_PRIVATE)
    override suspend fun token(): String =
        prefs.getString("fake", null) ?: ("debug-" + UUID.randomUUID()).also { prefs.edit().putString("fake", it).apply() }
}

/** The two device endpoints, so [DeviceRegistrar] is testable on the JVM. */
interface DevicesApi {
    suspend fun putDevice(token: String)
    suspend fun deleteDevice(token: String)
}

/**
 * PUT /v1/me/devices after sign-in and on app start (the server upserts by
 * token, so repeating is safe); DELETE on sign-out, while the access token is
 * still valid. Both are best effort: push is a nicety, never a reason to block
 * sign-in or sign-out.
 */
class DeviceRegistrar(private val api: DevicesApi, private val tokens: PushTokenProvider) {
    /** True when the server accepted a token. */
    suspend fun register(): Boolean {
        val t = tokens.token() ?: return false
        return try { api.putDevice(t); true } catch (e: IOException) { false } catch (e: ApiException) { false }
    }

    suspend fun unregister() {
        val t = tokens.token() ?: return
        try { api.deleteDevice(t) } catch (e: IOException) { } catch (e: ApiException) { }
    }
}

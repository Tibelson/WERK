package com.werk.core.auth

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class Session(
    val accessToken: String,
    val refreshToken: String,
    val userId: String,
    val role: String,
    val phone: String,
)

/**
 * Holds the token pair. App-private storage only; tokens are never logged.
 * TODO(stage 7): move to Keystore-backed storage (docs/android.md §1).
 */
class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("werk_session", Context.MODE_PRIVATE)
    private val state = MutableStateFlow(load())
    val session: StateFlow<Session?> = state.asStateFlow()

    val current: Session? get() = state.value

    fun save(s: Session) {
        prefs.edit()
            .putString(K_ACCESS, s.accessToken)
            .putString(K_REFRESH, s.refreshToken)
            .putString(K_USER, s.userId)
            .putString(K_ROLE, s.role)
            .putString(K_PHONE, s.phone)
            .apply()
        state.value = s
    }

    fun updateTokens(access: String, refresh: String) {
        val s = state.value ?: return
        save(s.copy(accessToken = access, refreshToken = refresh))
    }

    fun clear() {
        prefs.edit().clear().apply()
        state.value = null
    }

    private fun load(): Session? {
        val access = prefs.getString(K_ACCESS, null) ?: return null
        return Session(
            accessToken = access,
            refreshToken = prefs.getString(K_REFRESH, "") ?: "",
            userId = prefs.getString(K_USER, "") ?: "",
            role = prefs.getString(K_ROLE, "worker") ?: "worker",
            phone = prefs.getString(K_PHONE, "") ?: "",
        )
    }

    private companion object {
        const val K_ACCESS = "access"
        const val K_REFRESH = "refresh"
        const val K_USER = "user_id"
        const val K_ROLE = "role"
        const val K_PHONE = "phone"
    }
}

/** "+233241234567" → "+23324****567". Never show or log a full number by default. */
fun maskPhone(phone: String): String =
    if (phone.length < 10) "****" else phone.take(6) + "****" + phone.takeLast(3)

/** Accepts 0241234567, 241234567 or +233241234567; returns E.164 or null. */
fun normalizeGhanaPhone(input: String): String? {
    val digits = input.filter { it.isDigit() }
    val local = when {
        digits.startsWith("233") && digits.length == 12 -> digits.drop(3)
        digits.startsWith("0") && digits.length == 10 -> digits.drop(1)
        digits.length == 9 -> digits
        else -> return null
    }
    return "+233$local"
}

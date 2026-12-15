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
 * Holds the token pair. Tokens and the phone number are encrypted with an AndroidKeyStore
 * AES-GCM key ([KeystoreTokenCipher]) before they reach SharedPreferences; user id and role
 * are not secret and stay plain. Nothing here is ever logged.
 *
 * Upgrades from the plaintext store are migrated on first read (re-saved encrypted, plaintext
 * deleted), so signed-in users stay signed in. If the key is lost or invalidated (decrypt
 * throws), the session is cleared and the user signs in again: never a crash.
 */
class SessionStore(private val prefs: SessionPrefs, private val cipher: TokenCipher) {
    constructor(context: Context) : this(
        SharedSessionPrefs(context.getSharedPreferences("werk_session", Context.MODE_PRIVATE)),
        KeystoreTokenCipher(),
    )

    private val state = MutableStateFlow(load())
    val session: StateFlow<Session?> = state.asStateFlow()

    val current: Session? get() = state.value

    @Synchronized
    fun save(s: Session) {
        persist(s)
        state.value = s
    }

    fun updateTokens(access: String, refresh: String) {
        val s = state.value ?: return
        save(s.copy(accessToken = access, refreshToken = refresh))
    }

    @Synchronized
    fun clear() {
        prefs.clear()
        state.value = null
    }

    /** Writes [s] encrypted. If the Keystore refuses, nothing is written: the session lives in memory only. */
    private fun persist(s: Session) {
        val encrypted = try {
            mapOf(
                K_ACCESS_ENC to cipher.encrypt(s.accessToken),
                K_REFRESH_ENC to cipher.encrypt(s.refreshToken),
                K_PHONE_ENC to cipher.encrypt(s.phone),
            )
        } catch (e: Exception) {
            prefs.clear() // Never leave plaintext (or a stale pair) behind.
            cipher.reset()
            return
        }
        prefs.edit(put = encrypted + mapOf(K_USER to s.userId, K_ROLE to s.role), remove = LEGACY_KEYS)
    }

    private fun load(): Session? {
        if (prefs.get(K_ACCESS_ENC) != null) return loadEncrypted()
        val legacy = loadLegacy() ?: return null
        persist(legacy) // Migrate: encrypted copy in, plaintext out, in one commit.
        return legacy
    }

    private fun loadEncrypted(): Session? = try {
        Session(
            accessToken = cipher.decrypt(prefs.get(K_ACCESS_ENC)!!),
            refreshToken = prefs.get(K_REFRESH_ENC)?.let(cipher::decrypt).orEmpty(),
            userId = prefs.get(K_USER).orEmpty(),
            role = prefs.get(K_ROLE) ?: "worker",
            phone = prefs.get(K_PHONE_ENC)?.let(cipher::decrypt).orEmpty(),
        )
    } catch (e: Exception) {
        // Key invalidated (lock screen removed, backup restored to a new phone, …): sign out cleanly.
        prefs.clear()
        cipher.reset()
        null
    }

    private fun loadLegacy(): Session? {
        val access = prefs.get(K_ACCESS) ?: return null
        return Session(
            accessToken = access,
            refreshToken = prefs.get(K_REFRESH).orEmpty(),
            userId = prefs.get(K_USER).orEmpty(),
            role = prefs.get(K_ROLE) ?: "worker",
            phone = prefs.get(K_PHONE).orEmpty(),
        )
    }

    internal companion object {
        // Before stage 7 these held plaintext; only read now, to migrate.
        const val K_ACCESS = "access"
        const val K_REFRESH = "refresh"
        const val K_PHONE = "phone"
        val LEGACY_KEYS = listOf(K_ACCESS, K_REFRESH, K_PHONE)

        const val K_ACCESS_ENC = "access_enc"
        const val K_REFRESH_ENC = "refresh_enc"
        const val K_PHONE_ENC = "phone_enc"
        const val K_USER = "user_id"
        const val K_ROLE = "role"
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

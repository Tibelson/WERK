package com.werk.core.auth

import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Encrypts small secrets (the token pair, the phone number) before they reach disk.
 * Both directions throw [GeneralSecurityException] (or another exception) on failure;
 * [SessionStore] treats any failure as "signed out", never as a crash.
 */
interface TokenCipher {
    fun encrypt(plain: String): String
    fun decrypt(stored: String): String
    /** Forget the key, so the next [encrypt] starts over with a fresh one. */
    fun reset() {}
}

/**
 * AES-256-GCM with a key that lives in AndroidKeyStore and never leaves it. No user-auth
 * requirement (the app must refresh tokens in the background). Stored form:
 * `v1:<base64 iv>:<base64 ciphertext+tag>`. Kept thin on purpose; the logic is in [SessionStore].
 */
class KeystoreTokenCipher(private val alias: String = "werk_session_v1") : TokenCipher {
    private val keyStore: KeyStore by lazy { KeyStore.getInstance(PROVIDER).apply { load(null) } }

    override fun encrypt(plain: String): String {
        val cipher = Cipher.getInstance(TRANSFORM)
        cipher.init(Cipher.ENCRYPT_MODE, key() ?: newKey()) // Keystore picks a random 12-byte IV.
        val ct = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
        return "v1:" + b64(cipher.iv) + ":" + b64(ct)
    }

    override fun decrypt(stored: String): String {
        val parts = stored.split(':')
        if (parts.size != 3 || parts[0] != "v1") throw GeneralSecurityException("Unknown format")
        val key = key() ?: throw GeneralSecurityException("Key missing")
        val cipher = Cipher.getInstance(TRANSFORM)
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, Base64.decode(parts[1], Base64.NO_WRAP)))
        return String(cipher.doFinal(Base64.decode(parts[2], Base64.NO_WRAP)), Charsets.UTF_8)
    }

    override fun reset() {
        runCatching { keyStore.deleteEntry(alias) }
    }

    private fun key(): SecretKey? = (keyStore.getEntry(alias, null) as? KeyStore.SecretKeyEntry)?.secretKey

    private fun newKey(): SecretKey = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER).run {
        init(
            KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        generateKey()
    }

    private fun b64(bytes: ByteArray) = Base64.encodeToString(bytes, Base64.NO_WRAP)

    private companion object {
        const val PROVIDER = "AndroidKeyStore"
        const val TRANSFORM = "AES/GCM/NoPadding"
    }
}

/** The few SharedPreferences calls [SessionStore] needs, so it runs on the JVM in tests. */
interface SessionPrefs {
    fun get(key: String): String?
    /** One atomic edit: [remove] first, then [put]. */
    fun edit(put: Map<String, String> = emptyMap(), remove: Collection<String> = emptyList())
    fun clear()
}

class SharedSessionPrefs(private val prefs: SharedPreferences) : SessionPrefs {
    override fun get(key: String): String? = prefs.getString(key, null)

    override fun edit(put: Map<String, String>, remove: Collection<String>) {
        prefs.edit().apply {
            remove.forEach { remove(it) }
            put.forEach { (k, v) -> putString(k, v) }
        }.commit() // Synchronous: a migration must not leave plaintext behind if the process dies.
    }

    override fun clear() {
        prefs.edit().clear().commit()
    }
}

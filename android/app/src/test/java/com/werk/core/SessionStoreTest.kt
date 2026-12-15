package com.werk.core

import com.werk.core.auth.Session
import com.werk.core.auth.SessionPrefs
import com.werk.core.auth.SessionStore
import com.werk.core.auth.TokenCipher
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.GeneralSecurityException

class SessionStoreTest {
    class FakePrefs : SessionPrefs {
        val map = linkedMapOf<String, String>()
        override fun get(key: String) = map[key]
        override fun edit(put: Map<String, String>, remove: Collection<String>) {
            remove.forEach { map.remove(it) }
            map.putAll(put)
        }
        override fun clear() = map.clear()
    }

    /** Reversible but never the plaintext; flip [broken] to act like an invalidated Keystore key. */
    class FakeCipher : TokenCipher {
        var broken = false
        var resets = 0
        override fun encrypt(plain: String): String {
            if (broken) throw GeneralSecurityException("key invalidated")
            return "enc:" + plain.reversed()
        }
        override fun decrypt(stored: String): String {
            if (broken || !stored.startsWith("enc:")) throw GeneralSecurityException("bad tag")
            return stored.removePrefix("enc:").reversed()
        }
        override fun reset() { resets++ }
    }

    private val ama = Session("access-123", "refresh-456", "u1", "poster", "+233241234567")

    private fun FakePrefs.containsPlain(s: Session) =
        map.values.any { it == s.accessToken || it == s.refreshToken || it == s.phone }

    @Test fun `save writes tokens and phone encrypted and reads them back`() {
        val prefs = FakePrefs()
        SessionStore(prefs, FakeCipher()).save(ama)
        assertFalse(prefs.containsPlain(ama))
        assertEquals("u1", prefs.map["user_id"])
        assertEquals(ama, SessionStore(prefs, FakeCipher()).current)
    }

    @Test fun `plaintext from an older version is migrated on first read and the user stays signed in`() {
        val prefs = FakePrefs().apply {
            map += mapOf(
                "access" to "access-123", "refresh" to "refresh-456", "user_id" to "u1",
                "role" to "poster", "phone" to "+233241234567",
            )
        }
        val store = SessionStore(prefs, FakeCipher())
        assertEquals(ama, store.current)
        assertFalse("plaintext keys are deleted", prefs.map.keys.any { it in setOf("access", "refresh", "phone") })
        assertFalse(prefs.containsPlain(ama))
        assertTrue(prefs.map.containsKey("access_enc"))
        // A second launch reads the encrypted copy.
        assertEquals(ama, SessionStore(prefs, FakeCipher()).current)
    }

    @Test fun `a lost or invalidated key clears the session instead of crashing`() {
        val prefs = FakePrefs()
        SessionStore(prefs, FakeCipher()).save(ama)
        val cipher = FakeCipher().apply { broken = true }
        val store = SessionStore(prefs, cipher)
        assertNull(store.current)
        assertTrue("nothing left on disk", prefs.map.isEmpty())
        assertEquals(1, cipher.resets)
    }

    @Test fun `ciphertext that does not decrypt (tampered or from another key) signs out`() {
        val prefs = FakePrefs().apply { map += mapOf("access_enc" to "garbage", "user_id" to "u1") }
        assertNull(SessionStore(prefs, FakeCipher()).current)
        assertTrue(prefs.map.isEmpty())
    }

    @Test fun `if the Keystore refuses during migration, plaintext is still removed and the session is kept in memory`() {
        val prefs = FakePrefs().apply { map += mapOf("access" to "access-123", "refresh" to "refresh-456", "user_id" to "u1") }
        val store = SessionStore(prefs, FakeCipher().apply { broken = true })
        assertEquals("access-123", store.current?.accessToken)
        assertTrue(prefs.map.isEmpty())
    }

    @Test fun `token rotation re-encrypts and clear wipes everything`() {
        val prefs = FakePrefs()
        val store = SessionStore(prefs, FakeCipher())
        store.save(ama)
        store.updateTokens("access-new", "refresh-new")
        assertEquals("access-new", SessionStore(prefs, FakeCipher()).current?.accessToken)
        assertFalse(prefs.map.values.contains("access-new"))
        store.clear()
        assertNull(store.current)
        assertTrue(prefs.map.isEmpty())
    }
}

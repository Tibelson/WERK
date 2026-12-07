package com.werk.core

import com.werk.core.network.ApiException
import com.werk.core.push.DeviceRegistrar
import com.werk.core.push.DevicesApi
import com.werk.core.push.NoPushTokens
import com.werk.core.push.PushTokenProvider
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

class DeviceRegistrarTest {
    private class Api : DevicesApi {
        val calls = mutableListOf<String>()
        var fail: Exception? = null
        override suspend fun putDevice(token: String) { fail?.let { throw it }; calls += "PUT $token" }
        override suspend fun deleteDevice(token: String) { fail?.let { throw it }; calls += "DELETE $token" }
    }
    private val token = object : PushTokenProvider { override suspend fun token() = "t1" }

    @Test fun `no Firebase config means no calls at all`() = runTest {
        val api = Api()
        val r = DeviceRegistrar(api, NoPushTokens)
        assertFalse(r.register()); r.unregister()
        assertTrue(api.calls.isEmpty())
    }

    @Test fun `registers on sign-in and removes the same token on sign-out`() = runTest {
        val api = Api()
        val r = DeviceRegistrar(api, token)
        assertTrue(r.register()); r.unregister()
        assertEquals(listOf("PUT t1", "DELETE t1"), api.calls)
    }

    @Test fun `failures never block sign-in or sign-out`() = runTest {
        val api = Api().apply { fail = IOException() }
        val r = DeviceRegistrar(api, token)
        assertFalse(r.register()); r.unregister()
        api.fail = ApiException(401, "UNAUTHORIZED", "")
        assertFalse(r.register()); r.unregister()
    }
}

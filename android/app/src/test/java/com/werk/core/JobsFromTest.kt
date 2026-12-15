package com.werk.core

import com.werk.core.data.nowTicker
import com.werk.core.network.WerkApi
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.take
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class JobsFromTest {
    @Test fun `browsing sends from, encoded, on every page`() {
        assertEquals(
            "/v1/jobs?fields=compact&from=2026-12-15T09%3A30%3A00Z",
            WerkApi.jobsPath(null, "2026-12-15T09:30:00Z"),
        )
        assertEquals(
            "/v1/jobs?fields=compact&from=2026-12-15T09%3A30%3A00Z&cursor=abc%3D",
            WerkApi.jobsPath("abc=", "2026-12-15T09:30:00Z"),
        )
        assertEquals("/v1/jobs?fields=compact", WerkApi.jobsPath(null, null))
    }

    @Test fun `now is re-read while the list is shown, not frozen at start`() = runTest {
        var t = 1_000L
        val seen = nowTicker({ t.also { t += 60_000 } }).take(3).toList()
        assertEquals(listOf(1_000L, 61_000L, 121_000L), seen)
    }
}

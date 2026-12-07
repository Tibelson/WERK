package com.werk.core

import com.werk.core.network.collectPages
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

class PagingTest {
    private val pages = mapOf<String?, Pair<List<Int>, String?>>(
        null to (listOf(1, 2) to "a"), "a" to (listOf(3, 4) to "b"), "b" to (listOf(5) to null),
    )

    @Test fun `follows next_cursor to the last page`() = runTest {
        val asked = mutableListOf<String?>()
        assertEquals(listOf(1, 2, 3, 4, 5), collectPages(10) { c -> asked += c; pages.getValue(c) })
        assertEquals(listOf(null, "a", "b"), asked)
    }

    @Test fun `stops at the page cap and on a repeated cursor`() = runTest {
        assertEquals(listOf(1, 2, 3, 4), collectPages(2) { pages.getValue(it) })
        assertEquals(listOf(1, 1), collectPages(10) { listOf(1) to "same" })
    }
}

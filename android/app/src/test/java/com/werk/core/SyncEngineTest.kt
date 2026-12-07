package com.werk.core

import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import com.werk.core.network.ApplicationDto
import com.werk.core.network.ChangesDto
import com.werk.core.network.SyncApi
import com.werk.core.network.SyncOpDto
import com.werk.core.network.SyncResultDto
import com.werk.core.sync.SyncEngine
import com.werk.core.sync.SyncStore
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.IOException

/**
 * Mandatory test 3 (rules/testing.md), client half: apply offline → reconnect →
 * exactly one server application, including when the first response is lost.
 */
class SyncEngineTest {

    /** A server that behaves like POST /v1/sync: idempotent per op id, one application per job+worker. */
    private class FakeServer : SyncApi {
        var online = false
        /** Process the batch, then lose the response (the phone sees a timeout). */
        var dropNextResponse = false
        val stored = mutableMapOf<String, SyncResultDto>()
        val applications = mutableMapOf<String, String>() // id → job_id
        val filledJobs = mutableSetOf<String>()
        var pushCalls = 0
        var changePages = mutableListOf<ChangesDto>()
        val sinceSeen = mutableListOf<String?>()

        override suspend fun push(ops: List<SyncOpDto>): List<SyncResultDto> {
            if (!online) throw IOException("offline")
            pushCalls++
            val results = ops.map { op ->
                stored.getOrPut(op.id) {
                    val jobId = op.payload["job_id"]!!.jsonPrimitive.content
                    if (jobId in filledJobs) {
                        SyncResultDto(op.id, "rejected", reason = "JOB_FILLED")
                    } else {
                        applications[op.id] = jobId
                        SyncResultDto(op.id, "ok", entityType = "application")
                    }
                }
            }
            if (dropNextResponse) { dropNextResponse = false; throw IOException("response lost") }
            return results
        }

        override suspend fun changes(since: String?): ChangesDto {
            if (!online) throw IOException("offline")
            sinceSeen += since
            return if (changePages.isEmpty()) ChangesDto(nextCursor = since ?: "c0") else changePages.removeAt(0)
        }
    }

    private class MemoryStore : SyncStore {
        val outbox = mutableListOf<OutboxOp>()
        val results = mutableMapOf<String, SyncResultDto>()
        var cursor: String? = null
        val pulledApplications = mutableListOf<ApplicationDto>()

        override suspend fun pendingOps(limit: Int) = outbox.filter { it.status == "pending" }.take(limit)
        override suspend fun markAttempt(ids: List<String>) {
            outbox.replaceAll { if (it.id in ids) it.copy(attempts = it.attempts + 1) else it }
        }
        override suspend fun applyResult(op: OutboxOp, result: SyncResultDto) {
            results[op.id] = result
            outbox.removeAll { it.id == op.id }
        }
        override suspend fun cursor() = cursor
        override suspend fun applyChanges(changes: ChangesDto) {
            pulledApplications += changes.applications
            cursor = changes.nextCursor
        }
    }

    private fun applyOp(id: String, job: String) =
        OutboxOp(id, OpType.APPLY, job, """{"job_id":"$job","channel":"android"}""", createdAt = 1_000)

    @Test fun `offline apply stays queued, then syncs to exactly one server application`() = runTest {
        val server = FakeServer()
        val store = MemoryStore().apply { outbox += applyOp("op-1", "job-1") }
        val engine = SyncEngine(server, store)

        // Offline: the push fails and the op is NOT removed.
        try { engine.syncOnce(); fail("expected IOException") } catch (_: IOException) {}
        assertEquals(1, store.outbox.size)

        // Reconnect: the worker retries.
        server.online = true
        val report = engine.syncOnce()

        assertEquals(1, server.applications.size)
        assertEquals("job-1", server.applications["op-1"])
        assertTrue(store.outbox.isEmpty())
        assertEquals("ok", report.results.single().second.status)
    }

    @Test fun `a lost response is replayed under the same key and creates no second row`() = runTest {
        val server = FakeServer().apply { online = true; dropNextResponse = true }
        val store = MemoryStore().apply { outbox += applyOp("op-1", "job-1") }
        val engine = SyncEngine(server, store)

        try { engine.syncOnce(); fail("expected IOException") } catch (_: IOException) {}
        // The server committed, but the phone never heard back: the op must still be queued.
        assertEquals(1, store.outbox.size)
        assertEquals(1, server.applications.size)

        engine.syncOnce()
        assertEquals(2, server.pushCalls)
        assertEquals(1, server.applications.size)
        assertTrue(store.outbox.isEmpty())
    }

    @Test fun `one rejected op does not stop the others`() = runTest {
        val server = FakeServer().apply { online = true; filledJobs += "job-full" }
        val store = MemoryStore().apply {
            outbox += applyOp("op-a", "job-full")
            outbox += applyOp("op-b", "job-open")
        }
        SyncEngine(server, store).syncOnce()

        assertEquals("rejected", store.results["op-a"]!!.status)
        assertEquals("JOB_FILLED", store.results["op-a"]!!.reason)
        assertEquals("ok", store.results["op-b"]!!.status)
        assertTrue(store.outbox.isEmpty())
    }

    @Test fun `pull follows has_more and keeps the opaque cursor`() = runTest {
        val server = FakeServer().apply {
            online = true
            changePages += ChangesDto(nextCursor = "c1", hasMore = true)
            changePages += ChangesDto(nextCursor = "c2", hasMore = false)
        }
        val store = MemoryStore()
        val engine = SyncEngine(server, store)

        engine.pull()
        assertEquals(listOf(null, "c1"), server.sinceSeen)
        assertEquals("c2", store.cursor)

        engine.pull()
        assertEquals("c2", server.sinceSeen.last())
    }
}

package com.werk.core.sync

import com.werk.core.database.OutboxOp
import com.werk.core.network.ChangesDto
import com.werk.core.network.SyncApi
import com.werk.core.network.SyncOpDto
import com.werk.core.network.SyncResultDto
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import java.time.Instant

/** Local side of sync. Room in the app, in-memory in tests. */
interface SyncStore {
    suspend fun pendingOps(limit: Int): List<OutboxOp>
    suspend fun markAttempt(ids: List<String>)
    /** Apply one server result. Only here may an outbox row be removed. */
    suspend fun applyResult(op: OutboxOp, result: SyncResultDto)
    suspend fun cursor(): String?
    /** Write the pulled rows and the new cursor in one transaction. */
    suspend fun applyChanges(changes: ChangesDto)
}

data class SyncReport(val results: List<Pair<OutboxOp, SyncResultDto>>)

/**
 * Push the outbox, then pull changes. Network errors propagate (the worker
 * retries with backoff); ops stay queued until a result names them, so a lost
 * response is replayed under the same idempotency key and the server returns
 * the stored result instead of creating a second row.
 */
class SyncEngine(
    private val api: SyncApi,
    private val store: SyncStore,
    private val json: Json = Json,
) {
    suspend fun syncOnce(): SyncReport {
        val pushed = push()
        pull()
        return SyncReport(pushed)
    }

    suspend fun push(): List<Pair<OutboxOp, SyncResultDto>> {
        val done = mutableListOf<Pair<OutboxOp, SyncResultDto>>()
        while (true) {
            val ops = store.pendingOps(BATCH)
            if (ops.isEmpty()) break
            store.markAttempt(ops.map { it.id })
            val results = api.push(ops.map { it.toDto() })
            val byId = ops.associateBy { it.id }
            var answered = 0
            for (r in results) {
                val op = byId[r.id] ?: continue
                store.applyResult(op, r)
                done += op to r
                answered++
            }
            // A server that answered none of the batch would loop forever; try again later.
            if (answered == 0 || ops.size < BATCH) break
        }
        return done
    }

    suspend fun pull() {
        var since = store.cursor()
        do {
            val page = api.changes(since)
            store.applyChanges(page)
            since = page.nextCursor
        } while (page.hasMore)
    }

    private fun OutboxOp.toDto() = SyncOpDto(
        id = id,
        type = type,
        createdAt = Instant.ofEpochMilli(createdAt).toString(),
        payload = json.parseToJsonElement(payloadJson) as JsonObject,
    )

    companion object {
        const val BATCH = 50
    }
}

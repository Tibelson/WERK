package com.werk.core.sync

import androidx.room.withTransaction
import com.werk.core.data.toEntity
import com.werk.core.data.withCompletion
import com.werk.core.database.AppStatus
import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import com.werk.core.database.SyncMeta
import com.werk.core.database.WerkDatabase
import com.werk.core.network.ApplicationDto
import com.werk.core.network.ChangesDto
import com.werk.core.network.CompletionDto
import com.werk.core.network.SyncResultDto
import com.werk.core.data.afterRegister
import kotlinx.serialization.json.Json

class RoomSyncStore(
    private val db: WerkDatabase,
    private val json: Json,
    private val clock: () -> Long = System::currentTimeMillis,
) : SyncStore {

    override suspend fun pendingOps(limit: Int) = db.outbox().pending(limit)

    override suspend fun markAttempt(ids: List<String>) = db.outbox().markAttempt(ids)

    override suspend fun applyResult(op: OutboxOp, result: SyncResultDto) = db.withTransaction {
        if (result.status == "ok") {
            when (op.type) {
                OpType.APPLY -> {
                    val server = result.entity?.let { json.decodeFromJsonElement(ApplicationDto.serializer(), it) }
                    if (server != null) {
                        server.job?.let { db.jobs().upsert(it.toEntity(db.jobs().get(it.id))) }
                        db.applications().upsert(server.toEntity())
                    } else {
                        db.applications().get(op.id)?.let {
                            db.applications().upsert(it.copy(status = AppStatus.PENDING, syncError = null))
                        }
                    }
                }
                OpType.COMPLETE, OpType.PAID -> {
                    val c = result.entity?.let { json.decodeFromJsonElement(CompletionDto.serializer(), it) }
                    db.agreements().get(op.targetId)?.let { db.agreements().upsert(it.withCompletion(c)) }
                }
                OpType.REPORT -> {
                    db.agreements().get(op.targetId)?.let { db.agreements().upsert(it.copy(hasOpenReport = true)) }
                }
                OpType.REGISTER_WORKER -> {
                    val row = db.registeredWorkers().get(op.id)
                    afterRegister(row, op, result, json)?.let { db.registeredWorkers().upsert(it) }
                }
                OpType.RATE -> {
                    db.agreements().get(op.targetId)?.let { db.agreements().upsert(it.copy(canRate = false)) }
                }
            }
            db.outbox().delete(op.id)
        } else {
            val reason = result.reason ?: "REJECTED"
            if (op.type == OpType.APPLY) {
                db.applications().get(op.id)?.let {
                    db.applications().upsert(it.copy(status = AppStatus.FAILED, syncError = reason))
                }
                db.outbox().delete(op.id)
            } else if (op.type == OpType.REGISTER_WORKER) {
                // Keep the row so the agent sees why; drop the op so the full phone number leaves the phone.
                afterRegister(db.registeredWorkers().get(op.id), op, result, json)?.let { db.registeredWorkers().upsert(it) }
                db.outbox().delete(op.id)
            } else if (op.type == OpType.RATE && reason == "ALREADY_RATED") {
                // Already done (another device, or a replay): nothing to tell the user.
                db.agreements().get(op.targetId)?.let { db.agreements().upsert(it.copy(canRate = false)) }
                db.outbox().delete(op.id)
            } else {
                // Keep it so the agreement card can say why, until the user dismisses it.
                db.outbox().markRejected(op.id, reason)
            }
        }
    }

    override suspend fun cursor(): String? = db.meta().get(KEY_CURSOR)

    override suspend fun applyChanges(changes: ChangesDto) = db.withTransaction {
        for (j in changes.jobs) db.jobs().upsert(j.toEntity(db.jobs().get(j.id)))
        for (a in changes.applications) {
            a.job?.let { db.jobs().upsert(it.toEntity(db.jobs().get(it.id))) }
            db.applications().upsert(a.toEntity())
        }
        for (g in changes.agreements) db.agreements().upsert(g.toEntity())
        db.meta().put(SyncMeta(KEY_CURSOR, changes.nextCursor))
        db.meta().put(SyncMeta(KEY_LAST_SYNCED, clock().toString()))
    }

    companion object {
        const val KEY_CURSOR = "cursor"
        const val KEY_LAST_SYNCED = "last_synced_at"
    }
}

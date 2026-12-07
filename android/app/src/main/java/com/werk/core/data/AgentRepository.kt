package com.werk.core.data

import androidx.room.withTransaction
import com.werk.core.auth.maskPhone
import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import com.werk.core.database.RegisteredWorkerEntity
import com.werk.core.database.WerkDatabase
import com.werk.core.database.WorkerStatus
import com.werk.core.network.RegisteredWorkerDto
import com.werk.core.network.SyncResultDto
import com.werk.core.network.WerkApi
import com.werk.core.network.collectPages
import com.werk.core.sync.SyncScheduler
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import java.time.Instant
import java.util.UUID

/** What the agent typed. [phone] is E.164 already. */
data class WorkerRegistration(
    val name: String,
    val phone: String,
    val area: String,
    val categories: List<String>,
    val consent: Boolean,
)

/** Agent mode (architecture.md §8.2): register workers offline, see who is pending or active. */
interface AgentRepository {
    fun workers(): Flow<List<RegisteredWorkerEntity>>
    fun pendingCount(): Flow<Int>
    /** Room row + REGISTER_WORKER op in one transaction, then sync when there is a network. Returns the id. */
    suspend fun register(r: WorkerRegistration): String
    /** GET /v1/agent/workers → Room. Throws IOException offline. */
    suspend fun refresh()
    /** Remove a failed registration from the list. */
    suspend fun dismiss(id: String)
    fun syncNow()
}

class DefaultAgentRepository(
    private val db: WerkDatabase,
    private val api: WerkApi,
    private val scheduler: SyncScheduler,
    private val clock: () -> Long = System::currentTimeMillis,
) : AgentRepository {
    override fun workers() = db.registeredWorkers().observeAll()
    override fun pendingCount() = workers().map { l -> l.count { it.status == WorkerStatus.PENDING_SYNC } }

    override suspend fun register(r: WorkerRegistration): String {
        val id = UUID.randomUUID().toString()
        val now = clock()
        db.withTransaction {
            db.registeredWorkers().upsert(
                RegisteredWorkerEntity(
                    id = id, name = r.name.trim(), phoneMasked = maskPhone(r.phone), area = r.area.trim(),
                    categories = r.categories.joinToString(","), status = WorkerStatus.PENDING_SYNC,
                    createdAt = Instant.ofEpochMilli(now).toString(),
                ),
            )
            db.outbox().upsert(OutboxOp(id, OpType.REGISTER_WORKER, id, registerPayload(r).toString(), now))
        }
        scheduler.syncNow()
        return id
    }

    override suspend fun refresh() {
        val items = collectPages(10) { c -> api.agentWorkers(c).let { it.items to it.nextCursor } }
        db.withTransaction {
            for (w in items) {
                // Never overwrite a row still waiting for its own sync result.
                val local = db.registeredWorkers().get(w.id)
                if (local?.status != WorkerStatus.PENDING_SYNC) db.registeredWorkers().upsert(w.toEntity())
            }
        }
    }

    override suspend fun dismiss(id: String) = db.registeredWorkers().delete(id)
    override fun syncNow() = scheduler.syncNow()
}

/** SyncOp.payload for REGISTER_WORKER (openapi.yaml). */
fun registerPayload(r: WorkerRegistration): JsonObject = buildJsonObject {
    put("phone", r.phone)
    put("name", r.name.trim())
    put("area", r.area.trim())
    putJsonArray("categories") { r.categories.distinct().take(5).forEach { add(it) } }
    put("consent", r.consent)
}

fun RegisteredWorkerDto.toEntity() = RegisteredWorkerEntity(
    id = id, name = name, phoneMasked = phoneMasked, area = area, categories = categories.joinToString(","),
    status = status, createdAt = createdAt,
)

/**
 * The local row after the server answered a REGISTER_WORKER op: the server's
 * RegisteredWorker on ok, or the same row marked failed with the reason
 * (PHONE_TAKEN, CONSENT_REQUIRED, NOT_ALLOWED, VALIDATION_FAILED).
 */
fun afterRegister(row: RegisteredWorkerEntity?, op: OutboxOp, result: SyncResultDto, json: Json): RegisteredWorkerEntity? {
    if (result.status == "ok") {
        val server = result.entity?.let { runCatching { json.decodeFromJsonElement(RegisteredWorkerDto.serializer(), it) }.getOrNull() }
        return server?.toEntity() ?: row?.copy(status = WorkerStatus.PENDING_CONFIRMATION, reason = null)
    }
    return row?.copy(status = WorkerStatus.FAILED, reason = result.reason ?: "REJECTED")
}

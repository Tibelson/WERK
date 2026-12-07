package com.werk.core

import com.werk.core.data.WorkerRegistration
import com.werk.core.data.afterRegister
import com.werk.core.data.registerPayload
import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import com.werk.core.database.RegisteredWorkerEntity
import com.werk.core.database.WorkerStatus
import com.werk.core.network.ChangesDto
import com.werk.core.network.SyncApi
import com.werk.core.network.SyncOpDto
import com.werk.core.network.SyncResultDto
import com.werk.core.network.WerkApi
import com.werk.core.sync.SyncEngine
import com.werk.core.sync.SyncStore
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Agent registration through REGISTER_WORKER: payload shape, PHONE_TAKEN, replay, and the phone leaving the outbox. */
class RegisterWorkerOpTest {
    private val json = WerkApi.defaultJson

    /** Behaves like POST /v1/sync for REGISTER_WORKER: idempotent per op id, one account per phone. */
    private class Server : SyncApi {
        val accounts = mutableMapOf("+233200000000" to "existing")
        val stored = mutableMapOf<String, SyncResultDto>()
        override suspend fun push(ops: List<SyncOpDto>) = ops.map { op ->
            stored.getOrPut(op.id) {
                val p = op.payload
                val phone = p["phone"]!!.jsonPrimitive.content
                when {
                    op.type != OpType.REGISTER_WORKER -> SyncResultDto(op.id, "rejected", "VALIDATION_FAILED")
                    !p["consent"]!!.jsonPrimitive.boolean -> SyncResultDto(op.id, "rejected", "CONSENT_REQUIRED")
                    phone in accounts -> SyncResultDto(op.id, "rejected", "PHONE_TAKEN")
                    else -> {
                        accounts[phone] = op.id
                        SyncResultDto(
                            op.id, "ok", entityType = "user",
                            entity = buildJsonObject {
                                put("id", op.id); put("name", p["name"]!!.jsonPrimitive.content)
                                put("phone_masked", phone.take(6) + "****" + phone.takeLast(3))
                                put("area", p["area"]!!.jsonPrimitive.content)
                                put("status", "pending_confirmation"); put("created_at", "2026-12-07T10:00:00Z")
                            },
                        )
                    }
                }
            }
        }
        override suspend fun changes(since: String?) = ChangesDto(nextCursor = "c")
    }

    /** The same rules RoomSyncStore applies, kept in memory. */
    private inner class Store : SyncStore {
        val outbox = mutableListOf<OutboxOp>()
        val rows = mutableMapOf<String, RegisteredWorkerEntity>()
        override suspend fun pendingOps(limit: Int) = outbox.take(limit)
        override suspend fun markAttempt(ids: List<String>) {}
        override suspend fun applyResult(op: OutboxOp, result: SyncResultDto) {
            afterRegister(rows[op.id], op, result, json)?.let { rows[op.id] = it }
            outbox.removeAll { it.id == op.id }
        }
        override suspend fun cursor(): String? = null
        override suspend fun applyChanges(changes: ChangesDto) {}

        fun queue(id: String, r: WorkerRegistration) {
            rows[id] = RegisteredWorkerEntity(id, r.name, "masked", r.area, "", WorkerStatus.PENDING_SYNC, createdAt = "")
            outbox += OutboxOp(id, OpType.REGISTER_WORKER, id, registerPayload(r).toString(), 0)
        }
    }

    private fun reg(phone: String, consent: Boolean = true) =
        WorkerRegistration(" Akosua ", phone, "Kejetia", listOf("cleaning", "cleaning", "moving"), consent)

    @Test fun `payload matches the contract`() {
        val p = registerPayload(reg("+233241234567"))
        assertEquals("+233241234567", p["phone"]!!.jsonPrimitive.content)
        assertEquals("Akosua", p["name"]!!.jsonPrimitive.content)
        assertEquals(listOf("cleaning", "moving"), p["categories"]!!.jsonArray.map { it.jsonPrimitive.content })
        assertEquals(JsonPrimitive(true), p["consent"])
    }

    @Test fun `registered offline, synced later - ok, phone taken and no consent each land on their own row`() = runTest {
        val server = Server(); val store = Store()
        store.queue("op-ok", reg("+233241234567"))
        store.queue("op-taken", reg("+233200000000"))
        store.queue("op-noconsent", reg("+233559999999", consent = false))

        SyncEngine(server, store, json).syncOnce()

        assertEquals(WorkerStatus.PENDING_CONFIRMATION, store.rows["op-ok"]!!.status)
        assertEquals("+23324****567", store.rows["op-ok"]!!.phoneMasked)
        assertEquals(WorkerStatus.FAILED to "PHONE_TAKEN", store.rows["op-taken"]!!.let { it.status to it.reason })
        assertEquals("CONSENT_REQUIRED", store.rows["op-noconsent"]!!.reason)
        // Answered ops leave the outbox, so no full phone number stays on the device.
        assertTrue(store.outbox.isEmpty())
        assertEquals("op-ok", server.accounts["+233241234567"])
    }

    @Test fun `a replayed op after a lost response does not create a second account`() = runTest {
        val server = Server(); val store = Store()
        store.queue("op-1", reg("+233241234567"))
        val op = store.outbox.single()
        // First push lands but the phone never hears back.
        server.push(listOf(SyncOpDto(op.id, op.type, payload = json.parseToJsonElement(op.payloadJson) as kotlinx.serialization.json.JsonObject)))
        SyncEngine(server, store, json).syncOnce()
        assertEquals(WorkerStatus.PENDING_CONFIRMATION, store.rows["op-1"]!!.status)
        assertEquals(2, server.accounts.size)
    }

    @Test fun `ok without an entity still moves the row to pending confirmation`() {
        val row = RegisteredWorkerEntity("x", "A", "m", "Adum", "", WorkerStatus.PENDING_SYNC, createdAt = "")
        val op = OutboxOp("x", OpType.REGISTER_WORKER, "x", "{}", 0)
        assertEquals(WorkerStatus.PENDING_CONFIRMATION, afterRegister(row, op, SyncResultDto("x", "ok"), json)!!.status)
        assertNull(afterRegister(null, op, SyncResultDto("x", "rejected", "PHONE_TAKEN"), json))
    }
}

package com.werk.core.data

import androidx.room.withTransaction
import com.werk.core.auth.Session
import com.werk.core.auth.SessionStore
import com.werk.core.database.AgreementEntity
import com.werk.core.database.AppStatus
import com.werk.core.database.ApplicationEntity
import com.werk.core.database.ApplicationWithJob
import com.werk.core.database.JobEntity
import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import com.werk.core.database.WerkDatabase
import com.werk.core.network.OtpRequestResponse
import com.werk.core.network.WerkApi
import com.werk.core.network.collectPages
import com.werk.core.sync.RoomSyncStore
import com.werk.core.sync.SyncScheduler
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Instant
import java.util.UUID

/** Everything screens read and write. Reads come from Room only; the network only writes into Room. */
interface WerkRepository {
    /** Open jobs that have not started yet; "now" is re-read every minute while collected. */
    fun openJobs(): Flow<List<JobEntity>>
    fun job(id: String): Flow<JobEntity?>
    fun applicationForJob(jobId: String): Flow<ApplicationEntity?>
    fun myApplications(): Flow<List<ApplicationWithJob>>
    fun myAgreements(): Flow<List<AgreementEntity>>
    fun outbox(): Flow<List<OutboxOp>>
    /** Epoch millis of the last successful refresh, or null. */
    fun lastUpdated(): Flow<Long?>

    /** Refresh the job list from the server. Throws IOException when offline. */
    suspend fun refreshJobs()
    suspend fun refreshJob(id: String)
    fun syncNow()

    suspend fun apply(jobId: String)
    suspend fun confirmDone(agreementId: String)
    suspend fun recordPaid(agreementId: String, declaration: String)
    suspend fun report(agreementId: String, type: String, details: String?)
    suspend fun rate(agreementId: String, stars: Int, comment: String?)
    suspend fun dismissOp(opId: String)

    suspend fun requestOtp(phone: String): OtpRequestResponse
    suspend fun signIn(phone: String, code: String, role: String, inviteCode: String? = null)
    suspend fun signOut()
}

@OptIn(ExperimentalCoroutinesApi::class)
class DefaultWerkRepository(
    private val db: WerkDatabase,
    private val api: WerkApi,
    private val session: SessionStore,
    private val scheduler: SyncScheduler,
    private val onSignedOut: () -> Unit = {},
    /** Runs while the session is still valid (DELETE /v1/me/devices). */
    private val beforeSignOut: suspend () -> Unit = {},
    private val afterSignIn: suspend () -> Unit = {},
    private val clock: () -> Long = System::currentTimeMillis,
) : WerkRepository {

    private fun <T> forUser(block: (Session) -> Flow<T>, empty: T): Flow<T> =
        session.session.flatMapLatest { s -> if (s == null) flowOf(empty) else block(s) }

    override fun openJobs(): Flow<List<JobEntity>> =
        nowTicker(clock).flatMapLatest { now -> db.jobs().observeOpen(Instant.ofEpochMilli(now).toString()) }
    override fun job(id: String) = db.jobs().observe(id)
    override fun applicationForJob(jobId: String): Flow<ApplicationEntity?> =
        forUser({ db.applications().observeForJob(jobId, it.userId) }, null)
    override fun myApplications() = forUser({ db.applications().observeMine(it.userId) }, emptyList())
    override fun myAgreements() = forUser({ db.agreements().observeMine(it.userId) }, emptyList())
    override fun outbox() = db.outbox().observeAll()
    override fun lastUpdated(): Flow<Long?> =
        db.meta().observe(RoomSyncStore.KEY_LAST_SYNCED).map { it?.toLongOrNull() }

    override suspend fun refreshJobs() {
        // Up to 3 pages (60 jobs, ~15 KB gzipped); the rest arrive through sync/changes.
        val from = Instant.ofEpochMilli(clock()).toString()
        val items = collectPages(3) { c -> api.listJobs(c, from).let { it.items to it.nextCursor } }
        db.withTransaction {
            for (dto in items) db.jobs().upsert(dto.toEntity(db.jobs().get(dto.id)))
            db.meta().put(com.werk.core.database.SyncMeta(RoomSyncStore.KEY_LAST_SYNCED, clock().toString()))
        }
        scheduler.syncNow()
    }

    override suspend fun refreshJob(id: String) {
        val dto = api.getJob(id)
        db.jobs().upsert(dto.toEntity(db.jobs().get(id)))
    }

    override fun syncNow() = scheduler.syncNow()

    override suspend fun apply(jobId: String) {
        val me = session.current ?: return
        val opId = UUID.randomUUID().toString()
        val payload = buildJsonObject { put("job_id", jobId); put("channel", "android") }
        db.withTransaction {
            db.applications().upsert(
                ApplicationEntity(
                    id = opId, jobId = jobId, workerId = me.userId,
                    status = AppStatus.PENDING_SYNC, createdAt = Instant.ofEpochMilli(clock()).toString(),
                ),
            )
            db.outbox().upsert(OutboxOp(opId, OpType.APPLY, jobId, payload.toString(), clock()))
        }
        scheduler.syncNow()
    }

    override suspend fun confirmDone(agreementId: String) =
        queue(OpType.COMPLETE, agreementId, buildJsonObject { put("agreement_id", agreementId) }.toString())

    override suspend fun recordPaid(agreementId: String, declaration: String) = queue(
        OpType.PAID, agreementId,
        buildJsonObject { put("agreement_id", agreementId); put("declaration", declaration) }.toString(),
    )

    override suspend fun report(agreementId: String, type: String, details: String?) = queue(
        OpType.REPORT, agreementId,
        buildJsonObject {
            put("agreement_id", agreementId); put("type", type)
            if (!details.isNullOrBlank()) put("details", details)
        }.toString(),
    )

    override suspend fun rate(agreementId: String, stars: Int, comment: String?) = queue(
        OpType.RATE, agreementId,
        buildJsonObject {
            put("agreement_id", agreementId); put("stars", stars.coerceIn(1, 5))
            if (!comment.isNullOrBlank()) put("comment", comment.trim().take(500))
        }.toString(),
    )

    private suspend fun queue(type: String, agreementId: String, payload: String) {
        db.outbox().upsert(OutboxOp(UUID.randomUUID().toString(), type, agreementId, payload, clock()))
        scheduler.syncNow()
    }

    override suspend fun dismissOp(opId: String) = db.outbox().delete(opId)

    override suspend fun requestOtp(phone: String) = api.requestOtp(phone)

    override suspend fun signIn(phone: String, code: String, role: String, inviteCode: String?) {
        val pair = api.verifyOtp(phone, code, role = role, inviteCode = inviteCode)
        val user = pair.user
        session.save(
            Session(
                accessToken = pair.accessToken, refreshToken = pair.refreshToken,
                userId = user?.id.orEmpty(), role = user?.role ?: "worker", phone = user?.phone ?: phone,
            ),
        )
        scheduler.syncNow()
        runCatching { afterSignIn() }
    }

    override suspend fun signOut() {
        runCatching { beforeSignOut() }
        clearLocal()
    }

    /**
     * Session, Room (outbox included), drafts and scheduled sync. Used by sign-out and account
     * deletion. Not cancellable: clearing the session tears down the screen (and its scope) that
     * called this, and a half-done wipe would leave the last user's data on the phone.
     */
    suspend fun clearLocal() = withContext(NonCancellable) {
        session.clear()
        db.withTransaction {
            db.jobs().clear(); db.applications().clear(); db.agreements().clear()
            db.outbox().clear(); db.meta().clear(); db.me().clear(); db.applicants().clear(); db.registeredWorkers().clear()
        }
        onSignedOut()
    }
}

/** The current time now, then once every [periodMs] for as long as it is collected. */
fun nowTicker(clock: () -> Long, periodMs: Long = 60_000): Flow<Long> = flow {
    while (true) {
        emit(clock())
        delay(periodMs)
    }
}

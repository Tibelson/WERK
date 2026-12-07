package com.werk.core.data

import android.content.Context
import androidx.room.withTransaction
import com.werk.core.auth.SessionStore
import com.werk.core.database.ApplicantEntity
import com.werk.core.database.AppStatus
import com.werk.core.database.JobEntity
import com.werk.core.database.PosterJobRow
import com.werk.core.database.WerkDatabase
import com.werk.core.network.ApplicantDto
import com.werk.core.network.JobCreateDto
import com.werk.core.network.WerkApi
import com.werk.core.network.collectPages
import com.werk.core.sync.SyncScheduler
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** A job being written. Every field is text so a half-typed form survives as-is. */
@Serializable
data class JobDraft(
    val step: Int = 0,
    val title: String = "",
    val category: String = "",
    val description: String = "",
    val area: String = "",
    val landmark: String = "",
    val gpsAddress: String = "",
    /** yyyy-MM-dd */
    val date: String = "",
    /** HH:mm */
    val time: String = "08:00",
    val hours: String = "8",
    val pay: String = "",
    val payUnit: String = "shift",
    val slots: String = "1",
    val requirements: String = "",
)

/** Saves the draft after every step (docs/android.md §3) so a dropped call or a crash loses nothing. */
interface DraftStore {
    fun load(): JobDraft?
    fun save(d: JobDraft)
    fun clear()
}

class PrefsDraftStore(context: Context, private val json: Json = WerkApi.defaultJson) : DraftStore {
    private val prefs = context.getSharedPreferences("werk_drafts", Context.MODE_PRIVATE)
    override fun load() = prefs.getString(KEY, null)?.let { runCatching { json.decodeFromString<JobDraft>(it) }.getOrNull() }
    override fun save(d: JobDraft) = prefs.edit().putString(KEY, json.encodeToString(JobDraft.serializer(), d)).apply()
    override fun clear() = prefs.edit().remove(KEY).apply()
    private companion object { const val KEY = "job" }
}

/** Poster journey. Posting, accepting and rejecting are online (not sync ops); results land in Room. */
interface PosterRepository {
    fun myJobs(): Flow<List<PosterJobRow>>
    fun job(id: String): Flow<JobEntity?>
    fun applicants(jobId: String): Flow<List<ApplicantEntity>>
    /** POST /v1/jobs. Returns the new job id. */
    suspend fun createJob(job: JobCreateDto): String
    suspend fun refreshMyJobs()
    suspend fun refreshApplicants(jobId: String)
    /** POST /v1/applications/{id}/accept with [key] as Idempotency-Key (reuse it on retry). */
    suspend fun accept(jobId: String, applicationId: String, key: String)
    suspend fun reject(applicationId: String, key: String)
    fun syncNow()
}

@OptIn(ExperimentalCoroutinesApi::class)
class DefaultPosterRepository(
    private val db: WerkDatabase,
    private val api: WerkApi,
    private val session: SessionStore,
    private val scheduler: SyncScheduler,
) : PosterRepository {
    override fun myJobs(): Flow<List<PosterJobRow>> =
        session.session.flatMapLatest { s -> if (s == null) flowOf(emptyList()) else db.jobs().observeByPoster(s.userId) }

    override fun job(id: String) = db.jobs().observe(id)
    override fun applicants(jobId: String) = db.applicants().observe(jobId)

    override suspend fun createJob(job: JobCreateDto): String {
        val dto = api.createJob(job)
        val me = session.current?.userId
        db.jobs().upsert(dto.toEntity(null).copy(posterId = dto.poster?.id ?: me))
        return dto.id
    }

    /** Refresh detail (slots left, status) for the jobs this phone knows are mine, then pull changes. */
    override suspend fun refreshMyJobs() {
        val me = session.current?.userId ?: return
        val mine = db.jobs().listByPoster(me)
        for (id in mine) {
            val dto = api.getJob(id)
            db.jobs().upsert(dto.toEntity(db.jobs().get(id)).let { if (it.posterId == null) it.copy(posterId = me) else it })
        }
        scheduler.syncNow()
    }

    override suspend fun refreshApplicants(jobId: String) {
        val items = collectPages(10) { c -> api.listApplicants(jobId, c).let { it.items to it.nextCursor } }
        db.withTransaction {
            db.applicants().clearJob(jobId)
            db.applicants().upsertAll(items.map { it.toEntity(jobId) })
        }
    }

    override suspend fun accept(jobId: String, applicationId: String, key: String) {
        val agreement = api.acceptApplication(applicationId, key)
        db.withTransaction {
            db.agreements().upsert(agreement.toEntity())
            db.applicants().get(applicationId)?.let { db.applicants().upsert(it.copy(status = AppStatus.ACCEPTED)) }
            db.jobs().get(jobId)?.let { db.jobs().upsert(it.copy(slotsRemaining = (it.slotsRemaining - 1).coerceAtLeast(0))) }
        }
        scheduler.syncNow()
    }

    override suspend fun reject(applicationId: String, key: String) {
        api.rejectApplication(applicationId, key)
        db.applicants().get(applicationId)?.let { db.applicants().upsert(it.copy(status = AppStatus.REJECTED)) }
        scheduler.syncNow()
    }

    override fun syncNow() = scheduler.syncNow()
}

fun ApplicantDto.toEntity(jobId: String) = ApplicantEntity(
    applicationId = applicationId, jobId = jobId, workerId = workerId, name = name, status = status,
    verificationTier = verificationTier, ratingAvg = ratingAvg, jobsCompleted = jobsCompleted,
    message = message, appliedAt = appliedAt,
)

package com.werk.core.database

import androidx.room.Dao
import androidx.room.Embedded
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Dao
interface JobDao {
    /**
     * Open jobs that have not started yet. [now] is an ISO-8601 instant; julianday() parses
     * both sides, so "…:00Z" and "…:00.000Z" compare correctly (a plain string compare would not).
     */
    @Query(
        """SELECT * FROM jobs WHERE status = 'open' AND julianday(startsAt) >= julianday(:now)
           ORDER BY startsAt DESC""",
    )
    fun observeOpen(now: String): Flow<List<JobEntity>>

    @Query("SELECT * FROM jobs WHERE id = :id")
    fun observe(id: String): Flow<JobEntity?>

    @Query("SELECT * FROM jobs WHERE id = :id")
    suspend fun get(id: String): JobEntity?

    @Query(
        """SELECT j.*, (SELECT COUNT(*) FROM applications a WHERE a.jobId = j.id AND a.workerId != :posterId
                        AND a.status = 'pending') AS pendingApplicants
           FROM jobs j WHERE j.posterId = :posterId ORDER BY j.startsAt DESC""",
    )
    fun observeByPoster(posterId: String): Flow<List<PosterJobRow>>

    @Query("SELECT id FROM jobs WHERE posterId = :posterId")
    suspend fun listByPoster(posterId: String): List<String>

    @Upsert
    suspend fun upsert(job: JobEntity)

    @Query("DELETE FROM jobs")
    suspend fun clear()
}

data class PosterJobRow(
    @Embedded val job: JobEntity,
    val pendingApplicants: Int,
)

data class ApplicationWithJob(
    @Embedded val application: ApplicationEntity,
    val jobTitle: String?,
    val jobPayPesewas: Long?,
    val jobPayUnit: String?,
    val jobArea: String?,
    val jobStartsAt: String?,
)

@Dao
interface ApplicationDao {
    @Query(
        """SELECT a.*, j.title AS jobTitle, j.payAmountPesewas AS jobPayPesewas, j.payUnit AS jobPayUnit,
                  j.area AS jobArea, j.startsAt AS jobStartsAt
           FROM applications a LEFT JOIN jobs j ON j.id = a.jobId
           WHERE a.workerId = :workerId ORDER BY a.createdAt DESC""",
    )
    fun observeMine(workerId: String): Flow<List<ApplicationWithJob>>

    @Query("SELECT * FROM applications WHERE jobId = :jobId AND workerId = :workerId ORDER BY createdAt DESC LIMIT 1")
    fun observeForJob(jobId: String, workerId: String): Flow<ApplicationEntity?>

    @Query("SELECT * FROM applications WHERE id = :id")
    suspend fun get(id: String): ApplicationEntity?

    @Upsert
    suspend fun upsert(app: ApplicationEntity)

    @Query("DELETE FROM applications")
    suspend fun clear()
}

@Dao
interface AgreementDao {
    @Query("SELECT * FROM agreements WHERE workerId = :userId OR posterId = :userId ORDER BY startsAt")
    fun observeMine(userId: String): Flow<List<AgreementEntity>>

    @Query("SELECT * FROM agreements WHERE id = :id")
    suspend fun get(id: String): AgreementEntity?

    @Upsert
    suspend fun upsert(a: AgreementEntity)

    @Query("DELETE FROM agreements")
    suspend fun clear()
}

@Dao
interface OutboxDao {
    @Query("SELECT * FROM outbox WHERE status = 'pending' ORDER BY createdAt LIMIT :limit")
    suspend fun pending(limit: Int): List<OutboxOp>

    @Query("SELECT * FROM outbox ORDER BY createdAt")
    fun observeAll(): Flow<List<OutboxOp>>

    @Query("SELECT COUNT(*) FROM outbox WHERE status = 'pending'")
    fun observePendingCount(): Flow<Int>

    @Upsert
    suspend fun upsert(op: OutboxOp)

    @Query("UPDATE outbox SET attempts = attempts + 1 WHERE id IN (:ids)")
    suspend fun markAttempt(ids: List<String>)

    @Query("UPDATE outbox SET status = 'rejected', reason = :reason WHERE id = :id")
    suspend fun markRejected(id: String, reason: String)

    @Query("DELETE FROM outbox WHERE id = :id")
    suspend fun delete(id: String)

    @Query("DELETE FROM outbox")
    suspend fun clear()
}

@Dao
interface MetaDao {
    @Query("SELECT value FROM sync_meta WHERE `key` = :key")
    suspend fun get(key: String): String?

    @Query("SELECT value FROM sync_meta WHERE `key` = :key")
    fun observe(key: String): Flow<String?>

    @Upsert
    suspend fun put(meta: SyncMeta)

    @Query("DELETE FROM sync_meta")
    suspend fun clear()
}

@Dao
interface ApplicantDao {
    @Query("SELECT * FROM applicants WHERE jobId = :jobId ORDER BY appliedAt")
    fun observe(jobId: String): Flow<List<ApplicantEntity>>

    @Query("SELECT * FROM applicants WHERE applicationId = :id")
    suspend fun get(id: String): ApplicantEntity?

    @Upsert
    suspend fun upsertAll(rows: List<ApplicantEntity>)

    @Upsert
    suspend fun upsert(row: ApplicantEntity)

    @Query("DELETE FROM applicants WHERE jobId = :jobId")
    suspend fun clearJob(jobId: String)

    @Query("DELETE FROM applicants")
    suspend fun clear()
}

@Dao
interface RegisteredWorkerDao {
    @Query("SELECT * FROM registered_workers ORDER BY createdAt DESC")
    fun observeAll(): Flow<List<RegisteredWorkerEntity>>

    @Query("SELECT * FROM registered_workers WHERE id = :id")
    suspend fun get(id: String): RegisteredWorkerEntity?

    @Upsert
    suspend fun upsert(row: RegisteredWorkerEntity)

    @Query("DELETE FROM registered_workers WHERE id = :id")
    suspend fun delete(id: String)

    @Query("DELETE FROM registered_workers")
    suspend fun clear()
}

@Dao
interface MeDao {
    @Query("SELECT * FROM me LIMIT 1")
    fun observe(): Flow<MeEntity?>

    @Upsert
    suspend fun upsert(me: MeEntity)

    @Query("DELETE FROM me")
    suspend fun clear()
}

package com.werk.core.database

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/** A job as the worker sees it. Compact rows fill the list; detail fields arrive later. */
@Entity(tableName = "jobs")
data class JobEntity(
    @PrimaryKey val id: String,
    val title: String,
    val category: String,
    val payAmountPesewas: Long,
    val payUnit: String,
    val area: String,
    val startsAt: String,
    val slotsRemaining: Int,
    val posterVerified: Boolean,
    val shortCode: String?,
    val status: String = "open",
    val description: String? = null,
    val landmark: String? = null,
    val durationMinutes: Int? = null,
    val requirements: String? = null,
    val posterName: String? = null,
    val hasDetail: Boolean = false,
    /** Known from job detail, or set locally when this phone posted it. */
    val posterId: String? = null,
    val slots: Int? = null,
)

object AppStatus {
    /** Saved locally, not yet acknowledged by the server. */
    const val PENDING_SYNC = "pending_sync"
    /** The server rejected the offline op (reason in [ApplicationEntity.syncError]). */
    const val FAILED = "failed"
    const val PENDING = "pending"
    const val ACCEPTED = "accepted"
    const val REJECTED = "rejected"
    const val WITHDRAWN = "withdrawn"
}

/** The op UUID is the application id, so an offline row keeps its id after sync. */
@Entity(tableName = "applications", indices = [Index("jobId")])
data class ApplicationEntity(
    @PrimaryKey val id: String,
    val jobId: String,
    val workerId: String,
    val status: String,
    val agreementId: String? = null,
    val createdAt: String,
    val syncError: String? = null,
)

/** An applicant as the poster sees them (GET /v1/jobs/{id}/applications). No ID data, ever. */
@Entity(tableName = "applicants", indices = [Index("jobId")])
data class ApplicantEntity(
    @PrimaryKey val applicationId: String,
    val jobId: String,
    val workerId: String,
    val name: String?,
    val status: String,
    val verificationTier: String,
    val ratingAvg: Double?,
    val jobsCompleted: Int,
    val message: String?,
    val appliedAt: String?,
)

@Entity(tableName = "agreements")
data class AgreementEntity(
    @PrimaryKey val id: String,
    val jobId: String,
    val workerId: String,
    val posterId: String?,
    val jobTitle: String?,
    val shortCode: String?,
    val payAmountPesewas: Long,
    val payUnit: String,
    val startsAt: String,
    val durationMinutes: Int?,
    val locationText: String?,
    val contactPhone: String?,
    val acceptedAt: String,
    val workerConfirmedAt: String? = null,
    val posterConfirmedAt: String? = null,
    val posterMarkedPaidAt: String? = null,
    val workerConfirmedPaidAt: String? = null,
    val isComplete: Boolean = false,
    val hasOpenReport: Boolean = false,
    val canRate: Boolean = false,
)

object OpType {
    const val APPLY = "APPLY"
    const val COMPLETE = "COMPLETE"
    const val PAID = "PAID"
    const val REPORT = "REPORT"
    const val RATE = "RATE"
    const val REGISTER_WORKER = "REGISTER_WORKER"
}

object OpStatus {
    const val PENDING = "pending"
    /** The server answered "rejected"; kept so the screen can say why until dismissed. */
    const val REJECTED = "rejected"
}

/**
 * One queued offline action. [id] is the idempotency key sent to POST /v1/sync.
 * A row is removed only after the server has answered for it (rules/sync-offline.md).
 */
@Entity(tableName = "outbox", indices = [Index("targetId")])
data class OutboxOp(
    @PrimaryKey val id: String,
    val type: String,
    /** The job (APPLY) or agreement the op is about, so screens can show "Pending". */
    val targetId: String,
    val payloadJson: String,
    val createdAt: Long,
    val attempts: Int = 0,
    val status: String = OpStatus.PENDING,
    val reason: String? = null,
)

@Entity(tableName = "sync_meta")
data class SyncMeta(@PrimaryKey val key: String, val value: String)

/**
 * A worker this agent registered (architecture.md §8.2). The id is the op id,
 * which the server keeps as the user id. Only the masked phone is stored here;
 * the full number lives in the outbox payload until the server has answered.
 */
@Entity(tableName = "registered_workers")
data class RegisteredWorkerEntity(
    @PrimaryKey val id: String,
    val name: String,
    val phoneMasked: String,
    val area: String,
    val categories: String,
    /** pending_sync | pending_confirmation | active | failed */
    val status: String,
    val reason: String? = null,
    val createdAt: String,
)

object WorkerStatus {
    const val PENDING_SYNC = "pending_sync"
    const val PENDING_CONFIRMATION = "pending_confirmation"
    const val ACTIVE = "active"
    const val FAILED = "failed"
}

/** The signed-in user (GET /v1/me). One row; the profile screen reads it from here. */
@Entity(tableName = "me")
data class MeEntity(
    @PrimaryKey val id: String,
    val phone: String,
    val role: String,
    /** phone | id_submitted | id_verified — changes when an admin acts, so it is refreshed, never trusted from the token. */
    val verificationTier: String,
    val name: String? = null,
    val area: String? = null,
    /** Comma-separated Category values. */
    val categories: String = "",
    val bio: String? = null,
    val ratingAvg: Double? = null,
    val jobsCompleted: Int = 0,
) {
    val categoryList: List<String> get() = categories.split(',').filter { it.isNotBlank() }
}

object Tier {
    const val PHONE = "phone"
    const val ID_SUBMITTED = "id_submitted"
    const val ID_VERIFIED = "id_verified"
}

/** The fixed MVP list (research.md §4, openapi Category). */
val CATEGORIES = listOf("hospitality", "events", "retail", "cleaning", "moving", "errands", "stocktaking", "other")

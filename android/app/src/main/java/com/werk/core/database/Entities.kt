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

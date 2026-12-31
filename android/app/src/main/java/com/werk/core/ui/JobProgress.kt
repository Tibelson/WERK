package com.werk.core.ui

import androidx.annotation.StringRes
import com.werk.R
import com.werk.core.database.AgreementEntity
import com.werk.core.database.AppStatus
import com.werk.core.database.ApplicationEntity
import com.werk.core.database.JobEntity
import com.werk.core.database.OpStatus
import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import java.time.Duration
import java.time.Instant

enum class StatusTone { Neutral, Info, Ok, Pending, Danger }

/** What a status looks like; Parts.kt has the drawing for each. */
enum class StatusIcon { Hold, Sending, Done, Cash, Waiting, Attention, Upcoming, InProgress, Ended, Failed, Sent }

/** How a status reads: the words, an icon and a tone. Never colour alone. */
data class JobStatus(@StringRes val text: Int, val icon: StatusIcon, val tone: StatusTone)

enum class StepState { Done, Current, Todo }

/** One stop on the tracker (Accepted, Work done, Paid). [detail] says what a step waits for; a finished one has [at]. */
data class TrackStep(
    @StringRes val title: Int,
    val state: StepState,
    val at: Instant? = null,
    @StringRes val detail: Int? = null,
)

data class TimelineEvent(val at: Instant, @StringRes val text: Int)

/** What the user can do next on an agreement. */
enum class NextAction { ConfirmDone, RecordPayment, Rate }

/** Null for a missing or unreadable time, so one bad row never breaks a screen. */
fun instantOrNull(iso: String?): Instant? = iso?.let { runCatching { Instant.parse(it) }.getOrNull() }

/**
 * Where a job stands, worked out from the synced rows. Pure, so every screen (Home, My work, Agreements)
 * tells the same story. Same rules as ios/.../JobProgress.swift.
 */
object JobProgress {
    // Tracker

    /** The first step that isn't finished is Current. */
    fun steps(a: AgreementEntity, isWorker: Boolean): List<TrackStep> {
        val confirmations = listOfNotNull(instantOrNull(a.workerConfirmedAt), instantOrNull(a.posterConfirmedAt))
        val bothDone = a.isComplete || (a.workerConfirmedAt != null && a.posterConfirmedAt != null)
        val oneSide = when {
            a.workerConfirmedAt != null -> if (isWorker) R.string.step_you_confirmed else R.string.step_worker_confirmed
            a.posterConfirmedAt != null -> if (isWorker) R.string.step_poster_confirmed else R.string.step_you_confirmed
            else -> null
        }
        val received = a.workerConfirmedPaidAt != null
        return listOf(
            TrackStep(R.string.step_accepted, StepState.Done, at = instantOrNull(a.acceptedAt)),
            TrackStep(
                R.string.step_work_done,
                if (bothDone) StepState.Done else StepState.Current,
                at = if (bothDone) confirmations.maxOrNull() else null,
                detail = if (bothDone) null else oneSide,
            ),
            TrackStep(
                R.string.step_paid,
                when {
                    received -> StepState.Done
                    bothDone -> StepState.Current
                    else -> StepState.Todo
                },
                at = instantOrNull(a.workerConfirmedPaidAt),
                detail = if (!received && a.posterMarkedPaidAt != null) R.string.step_marked_paid else null,
            ),
        )
    }

    /**
     * Empty once an application has ended (not selected, withdrawn, refused): there is no journey left to draw.
     * An accepted one continues as its agreement's steps, once that has synced.
     */
    fun steps(application: ApplicationEntity, agreement: AgreementEntity? = null): List<TrackStep> {
        if (agreement != null) return steps(agreement, isWorker = true)
        if (application.status in ENDED) return emptyList()
        val sent = application.status != AppStatus.PENDING_SYNC
        val accepted = application.status == AppStatus.ACCEPTED
        return listOf(
            TrackStep(
                R.string.step_applied,
                if (sent) StepState.Done else StepState.Current,
                at = if (sent) instantOrNull(application.createdAt) else null,
                detail = if (sent) null else R.string.status_pending_sync,
            ),
            TrackStep(
                R.string.step_accepted,
                when {
                    accepted -> StepState.Done
                    sent -> StepState.Current
                    else -> StepState.Todo
                },
                detail = if (sent && !accepted) R.string.step_waiting_poster else null,
            ),
            TrackStep(R.string.step_paid, if (accepted) StepState.Current else StepState.Todo),
        )
    }

    /** How much of the line between two stops is filled. */
    fun fill(from: StepState, to: StepState): Float = when {
        from != StepState.Done -> 0f
        to == StepState.Done -> 1f
        else -> 0.5f
    }

    // Next step

    /**
     * In the order the user should take them, and only what the server would accept: an open report blocks
     * confirming (REPORT_OPEN) but not a payment declaration. [pending] and [rejected] are this agreement's
     * op types still on the phone.
     */
    fun nextActions(
        a: AgreementEntity,
        isWorker: Boolean,
        pending: Set<String> = emptySet(),
        rejected: Set<String> = emptySet(),
    ): List<NextAction> {
        val confirmed = (if (isWorker) a.workerConfirmedAt else a.posterConfirmedAt) != null
        val paymentRecorded = (if (isWorker) a.workerConfirmedPaidAt else a.posterMarkedPaidAt) != null
        return buildList {
            if (!confirmed && !a.isComplete && !a.hasOpenReport && OpType.COMPLETE !in pending) add(NextAction.ConfirmDone)
            if ((confirmed || a.isComplete) && !paymentRecorded && OpType.PAID !in pending) add(NextAction.RecordPayment)
            if (a.isComplete && a.canRate && OpType.RATE !in pending && OpType.RATE !in rejected) add(NextAction.Rate)
        }
    }

    // Status

    /** [pending] keeps us from asking again for something the user already did offline. */
    fun status(a: AgreementEntity, isWorker: Boolean, now: Instant, pending: Set<String> = emptySet()): JobStatus {
        if (a.hasOpenReport) return JobStatus(R.string.chip_on_hold, StatusIcon.Hold, StatusTone.Pending)
        if (OpType.COMPLETE in pending || OpType.PAID in pending) {
            return JobStatus(R.string.status_pending_sync, StatusIcon.Sending, StatusTone.Info)
        }
        if (a.isComplete) {
            return when {
                a.workerConfirmedPaidAt != null -> JobStatus(R.string.chip_completed, StatusIcon.Done, StatusTone.Ok)
                a.posterMarkedPaidAt != null ->
                    if (isWorker) JobStatus(R.string.chip_confirm_paid, StatusIcon.Cash, StatusTone.Pending)
                    else JobStatus(R.string.step_marked_paid, StatusIcon.Cash, StatusTone.Info)
                isWorker -> JobStatus(R.string.chip_awaiting_payment, StatusIcon.Cash, StatusTone.Info)
                else -> JobStatus(R.string.chip_mark_paid, StatusIcon.Cash, StatusTone.Pending)
            }
        }
        val mine = if (isWorker) a.workerConfirmedAt else a.posterConfirmedAt
        val theirs = if (isWorker) a.posterConfirmedAt else a.workerConfirmedAt
        val start = instantOrNull(a.startsAt)
        return when {
            mine != null -> JobStatus(
                if (isWorker) R.string.step_waiting_poster else R.string.chip_waiting_worker, StatusIcon.Waiting, StatusTone.Info,
            )
            theirs != null || hasEnded(a.startsAt, a.durationMinutes, now) ->
                JobStatus(R.string.chip_confirm_done, StatusIcon.Attention, StatusTone.Pending)
            start == null || now < start -> JobStatus(R.string.chip_upcoming, StatusIcon.Upcoming, StatusTone.Info)
            else -> JobStatus(R.string.job_status_in_progress, StatusIcon.InProgress, StatusTone.Info)
        }
    }

    /** The chip for an application, from its [AppStatus]. */
    fun applicationStatus(status: String): JobStatus = when (status) {
        AppStatus.PENDING_SYNC -> JobStatus(R.string.status_pending_sync, StatusIcon.Sending, StatusTone.Pending)
        AppStatus.ACCEPTED -> JobStatus(R.string.status_accepted, StatusIcon.Done, StatusTone.Ok)
        AppStatus.REJECTED -> JobStatus(R.string.status_rejected, StatusIcon.Ended, StatusTone.Neutral)
        AppStatus.WITHDRAWN -> JobStatus(R.string.status_withdrawn, StatusIcon.Ended, StatusTone.Neutral)
        AppStatus.FAILED -> JobStatus(R.string.status_failed, StatusIcon.Failed, StatusTone.Danger)
        else -> JobStatus(R.string.row_applied, StatusIcon.Sent, StatusTone.Info)
    }

    // Timeline

    /** Oldest first, in words for the person reading it. */
    fun timeline(a: AgreementEntity, isWorker: Boolean): List<TimelineEvent> {
        fun event(at: String?, worker: Int, poster: Int) =
            instantOrNull(at)?.let { TimelineEvent(it, if (isWorker) worker else poster) }
        return listOfNotNull(
            event(a.acceptedAt, R.string.event_accepted_you, R.string.event_you_accepted),
            event(a.workerConfirmedAt, R.string.event_you_confirmed, R.string.event_worker_confirmed),
            event(a.posterConfirmedAt, R.string.event_poster_confirmed, R.string.event_you_confirmed),
            event(a.posterMarkedPaidAt, R.string.event_poster_marked_paid, R.string.event_you_marked_paid),
            event(a.workerConfirmedPaidAt, R.string.event_you_received, R.string.event_worker_received),
        ).sortedBy { it.at }
    }

    // Home

    /**
     * The one job Home puts first: something waiting on the user, else the next that isn't over, else the latest.
     * An old job that waits on someone else must not hide tomorrow's. Finished and paid jobs never count.
     * [pending] maps an agreement's id to its unsent op types (see [pendingTypesByTarget]).
     */
    fun current(
        agreements: List<AgreementEntity>,
        isWorker: Boolean,
        now: Instant,
        pending: Map<String, Set<String>> = emptyMap(),
    ): AgreementEntity? {
        val live = agreements
            .filterNot { it.isComplete && it.workerConfirmedPaidAt != null }
            .sortedBy { instantOrNull(it.startsAt) ?: Instant.MAX }
        return live.firstOrNull {
            !it.hasOpenReport && status(it, isWorker, now, pending[it.id].orEmpty()).tone == StatusTone.Pending
        } ?: live.firstOrNull { !it.isComplete && !hasEnded(it.startsAt, it.durationMinutes, now) }
            ?: live.lastOrNull()
    }

    /** A poster's job is past once its time is over, whatever the server still calls it. */
    fun isPast(job: JobEntity, now: Instant): Boolean =
        job.status == "cancelled" || job.status == "completed" || hasEnded(job.startsAt, job.durationMinutes, now)

    /** Whether a poster still has a place to give: applicants on other jobs aren't waiting for anything. */
    fun takesApplicants(job: JobEntity, now: Instant): Boolean = job.slotsRemaining > 0 && !isPast(job, now)

    /** With no planned length there is no honest "it should be over by now", so a job gets a whole day. */
    private fun hasEnded(startsAt: String, durationMinutes: Int?, now: Instant): Boolean {
        val start = instantOrNull(startsAt) ?: return false
        return now >= start.plus(Duration.ofMinutes((durationMinutes ?: (24 * 60)).toLong()))
    }

    private val ENDED = setOf(AppStatus.REJECTED, AppStatus.WITHDRAWN, AppStatus.FAILED)
}

/** Op types still waiting to be sent, by the row they are about. Refused ones don't count. */
fun List<OutboxOp>.pendingTypesByTarget(): Map<String, Set<String>> =
    filter { it.status == OpStatus.PENDING }.groupBy { it.targetId }.mapValues { (_, ops) -> ops.map { it.type }.toSet() }

/**
 * Totals of pay the two sides recorded. WERK never holds or moves money (AGENTS.md rule 6), so nothing
 * here is a balance.
 */
object PayTotals {
    /** [unknown]: hourly jobs with no planned length. Their total isn't known, so they are left out and the card says so. */
    data class Total(val pesewas: Long = 0, val jobs: Int = 0, val unknown: Int = 0)

    /** The agreed pay for the whole job, in pesewas. Null for an hourly job with no planned length. */
    fun agreed(a: AgreementEntity): Long? =
        if (a.payUnit != "hour") a.payAmountPesewas else a.durationMinutes?.let { a.payAmountPesewas * it / 60 }

    /** Worker: jobs whose payment they confirmed receiving. */
    fun received(agreements: List<AgreementEntity>): Total = sum(agreements.filter { it.workerConfirmedPaidAt != null })

    /** Poster: jobs they marked as paid, leaving out any under dispute. */
    fun paidOut(agreements: List<AgreementEntity>): Total =
        sum(agreements.filter { it.posterMarkedPaidAt != null && !it.hasOpenReport })

    private fun sum(agreements: List<AgreementEntity>): Total {
        val known = agreements.mapNotNull { agreed(it) }
        return Total(known.sum(), known.size, agreements.size - known.size)
    }
}

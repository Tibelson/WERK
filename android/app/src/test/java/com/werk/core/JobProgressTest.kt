package com.werk.core

import com.werk.R
import com.werk.core.database.AgreementEntity
import com.werk.core.database.AppStatus
import com.werk.core.database.ApplicationEntity
import com.werk.core.database.JobEntity
import com.werk.core.database.OpStatus
import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import com.werk.core.ui.JobProgress
import com.werk.core.ui.NextAction
import com.werk.core.ui.PayTotals
import com.werk.core.ui.StatusTone
import com.werk.core.ui.StepState
import com.werk.core.ui.instantOrNull
import com.werk.core.ui.pendingTypesByTarget
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Duration
import java.time.Instant

/** The tracker, the status chip and the "next step" button all come from JobProgress: what people are told and offered. */
class JobProgressTest {
    private val now = Instant.parse("2027-01-15T08:00:00Z")
    private val at = now.toString()

    private fun hours(h: Long) = now.plus(Duration.ofHours(h)).toString()

    private fun agreement(id: String = "a", startsIn: Long = 24, minutes: Int? = 480, pay: Long = 8000, unit: String = "shift") =
        AgreementEntity(
            id = id, jobId = "j", workerId = "w", posterId = "p", jobTitle = "Waiter", shortCode = null,
            payAmountPesewas = pay, payUnit = unit, startsAt = hours(startsIn), durationMinutes = minutes,
            locationText = null, contactPhone = null, acceptedAt = hours(-1),
        )

    private fun AgreementEntity.done() = copy(workerConfirmedAt = at, posterConfirmedAt = at, isComplete = true)

    private fun application(status: String) = ApplicationEntity("x", "j", "w", status, createdAt = at)

    private fun states(a: AgreementEntity, isWorker: Boolean = true) = JobProgress.steps(a, isWorker).map { it.state }
    private fun chip(a: AgreementEntity, isWorker: Boolean = true) = JobProgress.status(a, isWorker, now).text

    // Tracker

    @Test fun `a fresh agreement is accepted, with the work still to do`() {
        val steps = JobProgress.steps(agreement(), isWorker = true)
        assertEquals(listOf(R.string.step_accepted, R.string.step_work_done, R.string.step_paid), steps.map { it.title })
        assertEquals(listOf(StepState.Done, StepState.Current, StepState.Todo), steps.map { it.state })
        assertEquals(instantOrNull(hours(-1)), steps[0].at)
        assertNull(steps[1].detail)
    }

    @Test fun `one confirmation is not enough to finish the work step`() {
        val worker = agreement().copy(workerConfirmedAt = at)
        assertEquals(StepState.Current, JobProgress.steps(worker, true)[1].state)
        assertEquals(R.string.step_you_confirmed, JobProgress.steps(worker, true)[1].detail)
        assertEquals(R.string.step_worker_confirmed, JobProgress.steps(worker, false)[1].detail)
        val poster = agreement().copy(posterConfirmedAt = at)
        assertEquals(R.string.step_poster_confirmed, JobProgress.steps(poster, true)[1].detail)
        assertEquals(R.string.step_you_confirmed, JobProgress.steps(poster, false)[1].detail)
    }

    @Test fun `both confirmations finish the work step at the later time`() {
        val a = agreement().copy(workerConfirmedAt = at, posterConfirmedAt = hours(1), isComplete = true)
        val steps = JobProgress.steps(a, true)
        assertEquals(listOf(StepState.Done, StepState.Done, StepState.Current), steps.map { it.state })
        assertEquals(instantOrNull(hours(1)), steps[1].at)
        assertNull(steps[1].detail)
    }

    @Test fun `marked paid is a claim, only the worker's confirmation finishes the pay step`() {
        val claimed = agreement().done().copy(posterMarkedPaidAt = at)
        val step = JobProgress.steps(claimed, true)[2]
        assertEquals(StepState.Current, step.state)
        assertEquals(R.string.step_marked_paid, step.detail)
        val paid = JobProgress.steps(claimed.copy(workerConfirmedPaidAt = at), true)
        assertTrue(paid.all { it.state == StepState.Done })
        assertNull(paid[2].detail)
    }

    @Test fun `paying early never gives the tracker two current steps`() {
        assertEquals(
            listOf(StepState.Done, StepState.Current, StepState.Todo),
            states(agreement().copy(posterMarkedPaidAt = at), isWorker = false),
        )
    }

    @Test fun `the line is whole between finished steps and half towards the next one`() {
        assertEquals(1f, JobProgress.fill(StepState.Done, StepState.Done), 0f)
        assertEquals(0.5f, JobProgress.fill(StepState.Done, StepState.Current), 0f)
        assertEquals(0.5f, JobProgress.fill(StepState.Done, StepState.Todo), 0f)
        assertEquals(0f, JobProgress.fill(StepState.Current, StepState.Todo), 0f)
        assertEquals(0f, JobProgress.fill(StepState.Current, StepState.Done), 0f)
    }

    @Test fun `an application shows applied, then waits to be accepted`() {
        val sent = JobProgress.steps(application(AppStatus.PENDING))
        assertEquals(listOf(StepState.Done, StepState.Current, StepState.Todo), sent.map { it.state })
        assertEquals(R.string.step_waiting_poster, sent[1].detail)
        val queued = JobProgress.steps(application(AppStatus.PENDING_SYNC))
        assertEquals(listOf(StepState.Current, StepState.Todo, StepState.Todo), queued.map { it.state })
        assertEquals(R.string.status_pending_sync, queued[0].detail)
    }

    @Test fun `an accepted application continues as its agreement`() {
        val app = application(AppStatus.ACCEPTED)
        assertEquals(listOf(StepState.Done, StepState.Done, StepState.Current), JobProgress.steps(app).map { it.state })
        assertEquals(R.string.step_work_done, JobProgress.steps(app, agreement())[1].title)
    }

    @Test fun `an application that ended has no tracker`() {
        for (s in listOf(AppStatus.REJECTED, AppStatus.WITHDRAWN, AppStatus.FAILED)) {
            assertTrue(JobProgress.steps(application(s)).isEmpty())
        }
    }

    // Next step

    @Test fun `the next step walks confirm, payment, rating for the worker`() {
        var a = agreement()
        assertEquals(listOf(NextAction.ConfirmDone), JobProgress.nextActions(a, true))
        a = a.copy(workerConfirmedAt = at)
        assertEquals(listOf(NextAction.RecordPayment), JobProgress.nextActions(a, true))
        a = a.copy(workerConfirmedPaidAt = at)
        assertTrue(JobProgress.nextActions(a, true).isEmpty())
        a = a.copy(posterConfirmedAt = at, isComplete = true, canRate = true)
        assertEquals(listOf(NextAction.Rate), JobProgress.nextActions(a, true))
        assertTrue(JobProgress.nextActions(a, true, pending = setOf(OpType.RATE)).isEmpty())
        assertTrue(JobProgress.nextActions(a, true, rejected = setOf(OpType.RATE)).isEmpty())
    }

    @Test fun `the poster is asked for their own confirmation and payment, not the worker's`() {
        var a = agreement().copy(workerConfirmedAt = at)
        assertEquals(listOf(NextAction.ConfirmDone), JobProgress.nextActions(a, false))
        a = a.copy(posterConfirmedAt = at)
        assertEquals(listOf(NextAction.RecordPayment), JobProgress.nextActions(a, false))
        assertTrue(JobProgress.nextActions(a.copy(posterMarkedPaidAt = at), false).isEmpty())
    }

    @Test fun `an action already waiting to send is not offered again`() {
        assertTrue(JobProgress.nextActions(agreement(), true, pending = setOf(OpType.COMPLETE)).isEmpty())
        val confirmed = agreement().copy(workerConfirmedAt = at)
        assertTrue(JobProgress.nextActions(confirmed, true, pending = setOf(OpType.PAID)).isEmpty())
    }

    @Test fun `an open report blocks confirming but not payment`() {
        val held = agreement().copy(hasOpenReport = true)
        assertTrue(JobProgress.nextActions(held, true).isEmpty())
        assertEquals(listOf(NextAction.RecordPayment), JobProgress.nextActions(held.copy(workerConfirmedAt = at), true))
    }

    // Status

    @Test fun `the chip says where the job stands`() {
        assertEquals(R.string.chip_upcoming, chip(agreement()))
        assertEquals(R.string.job_status_in_progress, chip(agreement(startsIn = -1)))
        assertEquals(R.string.chip_confirm_done, chip(agreement(startsIn = -9)))
        assertEquals(R.string.job_status_in_progress, chip(agreement(startsIn = -9, minutes = null)))
        assertEquals(R.string.chip_confirm_done, chip(agreement(startsIn = -24, minutes = null)))

        val mine = agreement(startsIn = -9).copy(workerConfirmedAt = at)
        assertEquals(R.string.step_waiting_poster, chip(mine))
        assertEquals(R.string.chip_confirm_done, chip(mine, isWorker = false))
        assertEquals(R.string.chip_waiting_worker, chip(agreement().copy(posterConfirmedAt = at), isWorker = false))

        val done = agreement(startsIn = -9).done()
        assertEquals(R.string.chip_awaiting_payment, chip(done))
        assertEquals(R.string.chip_mark_paid, chip(done, isWorker = false))
        val marked = done.copy(posterMarkedPaidAt = at)
        assertEquals(R.string.chip_confirm_paid, chip(marked))
        assertEquals(R.string.step_marked_paid, chip(marked, isWorker = false))
        assertEquals(R.string.chip_completed, chip(marked.copy(workerConfirmedPaidAt = at)))
        assertEquals(R.string.chip_on_hold, chip(marked.copy(hasOpenReport = true)))
    }

    @Test fun `an action waiting on the phone isn't asked for again`() {
        val a = agreement(startsIn = -9)
        for (type in listOf(OpType.COMPLETE, OpType.PAID)) {
            val status = JobProgress.status(a, true, now, setOf(type))
            assertEquals(R.string.status_pending_sync, status.text)
            assertEquals(StatusTone.Info, status.tone)
        }
        assertEquals(R.string.chip_confirm_done, JobProgress.status(a, true, now, setOf(OpType.RATE)).text)
    }

    @Test fun `every application status has its own words`() {
        assertEquals(R.string.row_applied, JobProgress.applicationStatus(AppStatus.PENDING).text)
        assertEquals(R.string.status_pending_sync, JobProgress.applicationStatus(AppStatus.PENDING_SYNC).text)
        assertEquals(R.string.status_accepted, JobProgress.applicationStatus(AppStatus.ACCEPTED).text)
        assertEquals(R.string.status_rejected, JobProgress.applicationStatus(AppStatus.REJECTED).text)
        assertEquals(R.string.status_withdrawn, JobProgress.applicationStatus(AppStatus.WITHDRAWN).text)
        assertEquals(StatusTone.Danger, JobProgress.applicationStatus(AppStatus.FAILED).tone)
    }

    // Timeline

    @Test fun `the timeline is in time order and speaks to the person reading it`() {
        val a = agreement().copy(posterMarkedPaidAt = hours(1), workerConfirmedAt = at)
        assertEquals(
            listOf(R.string.event_accepted_you, R.string.event_you_confirmed, R.string.event_poster_marked_paid),
            JobProgress.timeline(a, true).map { it.text },
        )
        assertEquals(
            listOf(R.string.event_you_accepted, R.string.event_worker_confirmed, R.string.event_you_marked_paid),
            JobProgress.timeline(a, false).map { it.text },
        )
        val paid = a.copy(posterConfirmedAt = at, workerConfirmedPaidAt = hours(2))
        assertEquals(R.string.event_you_received, JobProgress.timeline(paid, true).last().text)
        assertEquals(R.string.event_worker_received, JobProgress.timeline(paid, false).last().text)
        assertEquals(5, JobProgress.timeline(paid, true).size)
    }

    // Pay totals

    @Test fun `agreed pay multiplies hours for hourly jobs only, in whole pesewas`() {
        assertEquals(6000L, PayTotals.agreed(agreement(minutes = 300, pay = 1200, unit = "hour")))
        assertEquals(1875L, PayTotals.agreed(agreement(minutes = 90, pay = 1250, unit = "hour")))
        assertEquals(8000L, PayTotals.agreed(agreement(minutes = 300)))
        assertNull(PayTotals.agreed(agreement(minutes = null, pay = 1200, unit = "hour")))
    }

    @Test fun `an hourly job with no planned length is left out and counted apart`() {
        val jobs = listOf(agreement(), agreement(minutes = null, pay = 1200, unit = "hour")).map { it.copy(workerConfirmedPaidAt = at) }
        assertEquals(PayTotals.Total(8000, 1, 1), PayTotals.received(jobs))
    }

    @Test fun `received counts only what the worker confirmed`() {
        val paid = agreement().copy(workerConfirmedPaidAt = at)
        val claimed = agreement().copy(posterMarkedPaidAt = at)
        assertEquals(PayTotals.Total(8000, 1), PayTotals.received(listOf(paid, claimed)))
    }

    @Test fun `paid out leaves a disputed payment out`() {
        val paid = agreement().copy(posterMarkedPaidAt = at)
        assertEquals(PayTotals.Total(8000, 1), PayTotals.paidOut(listOf(paid, paid.copy(hasOpenReport = true), agreement())))
    }

    // Home

    @Test fun `home shows the job that needs the user before one that is only sooner`() {
        val soon = agreement("soon", startsIn = 1)
        val waiting = agreement("waiting", startsIn = -24, minutes = 60)
        val finished = agreement("finished", startsIn = -48).done().copy(workerConfirmedPaidAt = at)
        fun current(vararg a: AgreementEntity, pending: Map<String, Set<String>> = emptyMap()) =
            JobProgress.current(a.toList(), true, now, pending)?.id
        assertEquals("waiting", current(finished, soon, waiting))
        assertEquals("soon", current(finished, soon))
        assertNull(current(finished))
        // Confirmed offline: nothing more to ask, so the next job comes first.
        assertEquals("soon", current(soon, waiting, pending = mapOf("waiting" to setOf(OpType.COMPLETE))))
    }

    @Test fun `an old job waiting on someone else doesn't hide tomorrow's`() {
        val unpaid = agreement("old", startsIn = -120).done()
        val next = agreement("next")
        assertEquals("next", JobProgress.current(listOf(unpaid, next), true, now)?.id)
        assertEquals("old", JobProgress.current(listOf(unpaid), true, now)?.id)
        val held = agreement("held", startsIn = -120).copy(hasOpenReport = true)
        assertEquals("next", JobProgress.current(listOf(held, next), true, now)?.id)
    }

    @Test fun `a poster's job is past once its time is over, whatever the server still calls it`() {
        fun job(startsIn: Long, minutes: Int?, status: String = "open") = JobEntity(
            "j", "Waiter", "events", 8000, "shift", "Adum", hours(startsIn), 1, false, null, status = status, durationMinutes = minutes,
        )
        assertTrue(JobProgress.isPast(job(-5, 240, "filled"), now))
        assertFalse(JobProgress.isPast(job(-5, 480), now))
        assertFalse(JobProgress.isPast(job(-5, null), now))
        assertTrue(JobProgress.isPast(job(-30, null), now))
        assertTrue(JobProgress.isPast(job(5, 240, "cancelled"), now))
        assertTrue(JobProgress.isPast(job(5, 240, "completed"), now))
        assertTrue(JobProgress.takesApplicants(job(-5, 480), now))
        assertFalse(JobProgress.takesApplicants(job(-5, 480).copy(slotsRemaining = 0), now))
        assertFalse(JobProgress.takesApplicants(job(5, 240, "cancelled"), now))
    }

    @Test fun `only unsent ops count as pending`() {
        val ops = listOf(
            OutboxOp("1", OpType.COMPLETE, "a", "{}", 0),
            OutboxOp("2", OpType.PAID, "a", "{}", 0),
            OutboxOp("3", OpType.RATE, "b", "{}", 0, status = OpStatus.REJECTED),
        )
        assertEquals(mapOf("a" to setOf(OpType.COMPLETE, OpType.PAID)), ops.pendingTypesByTarget())
    }

    @Test fun `an unreadable time is no time`() {
        assertNull(instantOrNull(""))
        assertNull(instantOrNull(null))
        assertEquals(now, instantOrNull(at))
    }
}

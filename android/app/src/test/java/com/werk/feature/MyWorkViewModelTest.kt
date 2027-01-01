package com.werk.feature

import com.werk.core.data.WerkRepository
import com.werk.core.database.AgreementEntity
import com.werk.core.database.ApplicationWithJob
import com.werk.core.database.JobEntity
import com.werk.core.database.OpStatus
import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import com.werk.core.network.OtpRequestResponse
import com.werk.core.ui.NextAction
import com.werk.feature.mywork.AgreementCard
import com.werk.feature.mywork.CardSteps
import com.werk.feature.mywork.MyWorkViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.time.Instant
import java.util.UUID

/** Rating through the RATE op: shown only when the server says canRate, hidden while queued. */
@OptIn(ExperimentalCoroutinesApi::class)
class MyWorkViewModelTest {
    private class Repo : WerkRepository {
        val agreements = MutableStateFlow<List<AgreementEntity>>(emptyList())
        val outbox = MutableStateFlow<List<OutboxOp>>(emptyList())
        override fun openJobs() = MutableStateFlow(emptyList<JobEntity>())
        override fun job(id: String) = emptyFlow<JobEntity?>()
        override fun applicationForJob(jobId: String) = emptyFlow<com.werk.core.database.ApplicationEntity?>()
        override fun myApplications() = MutableStateFlow(emptyList<ApplicationWithJob>())
        override fun myAgreements() = agreements
        override fun outbox() = outbox
        val lastUpdated = MutableStateFlow<Long?>(null)
        override fun lastUpdated() = lastUpdated
        override suspend fun refreshJobs() {}
        override suspend fun refreshJob(id: String) {}
        override fun syncNow() {}
        override suspend fun apply(jobId: String) {}
        override suspend fun confirmDone(agreementId: String) {}
        override suspend fun recordPaid(agreementId: String, declaration: String) {}
        override suspend fun report(agreementId: String, type: String, details: String?) {}
        override suspend fun rate(agreementId: String, stars: Int, comment: String?) {
            outbox.value = outbox.value + OutboxOp(UUID.randomUUID().toString(), OpType.RATE, agreementId, "{\"stars\":$stars}", 0)
        }
        override suspend fun dismissOp(opId: String) {}
        override suspend fun requestOtp(phone: String) = OtpRequestResponse()
        override suspend fun signIn(phone: String, code: String, role: String, inviteCode: String?) {}
        override suspend fun signOut() {}
    }

    private val done = AgreementEntity(
        id = "g1", jobId = "j", workerId = "w", posterId = "p", jobTitle = "Waiter", shortCode = null,
        payAmountPesewas = 8000, payUnit = "shift", startsAt = "2026-12-12T08:00:00Z", durationMinutes = null,
        locationText = null, contactPhone = null, acceptedAt = "", isComplete = true, canRate = true,
    )

    @Before fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())
    @After fun tearDown() = Dispatchers.resetMain()

    @Test fun `rate is offered once both confirmed, then hidden while the op is queued`() = runTest {
        val repo = Repo().apply { agreements.value = listOf(done.copy(canRate = false)) }
        val vm = MyWorkViewModel(repo, MutableStateFlow(true))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        assertFalse(vm.state.value.completed.single().showRate)

        repo.agreements.value = listOf(done)
        assertTrue(vm.state.value.completed.single().showRate)

        vm.rate("g1", 5, "Great")
        val card = vm.state.value.completed.single()
        assertEquals(OpType.RATE, card.pending.single().type)
        assertFalse(card.showRate)
    }

    @Test fun `a rejected rating stays visible with no second rate button`() = runTest {
        val repo = Repo().apply {
            agreements.value = listOf(done)
            outbox.value = listOf(OutboxOp("o", OpType.RATE, "g1", "{}", 0, status = OpStatus.REJECTED, reason = "NOT_COMPLETED"))
        }
        val vm = MyWorkViewModel(repo, MutableStateFlow(true))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        val card = vm.state.value.completed.single()
        assertEquals("NOT_COMPLETED", card.rejected.single().reason)
        assertFalse(card.showRate)
    }

    // What a card offers

    private val at = "2026-12-12T16:00:00Z"
    private val fresh = done.copy(isComplete = false, canRate = false)
    private fun op(type: String) = OutboxOp(type, type, "g1", "{}", 0)

    @Test fun `a poster can say they paid before confirming, but confirming stays the main step`() {
        val steps = AgreementCard(fresh).steps(isPoster = true)
        assertEquals(CardSteps(NextAction.ConfirmDone, listOf(NextAction.RecordPayment)), steps)
        assertEquals(CardSteps(NextAction.ConfirmDone), AgreementCard(fresh).steps(isPoster = false))
    }

    @Test fun `an open report leaves the poster only the payment record`() {
        val card = AgreementCard(fresh.copy(hasOpenReport = true))
        assertEquals(CardSteps(others = listOf(NextAction.RecordPayment)), card.steps(isPoster = true))
        assertEquals(CardSteps(), card.steps(isPoster = false))
        assertFalse(card.canReport)
    }

    @Test fun `once the poster confirmed, recording the payment is the main step and comes once`() {
        val confirmed = fresh.copy(posterConfirmedAt = at)
        assertEquals(CardSteps(NextAction.RecordPayment), AgreementCard(confirmed).steps(isPoster = true))
        assertEquals(CardSteps(), AgreementCard(confirmed.copy(posterMarkedPaidAt = at)).steps(isPoster = true))
    }

    @Test fun `a queued action is not offered again`() {
        val paying = AgreementCard(fresh, pending = listOf(op(OpType.PAID)))
        assertEquals(CardSteps(NextAction.ConfirmDone), paying.steps(isPoster = true))
        val confirming = AgreementCard(fresh, pending = listOf(op(OpType.COMPLETE)))
        assertEquals(CardSteps(others = listOf(NextAction.RecordPayment)), confirming.steps(isPoster = true))
        assertTrue(confirming.canReport)
        assertFalse(AgreementCard(fresh, pending = listOf(op(OpType.REPORT))).canReport)
    }

    @Test fun `a worker records the payment first, then rates`() {
        val complete = done.copy(workerConfirmedAt = at, posterConfirmedAt = at)
        assertEquals(
            CardSteps(NextAction.RecordPayment, listOf(NextAction.Rate)), AgreementCard(complete).steps(isPoster = false),
        )
        assertEquals(
            CardSteps(NextAction.Rate), AgreementCard(complete.copy(workerConfirmedPaidAt = at)).steps(isPoster = false),
        )
    }

    @Test fun `the clock reaches the screen, and nothing counts as empty before the first load`() = runTest {
        val repo = Repo()
        val now = Instant.parse("2026-12-12T08:00:00Z")
        val vm = MyWorkViewModel(repo, MutableStateFlow(true), now = MutableStateFlow(now.toEpochMilli()))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        assertEquals(now, vm.state.value.now)
        assertFalse(vm.state.value.hasSynced)

        repo.lastUpdated.value = 1L
        assertTrue(vm.state.value.hasSynced)
    }
}

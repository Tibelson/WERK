package com.werk.feature

import com.werk.R
import com.werk.core.data.WerkRepository
import com.werk.core.database.AgreementEntity
import com.werk.core.database.AppStatus
import com.werk.core.database.ApplicationEntity
import com.werk.core.database.ApplicationWithJob
import com.werk.core.database.JobEntity
import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import com.werk.core.network.OtpRequestResponse
import com.werk.feature.jobs.JobDetailViewModel
import com.werk.feature.jobs.JobsViewModel
import com.werk.feature.jobs.jobStatus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.IOException
import java.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class JobsViewModelTest {

    private class FakeRepo : WerkRepository {
        val jobs = MutableStateFlow<List<JobEntity>>(emptyList())
        val apps = MutableStateFlow<List<ApplicationEntity>>(emptyList())
        var failRefresh: Exception? = null
        var refreshCount = 0
        val applied = mutableListOf<String>()

        override fun openJobs() = jobs
        override fun job(id: String) = jobs.map { l -> l.find { it.id == id } }
        override fun applicationForJob(jobId: String) = apps.map { l -> l.find { it.jobId == jobId } }
        override fun myApplications(): Flow<List<ApplicationWithJob>> =
            apps.map { l -> l.map { ApplicationWithJob(it, null, null, null, null, null) } }
        val agreements = MutableStateFlow<List<AgreementEntity>>(emptyList())
        val ops = MutableStateFlow<List<OutboxOp>>(emptyList())
        override fun myAgreements() = agreements
        override fun outbox() = ops
        override fun lastUpdated() = MutableStateFlow<Long?>(null)
        override suspend fun refreshJobs() { refreshCount++; failRefresh?.let { throw it } }
        override suspend fun refreshJob(id: String) { throw IOException("offline") }
        override fun syncNow() {}
        override suspend fun apply(jobId: String) {
            applied += jobId
            apps.value = apps.value + ApplicationEntity("op", jobId, "w", AppStatus.PENDING_SYNC, createdAt = "")
        }
        override suspend fun confirmDone(agreementId: String) {}
        override suspend fun recordPaid(agreementId: String, declaration: String) {}
        override suspend fun report(agreementId: String, type: String, details: String?) {}
        override suspend fun rate(agreementId: String, stars: Int, comment: String?) {}
        override suspend fun dismissOp(opId: String) {}
        override suspend fun requestOtp(phone: String) = OtpRequestResponse()
        override suspend fun signIn(phone: String, code: String, role: String, inviteCode: String?) {}
        override suspend fun signOut() {}
    }

    private val job = JobEntity(
        id = "j1", title = "Weekend waiter", category = "hospitality", payAmountPesewas = 8000, payUnit = "shift",
        area = "Adum", startsAt = "2026-12-12T08:00:00Z", slotsRemaining = 2, posterVerified = true, shortCode = "J4821",
    )

    private val now = Instant.parse("2026-12-11T08:00:00Z")

    private val agreement = AgreementEntity(
        id = "g", jobId = "j1", workerId = "w", posterId = "p", jobTitle = "Weekend waiter", shortCode = "J4821",
        payAmountPesewas = 8000, payUnit = "shift", startsAt = "2026-12-12T08:00:00Z", durationMinutes = 480,
        locationText = "Adum", contactPhone = null, acceptedAt = "2026-12-08T16:42:00Z",
    )

    @Before fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())
    @After fun tearDown() = Dispatchers.resetMain()

    @Test fun `loading then data then offline`() = runTest {
        val repo = FakeRepo()
        val online = MutableStateFlow(true)
        val vm = JobsViewModel(repo, online)
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }

        assertEquals(1, repo.refreshCount)
        assertTrue(vm.state.value.jobs.isEmpty())

        repo.jobs.value = listOf(job)
        assertEquals("Weekend waiter", vm.state.value.jobs.single().title)
        assertEquals(8000L, vm.state.value.jobs.single().payPesewas)
        assertFalse(vm.state.value.isOffline)

        online.value = false
        assertTrue(vm.state.value.isOffline)
    }

    @Test fun `refresh without network shows the saved list and a network error`() = runTest {
        val repo = FakeRepo().apply { failRefresh = IOException("offline"); jobs.value = listOf(job) }
        val vm = JobsViewModel(repo, MutableStateFlow(false))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }

        assertEquals(R.string.error_network, vm.state.value.error)
        assertEquals(1, vm.state.value.jobs.size)
        assertFalse(vm.state.value.isLoading)
    }

    @Test fun `applying offline shows pending and the waiting message, once`() = runTest {
        val repo = FakeRepo().apply { jobs.value = listOf(job) }
        val vm = JobDetailViewModel("j1", repo, MutableStateFlow(false))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        advanceUntilIdle()

        assertTrue(vm.state.value.canApply)
        vm.apply()
        advanceUntilIdle()

        assertEquals(AppStatus.PENDING_SYNC, vm.state.value.application?.status)
        assertEquals(R.string.apply_sending, vm.state.value.message)
        assertFalse(vm.state.value.canApply)

        vm.apply() // double tap does nothing
        assertEquals(listOf("j1"), repo.applied)
        assertEquals("j1", vm.state.first().job?.id)
    }

    @Test fun `a card says where the worker's application stands and how many places are left`() = runTest {
        val repo = FakeRepo().apply {
            jobs.value = listOf(job.copy(slots = 3), job.copy(id = "j2"))
            // Newest first, as the DAO gives them.
            apps.value = listOf(
                ApplicationEntity("again", "j1", "w", AppStatus.PENDING, createdAt = ""),
                ApplicationEntity("refused", "j1", "w", AppStatus.FAILED, createdAt = ""),
            )
        }
        val vm = JobsViewModel(repo, MutableStateFlow(true)) { now }
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }

        val (applied, other) = vm.state.value.jobs
        assertTrue(applied.applied)
        assertEquals(AppStatus.PENDING, applied.applicationStatus)
        assertEquals("hospitality", applied.category)
        assertEquals(2, applied.slotsRemaining)
        assertEquals(3, applied.slots)
        assertFalse(other.applied)
        assertNull(other.applicationStatus)
        assertEquals(now, vm.state.value.now)
    }

    @Test fun `an accepted application goes on as its agreement`() = runTest {
        val repo = FakeRepo().apply { jobs.value = listOf(job) }
        val vm = JobDetailViewModel("j1", repo, MutableStateFlow(true)) { now }
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        advanceUntilIdle()
        assertEquals(R.string.job_status_open, vm.state.value.status?.text)
        assertTrue(vm.state.value.steps.isEmpty())

        repo.apps.value = listOf(ApplicationEntity("a", "j1", "w", AppStatus.ACCEPTED, agreementId = "g", createdAt = ""))
        advanceUntilIdle()
        assertNull(vm.state.value.agreement)
        assertEquals(R.string.status_accepted, vm.state.value.status?.text)
        assertEquals(R.string.step_applied, vm.state.value.steps.first().title)

        repo.agreements.value = listOf(agreement)
        advanceUntilIdle()
        assertEquals("g", vm.state.value.agreement?.id)
        assertEquals(R.string.chip_upcoming, vm.state.value.status?.text)
        assertEquals(R.string.step_accepted, vm.state.value.steps.first().title)

        repo.ops.value = listOf(OutboxOp("o", OpType.COMPLETE, "g", "{}", 0))
        advanceUntilIdle()
        assertEquals(R.string.status_pending_sync, vm.state.value.status?.text)
    }

    @Test fun `a job's own status follows its places and, when asked, its date`() {
        val dayAfter = Instant.parse("2026-12-14T08:00:00Z")
        assertEquals(R.string.job_status_open, jobStatus(job, now).text)
        assertEquals(R.string.job_status_open, jobStatus(job).text)
        assertEquals(R.string.jobs_ended, jobStatus(job, dayAfter).text)
        assertEquals(R.string.job_status_filled, jobStatus(job.copy(slotsRemaining = 0), now).text)
        assertEquals(R.string.job_status_cancelled, jobStatus(job.copy(status = "cancelled"), dayAfter).text)
        assertEquals(R.string.jobs_closed, jobStatus(job.copy(status = "new_one"), now).text)
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class SignInViewModelTest {
    @Before fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())
    @After fun tearDown() = Dispatchers.resetMain()

    @Test fun `sends the chosen role and starts fresh after signing in`() = runTest {
        var signedIn: Triple<String, String, String>? = null
        val repo = object : WerkRepository by NoRepo {
            override suspend fun requestOtp(phone: String) = OtpRequestResponse(devCode = "123456")
            override suspend fun signIn(phone: String, code: String, role: String, inviteCode: String?) { signedIn = Triple(phone, code, role) }
        }
        val vm = com.werk.feature.onboarding.SignInViewModel(repo, showDevCode = true)
        vm.onRoleChange("poster"); vm.onPhoneChange("0241234567"); vm.requestCode()
        assertEquals("123456", vm.state.value.devCode)
        vm.onCodeChange("123456"); vm.verify()
        assertEquals(Triple("+233241234567", "123456", "poster"), signedIn)
        assertEquals(com.werk.feature.onboarding.SignInUiState(), vm.state.value)
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class AgentInviteCodeTest {
    @Before fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())
    @After fun tearDown() = Dispatchers.resetMain()

    @Test fun `a wrong invite code keeps the code step so the same OTP can be retried`() = runTest {
        val calls = mutableListOf<Pair<String, String?>>()
        val repo = object : WerkRepository by NoRepo {
            override suspend fun requestOtp(phone: String) = OtpRequestResponse()
            override suspend fun signIn(phone: String, code: String, role: String, inviteCode: String?) {
                calls += code to inviteCode
                if (!inviteCode.equals("WERK-AGENT-DEMO", ignoreCase = true)) {
                    throw com.werk.core.network.ApiException(403, "NOT_ALLOWED", "That agent invite code is not right.")
                }
            }
        }
        val vm = com.werk.feature.onboarding.SignInViewModel(repo, showDevCode = false)
        vm.onRoleChange("agent"); vm.onInviteCodeChange("WERK-AGNT"); vm.onPhoneChange("0241234567"); vm.requestCode()
        vm.onCodeChange("654321"); vm.verify()

        assertEquals(R.string.signin_invite_wrong, vm.state.value.error)
        assertEquals(com.werk.feature.onboarding.SignInUiState.Step.CODE, vm.state.value.step)
        assertEquals("654321", vm.state.value.code)

        vm.onInviteCodeChange("werk-agent-demo"); vm.verify()
        assertEquals(listOf("654321" to "WERK-AGNT", "654321" to "werk-agent-demo"), calls)
        assertEquals(com.werk.feature.onboarding.SignInUiState(), vm.state.value)
    }

    @Test fun `the invite code is only sent for the agent role`() = runTest {
        var sent: String? = "unset"
        val repo = object : WerkRepository by NoRepo {
            override suspend fun requestOtp(phone: String) = OtpRequestResponse()
            override suspend fun signIn(phone: String, code: String, role: String, inviteCode: String?) { sent = inviteCode }
        }
        val vm = com.werk.feature.onboarding.SignInViewModel(repo, showDevCode = false)
        vm.onRoleChange("agent"); vm.onInviteCodeChange("WERK-AGENT-DEMO"); vm.onRoleChange("worker")
        vm.onPhoneChange("0241234567"); vm.requestCode(); vm.onCodeChange("123456"); vm.verify()
        assertNull(sent)
    }
}

private val NoRepo: WerkRepository = java.lang.reflect.Proxy.newProxyInstance(
    WerkRepository::class.java.classLoader, arrayOf(WerkRepository::class.java),
) { _, _, _ -> throw UnsupportedOperationException() } as WerkRepository

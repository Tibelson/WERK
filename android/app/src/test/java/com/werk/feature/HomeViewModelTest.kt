package com.werk.feature

import com.werk.R
import com.werk.core.data.ProfileEdit
import com.werk.core.data.ProfileRepository
import com.werk.core.data.WerkRepository
import com.werk.core.database.AgreementEntity
import com.werk.core.database.AppStatus
import com.werk.core.database.ApplicantEntity
import com.werk.core.database.ApplicationEntity
import com.werk.core.database.ApplicationWithJob
import com.werk.core.database.JobEntity
import com.werk.core.database.MeEntity
import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import com.werk.core.database.PosterJobRow
import com.werk.core.network.OtpRequestResponse
import com.werk.core.ui.initials
import com.werk.feature.home.HomeUiState
import com.werk.feature.home.HomeViewModel
import com.werk.feature.home.jobsForYou
import com.werk.feature.home.neediestFirst
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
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
import java.time.Duration
import java.time.Instant

/** What Home puts first for each role, and when it may say there is nothing. */
@OptIn(ExperimentalCoroutinesApi::class)
class HomeViewModelTest {
    private class Repo : WerkRepository {
        val jobs = MutableStateFlow<List<JobEntity>>(emptyList())
        val apps = MutableStateFlow<List<ApplicationWithJob>>(emptyList())
        val agreements = MutableStateFlow<List<AgreementEntity>>(emptyList())
        val outbox = MutableStateFlow<List<OutboxOp>>(emptyList())
        var failRefresh: Exception? = null
        override fun openJobs() = jobs
        override fun job(id: String) = emptyFlow<JobEntity?>()
        override fun applicationForJob(jobId: String) = emptyFlow<ApplicationEntity?>()
        override fun myApplications() = apps
        override fun myAgreements() = agreements
        override fun outbox() = outbox
        override fun lastUpdated() = MutableStateFlow<Long?>(null)
        override suspend fun refreshJobs() { failRefresh?.let { throw it } }
        override suspend fun refreshJob(id: String) {}
        override fun syncNow() {}
        override suspend fun apply(jobId: String) {}
        override suspend fun confirmDone(agreementId: String) {}
        override suspend fun recordPaid(agreementId: String, declaration: String) {}
        override suspend fun report(agreementId: String, type: String, details: String?) {}
        override suspend fun rate(agreementId: String, stars: Int, comment: String?) {}
        override suspend fun dismissOp(opId: String) {}
        override suspend fun requestOtp(phone: String) = OtpRequestResponse()
        override suspend fun signIn(phone: String, code: String, role: String, inviteCode: String?) {}
        override suspend fun signOut() {}
    }

    private class Profile(user: MeEntity? = null) : ProfileRepository {
        val user = MutableStateFlow(user)
        override fun me() = user
        override suspend fun refreshMe() {}
        override suspend fun updateProfile(before: MeEntity?, edit: ProfileEdit) {}
        override suspend fun submitVerification(idType: String, idNumber: String, jpeg: ByteArray) {}
        override suspend fun deleteAccount() {}
    }

    private val now = Instant.parse("2027-01-15T08:00:00Z")
    private fun hours(h: Long) = now.plus(Duration.ofHours(h)).toString()

    private fun job(id: String, startsIn: Long, category: String = "retail", status: String = "open") =
        JobEntity(id, id, category, 5000, "task", "Adum", hours(startsIn), 1, false, null, status = status)

    private fun agreement(id: String, startsIn: Long) = AgreementEntity(
        id = id, jobId = "j-$id", workerId = "w", posterId = "p", jobTitle = "Waiter", shortCode = "J1",
        payAmountPesewas = 8000, payUnit = "shift", startsAt = hours(startsIn), durationMinutes = 480,
        locationText = "Adum", contactPhone = null, acceptedAt = hours(-48),
    )

    private fun application(id: String, status: String, startsIn: Long) = ApplicationWithJob(
        ApplicationEntity(id, "j-$id", "w", status, createdAt = hours(-2)), "Mover", 5000, "task", "Kejetia", hours(startsIn),
    )

    private fun TestScope.home(
        repo: Repo,
        poster: PosterViewModelsTest.FakePoster = PosterViewModelsTest.FakePoster(),
        user: MeEntity? = null,
        isPoster: Boolean = false,
        synced: MutableStateFlow<Boolean> = MutableStateFlow(true),
    ): HomeViewModel {
        val vm = HomeViewModel(
            repo, poster, Profile(user), MutableStateFlow(true), synced, isPoster, MutableStateFlow(now.toEpochMilli()),
        )
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        return vm
    }

    private val HomeViewModel.ui: HomeUiState get() = state.value

    @Before fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())
    @After fun tearDown() = Dispatchers.resetMain()

    @Test fun `a worker sees who they are, what they earned and the job that needs them`() = runTest {
        val paid = agreement("paid", -72).copy(
            workerConfirmedAt = hours(-60), posterConfirmedAt = hours(-60), isComplete = true, workerConfirmedPaidAt = hours(-50),
        )
        val repo = Repo().apply { agreements.value = listOf(paid, agreement("next", 24), agreement("over", -10)) }
        val vm = home(repo, user = MeEntity("w", "+233241234567", "worker", "phone", name = " Kwesi Boateng ", area = ""))

        assertEquals("Kwesi Boateng", vm.ui.name)
        assertNull(vm.ui.area)
        assertEquals(8000L, vm.ui.total.pesewas)
        assertEquals("over", vm.ui.current?.agreementId)
        assertEquals(R.string.chip_confirm_done, vm.ui.current?.status?.text)

        repo.outbox.value = listOf(OutboxOp("o", OpType.COMPLETE, "over", "{}", 0))
        assertEquals("next", vm.ui.current?.agreementId)
    }

    @Test fun `an open application holds the card until there is an agreement`() = runTest {
        val repo = Repo().apply {
            apps.value = listOf(
                application("late", AppStatus.PENDING, -1),
                application("no", AppStatus.REJECTED, 24),
                application("open", AppStatus.PENDING_SYNC, 24),
            )
        }
        val vm = home(repo)
        assertEquals("j-open", vm.ui.current?.jobId)
        assertNull(vm.ui.current?.agreementId)
        assertEquals(R.string.status_pending_sync, vm.ui.current?.status?.text)

        repo.agreements.value = listOf(agreement("a", 24))
        assertEquals("a", vm.ui.current?.agreementId)
    }

    @Test fun `an empty section is only claimed after a sync that worked`() = runTest {
        val synced = MutableStateFlow(false)
        val vm = home(Repo(), synced = synced)
        assertTrue(vm.ui.isLoading)
        assertFalse(vm.ui.canShowEmpty)
        synced.value = true
        assertFalse(vm.ui.isLoading)
        assertTrue(vm.ui.canShowEmpty)

        val failed = home(Repo().apply { failRefresh = IOException("offline") }, synced = MutableStateFlow(false))
        assertEquals(R.string.error_network, failed.ui.error)
        assertTrue(failed.ui.loadFailed)
        assertFalse(failed.ui.canShowEmpty)
    }

    @Test fun `a poster sees applicants waiting and the worker's name`() = runTest {
        val poster = PosterViewModelsTest.FakePoster().apply {
            jobs.value = listOf(job("open", 24))
            applicants.value = listOf(
                ApplicantEntity("x", "open", "other", "Esi", "pending", "phone", null, 0, null, null),
                ApplicantEntity("y", "j-a", "w", "Kwesi", "accepted", "phone", null, 0, null, null),
            )
        }
        val repo = Repo().apply { agreements.value = listOf(agreement("a", 24).copy(posterMarkedPaidAt = hours(-1))) }
        val vm = home(repo, poster, isPoster = true)
        assertEquals(1, vm.ui.applicantsWaiting)
        assertEquals("Kwesi", vm.ui.current?.workerName)
        assertEquals(8000L, vm.ui.total.pesewas)
        assertEquals(listOf("open"), vm.ui.yourJobs.map { it.job.id })
        assertTrue(vm.ui.jobsForYou.isEmpty())
    }

    @Test fun `jobs for you puts the worker's kinds of work first, then the soonest`() {
        val jobs = listOf(job("later-mine", 48, "cleaning"), job("soon-other", 2), job("soon-mine", 24, "cleaning"))
        assertEquals(listOf("soon-mine", "later-mine", "soon-other"), jobsForYou(jobs, listOf("cleaning"), emptySet(), now).map { it.id })
    }

    @Test fun `jobs for you leaves out started, closed and already applied jobs`() {
        val jobs = listOf(job("started", -1), job("filled", 5, status = "filled"), job("applied", 5), job("open", 5))
        assertEquals(listOf("open"), jobsForYou(jobs, emptyList(), setOf("applied"), now).map { it.id })
    }

    @Test fun `a poster sees jobs with applicants waiting first and past jobs last`() {
        val rows = listOf(
            PosterJobRow(job("past", -50, status = "completed"), 2), PosterJobRow(job("open", 5), 0), PosterJobRow(job("waiting", 9), 2),
        )
        assertEquals(listOf("waiting", "open", "past"), neediestFirst(rows, now).map { it.job.id })
    }

    @Test fun `initials come from real words only`() {
        val cases = mapOf(
            "Kwesi Boateng" to "KB", "Auntie Ama Chop Bar" to "AB", "Kofi (WERK agent)" to "KA", "Esi" to "E", "" to "", "123" to "",
        )
        for ((name, expected) in cases) assertEquals(expected, initials(name))
        assertEquals("", initials(null))
    }
}

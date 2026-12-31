package com.werk.feature

import com.werk.R
import com.werk.core.data.DraftStore
import com.werk.core.data.JobDraft
import com.werk.core.data.PosterRepository
import com.werk.core.database.AppStatus
import com.werk.core.database.ApplicantEntity
import com.werk.core.database.JobEntity
import com.werk.core.database.PosterJobRow
import com.werk.core.network.ApiException
import com.werk.core.network.JobCreateDto
import com.werk.core.ui.StatusTone
import com.werk.feature.applicants.ApplicantsViewModel
import com.werk.feature.post.Field
import com.werk.feature.post.MyJobsViewModel
import com.werk.feature.post.PostJobViewModel
import com.werk.feature.post.STEP_REVIEW
import com.werk.feature.post.STEP_WHEN
import com.werk.feature.post.STEP_WHERE
import com.werk.feature.post.posterStatus
import com.werk.feature.post.toCreate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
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
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneOffset

@OptIn(ExperimentalCoroutinesApi::class)
class PosterViewModelsTest {
    class FakePoster : PosterRepository {
        val jobs = MutableStateFlow<List<JobEntity>>(emptyList())
        val applicants = MutableStateFlow<List<ApplicantEntity>>(emptyList())
        val created = mutableListOf<JobCreateDto>()
        var createError: Exception? = null
        var acceptErrors = mutableListOf<Exception>()
        val acceptKeys = mutableListOf<String>()
        var refreshError: Exception? = null
        override fun myJobs() = jobs.map { l -> l.map { PosterJobRow(it, applicants.value.count { a -> a.status == "pending" }) } }
        override fun job(id: String) = jobs.map { l -> l.find { it.id == id } }
        override fun applicants(jobId: String) = applicants
        override suspend fun createJob(job: JobCreateDto): String {
            createError?.let { throw it }
            created += job; return "new-job"
        }
        override suspend fun refreshMyJobs() { refreshError?.let { throw it } }
        override suspend fun refreshApplicants(jobId: String) { refreshError?.let { throw it } }
        override suspend fun accept(jobId: String, applicationId: String, key: String) {
            acceptKeys += key
            if (acceptErrors.isNotEmpty()) throw acceptErrors.removeAt(0)
            applicants.value = applicants.value.map { if (it.applicationId == applicationId) it.copy(status = AppStatus.ACCEPTED) else it }
            jobs.value = jobs.value.map { it.copy(slotsRemaining = it.slotsRemaining - 1) }
        }
        override suspend fun reject(applicationId: String, key: String) {
            applicants.value = applicants.value.map { if (it.applicationId == applicationId) it.copy(status = AppStatus.REJECTED) else it }
        }
        override fun syncNow() {}
    }

    class MemDrafts : DraftStore {
        var saved: JobDraft? = null
        override fun load() = saved
        override fun save(d: JobDraft) { saved = d }
        override fun clear() { saved = null }
    }

    private val now = LocalDateTime.of(2026, 12, 7, 10, 0)
    private val job = JobEntity("j1", "Waiter", "hospitality", 8050, "shift", "Adum", "2026-12-12T08:00:00Z", 1, false, "J4821", posterId = "p")
    private fun applicant(id: String) = ApplicantEntity(id, "j1", "w-$id", "Kofi", "pending", "phone", null, 0, null, null)

    @Before fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())
    @After fun tearDown() = Dispatchers.resetMain()

    @Test fun `wizard validates each step, saves the draft, and posts pesewas`() = runTest {
        val repo = FakePoster(); val drafts = MemDrafts(); val online = MutableStateFlow(true)
        val vm = PostJobViewModel(repo, drafts, online, ZoneOffset.UTC) { now }
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        assertEquals("2026-12-08", vm.state.value.draft.date)

        vm.next()
        assertEquals(setOf(Field.TITLE, Field.CATEGORY), vm.state.value.errors)
        vm.update(vm.state.value.draft.copy(title = "Weekend waiter", category = "hospitality"))
        assertTrue(vm.state.value.errors.isEmpty())
        vm.next()
        assertEquals(STEP_WHERE, vm.state.value.draft.step)
        assertEquals(STEP_WHERE, drafts.saved?.step)

        vm.update(vm.state.value.draft.copy(area = "Adum", landmark = "Behind the post office"))
        vm.next()
        vm.update(vm.state.value.draft.copy(pay = "80.5", time = "8:00", slots = "2"))
        vm.next()
        assertEquals(STEP_REVIEW, vm.state.value.draft.step)

        assertTrue(vm.back()); assertEquals(STEP_WHEN, vm.state.value.draft.step)
        vm.next()

        online.value = false
        vm.post()
        assertEquals(R.string.post_offline, vm.state.value.error)
        assertTrue(repo.created.isEmpty())

        online.value = true
        vm.post()
        val sent = repo.created.single()
        assertEquals(8050L, sent.payAmountPesewas)
        assertEquals("2026-12-08T08:00:00Z", sent.startsAt)
        assertEquals(480, sent.durationMinutes)
        assertEquals(2, sent.slots)
        assertEquals("new-job", vm.state.value.postedJobId)
        assertNull(drafts.saved)
    }

    @Test fun `a saved draft is restored, and a past start time is refused`() = runTest {
        val drafts = MemDrafts().apply { saved = JobDraft(step = STEP_WHEN, title = "Mover", category = "moving", area = "Kejetia", date = "2026-12-07", time = "09:00", pay = "50") }
        val vm = PostJobViewModel(FakePoster(), drafts, MutableStateFlow(true), ZoneOffset.UTC) { now }
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        assertEquals("Mover", vm.state.value.draft.title)
        vm.next()
        assertEquals(setOf(Field.TIME), vm.state.value.errors)
        assertEquals(STEP_WHEN, vm.state.value.draft.step)
    }

    @Test fun `draft to contract keeps money as integer pesewas`() {
        val d = JobDraft(title = " T ", category = "events", area = "Adum", date = "2026-12-10", time = "1430", hours = "3", pay = "GHS 1,200.75", gpsAddress = "ak-039-5028")
        val c = d.toCreate(ZoneOffset.UTC)
        assertEquals(120075L, c.payAmountPesewas)
        assertEquals("2026-12-10T14:30:00Z", c.startsAt)
        assertEquals("AK-039-5028", c.gpsAddress)
        assertNull(c.description)
    }

    @Test fun `my jobs - loading, data, offline error`() = runTest {
        val repo = FakePoster(); val online = MutableStateFlow(true)
        val vm = MyJobsViewModel(repo, online, MutableStateFlow(null))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        assertTrue(vm.state.value.jobs.isEmpty())
        repo.jobs.value = listOf(job)
        assertEquals("Waiter", vm.state.value.jobs.single().job.title)
        repo.refreshError = IOException(); online.value = false
        vm.refresh()
        assertTrue(vm.state.value.isOffline)
        assertEquals(R.string.error_network, vm.state.value.error)
    }

    @Test fun `accept retries with the same idempotency key, and slots full is explained`() = runTest {
        val repo = FakePoster().apply {
            jobs.value = listOf(job.copy(slotsRemaining = 2))
            applicants.value = listOf(applicant("a1"), applicant("a2"))
            acceptErrors += IOException("timeout")
        }
        var n = 0
        val vm = ApplicantsViewModel("j1", repo, MutableStateFlow(true)) { "key-${n++}" }
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }

        vm.accept("a1")
        assertEquals(R.string.error_network_action, vm.state.value.error)
        vm.accept("a1")
        assertEquals(listOf("key-0", "key-0"), repo.acceptKeys)
        assertEquals(AppStatus.ACCEPTED, vm.state.value.applicants.first().status)
        assertEquals(R.string.applicant_accepted, vm.state.value.message)

        repo.acceptErrors += ApiException(409, "SLOTS_FULL", "")
        vm.accept("a2")
        assertEquals(R.string.applicant_slots_full, vm.state.value.error)
        assertEquals("key-1", repo.acceptKeys.last())

        vm.reject("a2")
        assertEquals(AppStatus.REJECTED, vm.state.value.applicants.last().status)
    }

    @Test fun `no accepting offline or when the job is full`() = runTest {
        val online = MutableStateFlow(false)
        val repo = FakePoster().apply { jobs.value = listOf(job); applicants.value = listOf(applicant("a1")) }
        val vm = ApplicantsViewModel("j1", repo, online)
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        assertFalse(vm.state.value.canAccept)
        vm.accept("a1")
        assertTrue(repo.acceptKeys.isEmpty())
        online.value = true
        assertTrue(vm.state.value.canAccept)
        repo.jobs.value = listOf(job.copy(slotsRemaining = 0))
        assertFalse(vm.state.value.canAccept)
    }

    @Test fun `my jobs - failing to load is not the same as having none`() = runTest {
        val repo = FakePoster().apply { refreshError = IOException() }
        val clock = MutableStateFlow(Instant.parse("2026-12-07T10:00:00Z").toEpochMilli())
        val vm = MyJobsViewModel(repo, MutableStateFlow(true), MutableStateFlow(null), clock)
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        assertTrue(vm.state.value.loadFailed)
        assertFalse(vm.state.value.isEmpty)
        assertEquals(Instant.parse("2026-12-07T10:00:00Z"), vm.state.value.now)

        repo.refreshError = null
        vm.refresh()
        assertFalse(vm.state.value.loadFailed)
        assertTrue(vm.state.value.isEmpty)

        repo.jobs.value = listOf(job)
        assertFalse(vm.state.value.isEmpty)
    }

    @Test fun `an open job reads as ended once its time is over`() {
        val before = Instant.parse("2026-12-12T07:00:00Z")
        val after = Instant.parse("2026-12-12T17:00:00Z")
        val eightHours = job.copy(durationMinutes = 480)
        assertEquals(R.string.job_status_open, posterStatus(eightHours, before).text)
        assertEquals(R.string.poster_job_ended, posterStatus(eightHours, after).text)
        assertEquals(StatusTone.Neutral, posterStatus(eightHours, after).tone)
        assertEquals(R.string.job_status_filled, posterStatus(eightHours.copy(status = "filled"), before).text)
        assertEquals(R.string.job_status_in_progress, posterStatus(eightHours.copy(status = "in_progress"), before).text)
        assertEquals(R.string.job_status_completed, posterStatus(eightHours.copy(status = "completed"), after).text)
        assertEquals(R.string.job_status_cancelled, posterStatus(eightHours.copy(status = "cancelled"), before).text)
    }

    @Test fun `an error belongs to the applicant it is about`() = runTest {
        val repo = FakePoster().apply {
            jobs.value = listOf(job)
            applicants.value = listOf(applicant("a1"), applicant("a2"))
            acceptErrors += IOException("timeout")
        }
        val vm = ApplicantsViewModel("j1", repo, MutableStateFlow(true))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }

        vm.accept("a2")
        assertEquals("a2", vm.state.value.errorId)
        vm.accept("a2")
        assertNull(vm.state.value.error)
        assertNull(vm.state.value.errorId)

        repo.refreshError = IOException()
        vm.refresh()
        assertEquals(R.string.error_network, vm.state.value.error)
        assertNull(vm.state.value.errorId)
    }

    @Test fun `a job is full only once it has loaded with no places left`() = runTest {
        val repo = FakePoster()
        val vm = ApplicantsViewModel("j1", repo, MutableStateFlow(true))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        assertFalse(vm.state.value.isFull)
        repo.jobs.value = listOf(job)
        assertFalse(vm.state.value.isFull)
        repo.jobs.value = listOf(job.copy(slotsRemaining = 0))
        assertTrue(vm.state.value.isFull)
    }
}

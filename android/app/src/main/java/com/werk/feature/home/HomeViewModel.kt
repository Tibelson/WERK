package com.werk.feature.home

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.R
import com.werk.core.data.PosterRepository
import com.werk.core.data.ProfileRepository
import com.werk.core.data.WerkRepository
import com.werk.core.data.nowTicker
import com.werk.core.database.AgreementEntity
import com.werk.core.database.AppStatus
import com.werk.core.database.ApplicationWithJob
import com.werk.core.database.JobEntity
import com.werk.core.database.PosterJobRow
import com.werk.core.network.ApiException
import com.werk.core.ui.JobProgress
import com.werk.core.ui.JobStatus
import com.werk.core.ui.PayTotals
import com.werk.core.ui.TrackStep
import com.werk.core.ui.instantOrNull
import com.werk.core.ui.pendingTypesByTarget
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.IOException
import java.time.Instant

/** The tracker card: an agreement, or a worker's application that is still waiting for an answer. */
data class CurrentJob(
    val jobId: String,
    /** Null for an application. */
    val agreementId: String?,
    val title: String?,
    val shortCode: String?,
    val payPesewas: Long?,
    val payUnit: String?,
    /** Poster only; null when the worker hasn't given a name. */
    val workerName: String?,
    val startsAt: Instant?,
    val place: String?,
    val status: JobStatus,
    val steps: List<TrackStep>,
)

data class HomeUiState(
    val isPoster: Boolean = false,
    val name: String? = null,
    val area: String? = null,
    /** Worker: pay they confirmed receiving. Poster: pay they marked as paid. Never a balance. */
    val total: PayTotals.Total = PayTotals.Total(),
    val current: CurrentJob? = null,
    /** Worker: at most [HOME_JOBS]. */
    val jobsForYou: List<JobEntity> = emptyList(),
    /** Poster: at most [HOME_JOBS], those with applicants first. */
    val yourJobs: List<PosterJobRow> = emptyList(),
    /** Poster: applicants waiting on jobs that still have places. */
    val applicantsWaiting: Int = 0,
    val now: Instant = Instant.EPOCH,
    val isOffline: Boolean = false,
    val lastUpdated: Long? = null,
    /** A refresh is running, or the first sync hasn't answered yet. */
    val isLoading: Boolean = true,
    /** False until a first sync has finished: before that an empty section proves nothing. */
    val hasSynced: Boolean = false,
    @StringRes val error: Int? = null,
) {
    /** It is true that there is nothing to show, so an empty card may say so. */
    val canShowEmpty: Boolean get() = hasSynced && !isLoading
    /** Nothing was ever loaded and trying failed. */
    val loadFailed: Boolean get() = !hasSynced && error != null
}

const val HOME_JOBS = 3

@OptIn(ExperimentalCoroutinesApi::class)
class HomeViewModel(
    private val repo: WerkRepository,
    private val poster: PosterRepository,
    private val profile: ProfileRepository,
    online: Flow<Boolean>,
    /** True once sync/changes has answered at least once on this phone. */
    synced: Flow<Boolean>,
    private val isPoster: Boolean,
    now: Flow<Long> = nowTicker(System::currentTimeMillis),
) : ViewModel() {
    private val refreshing = MutableStateFlow(true)
    private val error = MutableStateFlow<Int?>(null)

    private data class Work(
        val agreements: List<AgreementEntity>,
        val applications: List<ApplicationWithJob>,
        val pending: Map<String, Set<String>>,
        val now: Instant,
        val current: AgreementEntity?,
        val workerName: String? = null,
    )

    private data class Jobs(val open: List<JobEntity> = emptyList(), val mine: List<PosterJobRow> = emptyList())

    private data class Status(val online: Boolean, val lastUpdated: Long?, val synced: Boolean, val refreshing: Boolean, val error: Int?)

    private val work: Flow<Work> = combine(repo.myAgreements(), repo.myApplications(), repo.outbox(), now) { agreements, apps, outbox, millis ->
        val pending = outbox.pendingTypesByTarget()
        val at = Instant.ofEpochMilli(millis)
        Work(agreements, apps, pending, at, JobProgress.current(agreements, !isPoster, at, pending))
    }.flatMapLatest { w ->
        val current = w.current
        if (!isPoster || current == null) {
            flowOf(w)
        } else {
            poster.applicants(current.jobId).map { rows ->
                w.copy(workerName = rows.firstOrNull { it.workerId == current.workerId }?.name?.takeIf { it.isNotBlank() })
            }
        }
    }

    private val jobs: Flow<Jobs> = if (isPoster) poster.myJobs().map { Jobs(mine = it) } else repo.openJobs().map { Jobs(open = it) }

    private val status: Flow<Status> = combine(online, repo.lastUpdated(), synced, refreshing, error) { on, last, done, busy, e ->
        Status(on, last, done, busy, e)
    }

    val state: StateFlow<HomeUiState> = combine(work, jobs, profile.me(), status) { w, j, me, s ->
        val waiting = j.mine.filter { it.pendingApplicants > 0 && JobProgress.takesApplicants(it.job, w.now) }
        HomeUiState(
            isPoster = isPoster,
            name = me?.name?.trim()?.takeIf { it.isNotEmpty() },
            area = me?.area?.trim()?.takeIf { it.isNotEmpty() },
            total = if (isPoster) PayTotals.paidOut(w.agreements) else PayTotals.received(w.agreements),
            current = w.current?.let { agreementCard(it, w) }
                ?: if (isPoster) null else openApplication(w.applications, w.now)?.let { applicationCard(it) },
            jobsForYou = jobsForYou(
                j.open, me?.categoryList.orEmpty(), w.applications.map { it.application.jobId }.toSet(), w.now,
            ).take(HOME_JOBS),
            yourJobs = neediestFirst(j.mine, w.now).take(HOME_JOBS),
            applicantsWaiting = waiting.sumOf { it.pendingApplicants },
            now = w.now,
            isOffline = !s.online,
            lastUpdated = s.lastUpdated,
            isLoading = s.refreshing || (!s.synced && s.error == null),
            hasSynced = s.synced,
            error = s.error,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), HomeUiState(isPoster = isPoster))

    init { refresh() }

    /** The same refreshes as Jobs, My jobs and Profile; each of the first two also starts a sync. */
    fun refresh() {
        refreshing.value = true
        viewModelScope.launch {
            error.value = try {
                if (isPoster) poster.refreshMyJobs() else repo.refreshJobs()
                profile.refreshMe()
                null
            } catch (e: IOException) {
                R.string.error_network
            } catch (e: ApiException) {
                R.string.error_generic
            }
            refreshing.value = false
        }
    }

    private fun agreementCard(a: AgreementEntity, w: Work) = CurrentJob(
        jobId = a.jobId, agreementId = a.id, title = a.jobTitle, shortCode = a.shortCode,
        payPesewas = a.payAmountPesewas, payUnit = a.payUnit, workerName = w.workerName,
        startsAt = instantOrNull(a.startsAt), place = a.locationText,
        status = JobProgress.status(a, !isPoster, w.now, w.pending[a.id].orEmpty()),
        steps = JobProgress.steps(a, !isPoster),
    )

    private fun applicationCard(row: ApplicationWithJob) = CurrentJob(
        jobId = row.application.jobId, agreementId = null, title = row.jobTitle, shortCode = null,
        payPesewas = row.jobPayPesewas, payUnit = row.jobPayUnit, workerName = null,
        startsAt = instantOrNull(row.jobStartsAt), place = row.jobArea,
        status = JobProgress.applicationStatus(row.application.status),
        steps = JobProgress.steps(row.application),
    )
}

/** Not started yet. */
private fun isUpcoming(startsAt: String?, now: Instant): Boolean = instantOrNull(startsAt)?.let { it >= now } ?: false

/**
 * The latest application still waiting for an answer. One for a job that has already started won't get
 * one, so it doesn't hold the card.
 */
fun openApplication(applications: List<ApplicationWithJob>, now: Instant): ApplicationWithJob? = applications.firstOrNull {
    (it.application.status == AppStatus.PENDING || it.application.status == AppStatus.PENDING_SYNC) && isUpcoming(it.jobStartsAt, now)
}

/** Open jobs the worker hasn't applied for: their own kinds of work first, soonest first within each group. */
fun jobsForYou(jobs: List<JobEntity>, categories: List<String>, appliedJobIds: Set<String>, now: Instant): List<JobEntity> {
    val (mine, others) = jobs
        .filter { it.status == "open" && isUpcoming(it.startsAt, now) && it.id !in appliedJobIds }
        .sortedBy { instantOrNull(it.startsAt) }
        .partition { it.category in categories }
    return mine + others
}

/** Jobs with applicants to answer first, then those still running, then past ones. The order given stays within each group. */
fun neediestFirst(jobs: List<PosterJobRow>, now: Instant): List<PosterJobRow> = jobs.sortedBy {
    when {
        it.pendingApplicants > 0 && JobProgress.takesApplicants(it.job, now) -> 0
        !JobProgress.isPast(it.job, now) -> 1
        else -> 2
    }
}

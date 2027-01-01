package com.werk.feature.jobs

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.R
import com.werk.core.data.WerkRepository
import com.werk.core.database.JobEntity
import com.werk.core.network.ApiException
import com.werk.core.ui.JobProgress
import com.werk.core.ui.JobStatus
import com.werk.core.ui.StatusIcon
import com.werk.core.ui.StatusTone
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.IOException
import java.time.Instant

data class JobRow(
    val id: String,
    val title: String,
    val payPesewas: Long,
    val payUnit: String,
    val area: String,
    val startsAt: String,
    val verified: Boolean,
    val applied: Boolean,
    val category: String = "other",
    val slotsRemaining: Int = 0,
    /** Null until the job's detail has been loaded once. */
    val slots: Int? = null,
    /** Where the worker's own latest application stands; an AppStatus value. */
    val applicationStatus: String? = null,
)

/** The card's data; [applicationStatus] is null when the worker hasn't applied. */
fun JobEntity.toRow(applicationStatus: String? = null) = JobRow(
    id = id, title = title, payPesewas = payAmountPesewas, payUnit = payUnit, area = area, startsAt = startsAt,
    verified = posterVerified, applied = applicationStatus != null, category = category,
    slotsRemaining = slotsRemaining, slots = slots, applicationStatus = applicationStatus,
)

/**
 * How the job itself stands, whoever applied. The server leaves a job open after its date, so with [now]
 * one whose time is over has ended.
 */
fun jobStatus(job: JobEntity, now: Instant? = null): JobStatus = when (job.status) {
    "open" -> when {
        now != null && JobProgress.isPast(job, now) -> JobStatus(R.string.jobs_ended, StatusIcon.Ended, StatusTone.Neutral)
        job.slotsRemaining <= 0 -> JobStatus(R.string.job_status_filled, StatusIcon.Done, StatusTone.Neutral)
        else -> JobStatus(R.string.job_status_open, StatusIcon.Sent, StatusTone.Info)
    }
    "filled" -> JobStatus(R.string.job_status_filled, StatusIcon.Done, StatusTone.Neutral)
    "in_progress" -> JobStatus(R.string.job_status_in_progress, StatusIcon.InProgress, StatusTone.Info)
    "completed" -> JobStatus(R.string.job_status_completed, StatusIcon.Done, StatusTone.Ok)
    "cancelled" -> JobStatus(R.string.job_status_cancelled, StatusIcon.Ended, StatusTone.Neutral)
    else -> JobStatus(R.string.jobs_closed, StatusIcon.Ended, StatusTone.Neutral)
}

data class JobsUiState(
    val jobs: List<JobRow> = emptyList(),
    val isOffline: Boolean = false,
    val lastUpdated: Long? = null,
    val isLoading: Boolean = false,
    @StringRes val error: Int? = null,
    /** The clock the list was read with, for "Today" and "Tomorrow". */
    val now: Instant = Instant.EPOCH,
)

class JobsViewModel(
    private val repo: WerkRepository,
    online: Flow<Boolean>,
    private val clock: () -> Instant = { Instant.now() },
) : ViewModel() {
    private val refreshing = MutableStateFlow(false)
    private val error = MutableStateFlow<Int?>(null)

    val state: StateFlow<JobsUiState> = combine(
        repo.openJobs(),
        repo.myApplications(),
        online,
        repo.lastUpdated(),
        combine(refreshing, error) { r, e -> r to e },
    ) { jobs, apps, isOnline, last, (isRefreshing, err) ->
        // Newest first, and the last one put in wins: applying again replaces a refused one.
        val statuses = apps.asReversed().associate { it.application.jobId to it.application.status }
        JobsUiState(
            jobs = jobs.map { it.toRow(statuses[it.id]) },
            isOffline = !isOnline,
            lastUpdated = last,
            isLoading = isRefreshing,
            error = err,
            now = clock(),
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), JobsUiState(isLoading = true))

    init { refresh() }

    fun refresh() {
        if (refreshing.value) return
        refreshing.value = true
        error.value = null
        viewModelScope.launch {
            try {
                repo.refreshJobs()
            } catch (e: IOException) {
                error.value = R.string.error_network
            } catch (e: ApiException) {
                error.value = R.string.error_generic
            } finally {
                refreshing.value = false
            }
        }
    }
}

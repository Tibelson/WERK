package com.werk.feature.post

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.R
import com.werk.core.data.PosterRepository
import com.werk.core.data.nowTicker
import com.werk.core.database.JobEntity
import com.werk.core.database.PosterJobRow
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

data class MyJobsUiState(
    val jobs: List<PosterJobRow> = emptyList(),
    val isOffline: Boolean = false,
    val lastUpdated: Long? = null,
    val isLoading: Boolean = true,
    @StringRes val error: Int? = null,
    /** The clock Active and Past are split by. */
    val now: Instant = Instant.EPOCH,
) {
    /** Nothing saved and nothing loaded: that is not the same as having no jobs. */
    val loadFailed: Boolean get() = jobs.isEmpty() && !isLoading && error != null
    val isEmpty: Boolean get() = jobs.isEmpty() && !isLoading && error == null
}

/**
 * How a job reads to the person who posted it. The server leaves a job open after its date,
 * so the date decides too.
 */
fun posterStatus(job: JobEntity, now: Instant): JobStatus = when (job.status) {
    "filled" -> JobStatus(R.string.job_status_filled, StatusIcon.Done, StatusTone.Ok)
    "in_progress" -> JobStatus(R.string.job_status_in_progress, StatusIcon.InProgress, StatusTone.Info)
    "completed" -> JobStatus(R.string.job_status_completed, StatusIcon.Done, StatusTone.Ok)
    "cancelled" -> JobStatus(R.string.job_status_cancelled, StatusIcon.Ended, StatusTone.Neutral)
    else -> if (JobProgress.isPast(job, now)) {
        JobStatus(R.string.poster_job_ended, StatusIcon.Ended, StatusTone.Neutral)
    } else {
        JobStatus(R.string.job_status_open, StatusIcon.Done, StatusTone.Info)
    }
}

class MyJobsViewModel(
    private val repo: PosterRepository,
    online: Flow<Boolean>,
    lastUpdated: Flow<Long?>,
    now: Flow<Long> = nowTicker(System::currentTimeMillis),
) : ViewModel() {
    private val loading = MutableStateFlow(true)
    private val error = MutableStateFlow<Int?>(null)

    private val saved: Flow<MyJobsUiState> = combine(repo.myJobs(), online, lastUpdated, loading, error) { jobs, on, last, l, e ->
        MyJobsUiState(jobs, !on, last, l && jobs.isEmpty(), e)
    }

    val state: StateFlow<MyJobsUiState> = combine(saved, now) { s, millis ->
        s.copy(now = Instant.ofEpochMilli(millis))
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), MyJobsUiState())

    init { refresh() }

    fun refresh() {
        loading.value = true
        viewModelScope.launch {
            error.value = try {
                repo.refreshMyJobs(); null
            } catch (e: IOException) {
                R.string.error_network
            } catch (e: ApiException) {
                R.string.error_generic
            }
            loading.value = false
        }
    }
}

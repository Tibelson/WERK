package com.werk.feature.jobs

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.R
import com.werk.core.data.WerkRepository
import com.werk.core.database.ApplicationEntity
import com.werk.core.database.JobEntity
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class JobDetailUiState(
    val job: JobEntity? = null,
    val application: ApplicationEntity? = null,
    val isOffline: Boolean = false,
    val lastUpdated: Long? = null,
    val isLoading: Boolean = true,
    @StringRes val message: Int? = null,
) {
    val canApply: Boolean
        get() = job != null && job.status == "open" && job.slotsRemaining > 0 &&
            (application == null || application.status == com.werk.core.database.AppStatus.FAILED)
}

class JobDetailViewModel(
    private val jobId: String,
    private val repo: WerkRepository,
    private val online: StateFlow<Boolean>,
) : ViewModel() {
    private val loading = MutableStateFlow(true)
    private val message = MutableStateFlow<Int?>(null)

    val state: StateFlow<JobDetailUiState> = combine(
        repo.job(jobId),
        repo.applicationForJob(jobId),
        online as Flow<Boolean>,
        repo.lastUpdated(),
        combine(loading, message) { l, m -> l to m },
    ) { job, app, isOnline, last, (isLoading, msg) ->
        JobDetailUiState(job, app, !isOnline, last, isLoading && job == null, msg)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), JobDetailUiState())

    init {
        viewModelScope.launch {
            // Detail fields come from GET /jobs/{id}; offline, the compact row is enough.
            runCatching { repo.refreshJob(jobId) }
            loading.value = false
        }
    }

    fun apply() {
        if (!state.value.canApply) return
        viewModelScope.launch {
            repo.apply(jobId)
            if (!online.value) message.value = R.string.apply_sending
        }
    }

    fun messageShown() { message.value = null }
}

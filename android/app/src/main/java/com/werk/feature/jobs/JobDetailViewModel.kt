package com.werk.feature.jobs

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.R
import com.werk.core.data.WerkRepository
import com.werk.core.database.AgreementEntity
import com.werk.core.database.ApplicationEntity
import com.werk.core.database.JobEntity
import com.werk.core.ui.JobProgress
import com.werk.core.ui.JobStatus
import com.werk.core.ui.TrackStep
import com.werk.core.ui.pendingTypesByTarget
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.Instant

data class JobDetailUiState(
    val job: JobEntity? = null,
    val application: ApplicationEntity? = null,
    val isOffline: Boolean = false,
    val lastUpdated: Long? = null,
    val isLoading: Boolean = true,
    @StringRes val message: Int? = null,
    /** The agreement the application led to, once it has synced. */
    val agreement: AgreementEntity? = null,
    /** Op types on that agreement still waiting to be sent. */
    val pending: Set<String> = emptySet(),
    val now: Instant = Instant.EPOCH,
) {
    val canApply: Boolean
        get() = job != null && job.status == "open" && job.slotsRemaining > 0 &&
            (application == null || application.status == com.werk.core.database.AppStatus.FAILED)

    /** The agreement's own status, else the application's, else the job's. */
    val status: JobStatus?
        get() = when {
            agreement != null -> JobProgress.status(agreement, true, now, pending)
            application != null -> JobProgress.applicationStatus(application.status)
            else -> job?.let { jobStatus(it) }
        }

    /** Empty when the worker hasn't applied, or the application has ended. */
    val steps: List<TrackStep>
        get() = application?.let { JobProgress.steps(it, agreement) }.orEmpty()
}

class JobDetailViewModel(
    private val jobId: String,
    private val repo: WerkRepository,
    private val online: StateFlow<Boolean>,
    private val clock: () -> Instant = { Instant.now() },
) : ViewModel() {
    private data class Mine(val application: ApplicationEntity?, val agreement: AgreementEntity?, val pending: Set<String>)

    private val loading = MutableStateFlow(true)
    private val message = MutableStateFlow<Int?>(null)

    private val mine: Flow<Mine> = combine(
        repo.applicationForJob(jobId), repo.myAgreements(), repo.outbox(),
    ) { app, agreements, outbox ->
        val agreement = app?.agreementId?.let { id -> agreements.firstOrNull { it.id == id } }
        Mine(app, agreement, agreement?.let { outbox.pendingTypesByTarget()[it.id] }.orEmpty())
    }

    val state: StateFlow<JobDetailUiState> = combine(
        repo.job(jobId),
        mine,
        online as Flow<Boolean>,
        repo.lastUpdated(),
        combine(loading, message) { l, m -> l to m },
    ) { job, own, isOnline, last, (isLoading, msg) ->
        JobDetailUiState(
            job, own.application, !isOnline, last, isLoading && job == null, msg,
            agreement = own.agreement, pending = own.pending, now = clock(),
        )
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

package com.werk.feature.applicants

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.R
import com.werk.core.data.PosterRepository
import com.werk.core.data.nowTicker
import com.werk.core.database.ApplicantEntity
import com.werk.core.database.JobEntity
import com.werk.core.network.ApiException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.IOException
import java.time.Instant
import java.util.UUID

data class ApplicantsUiState(
    val job: JobEntity? = null,
    val applicants: List<ApplicantEntity> = emptyList(),
    val isOffline: Boolean = false,
    val isLoading: Boolean = true,
    /** The application an accept/reject is in flight for. */
    val busyId: String? = null,
    @StringRes val error: Int? = null,
    @StringRes val message: Int? = null,
    /** The application [error] is about; null when loading the list failed. */
    val errorId: String? = null,
    val now: Instant = Instant.EPOCH,
) {
    val slotsLeft: Int get() = job?.slotsRemaining ?: 0
    val canAccept: Boolean get() = !isOffline && busyId == null && slotsLeft > 0
    /** Every place is taken, which is not the same as a job that hasn't loaded. */
    val isFull: Boolean get() = job != null && slotsLeft <= 0
}

private data class Local(
    val loading: Boolean = true,
    val busyId: String? = null,
    val error: Int? = null,
    val message: Int? = null,
    val errorId: String? = null,
)

/**
 * Accept/reject are online (rule 5: the slot check is one server transaction).
 * Each (application, action) keeps one Idempotency-Key for its retries, so a
 * timed-out accept that did land is not applied twice.
 */
class ApplicantsViewModel(
    private val jobId: String,
    private val repo: PosterRepository,
    online: Flow<Boolean>,
    now: Flow<Long> = nowTicker(System::currentTimeMillis),
    private val newKey: () -> String = { UUID.randomUUID().toString() },
) : ViewModel() {
    private val local = MutableStateFlow(Local())
    private val keys = mutableMapOf<String, String>()

    val state: StateFlow<ApplicantsUiState> = combine(repo.job(jobId), repo.applicants(jobId), online, local, now) { j, a, on, l, millis ->
        ApplicantsUiState(j, a, !on, l.loading && a.isEmpty(), l.busyId, l.error, l.message, l.errorId, Instant.ofEpochMilli(millis))
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ApplicantsUiState())

    init { refresh() }

    fun refresh() {
        local.update { it.copy(loading = true) }
        viewModelScope.launch {
            val e = try { repo.refreshApplicants(jobId); null } catch (e: IOException) { R.string.error_network } catch (e: ApiException) { R.string.error_generic }
            local.update { it.copy(loading = false, error = e, errorId = null) }
        }
    }

    fun accept(applicationId: String) = act(applicationId, "accept", R.string.applicant_accepted) {
        repo.accept(jobId, applicationId, it)
    }

    fun reject(applicationId: String) = act(applicationId, "reject", R.string.applicant_rejected) {
        repo.reject(applicationId, it)
    }

    fun messageShown() = local.update { it.copy(message = null) }

    private fun act(id: String, action: String, done: Int, call: suspend (String) -> Unit) {
        if (local.value.busyId != null) return
        if (state.value.isOffline) return local.update { it.copy(error = R.string.error_network_action, errorId = id) }
        val key = keys.getOrPut("$id:$action", newKey)
        local.update { it.copy(busyId = id, error = null, errorId = null) }
        viewModelScope.launch {
            try {
                call(key)
                keys.remove("$id:$action")
                local.update { it.copy(busyId = null, message = done) }
            } catch (e: IOException) {
                local.update { it.copy(busyId = null, error = R.string.error_network_action, errorId = id) }
            } catch (e: ApiException) {
                keys.remove("$id:$action")
                val msg = if (e.code == "SLOTS_FULL") R.string.applicant_slots_full else R.string.error_generic
                local.update { it.copy(busyId = null, error = msg, errorId = id) }
                if (e.code == "SLOTS_FULL") runCatching { repo.refreshMyJobs() }
            }
        }
    }
}

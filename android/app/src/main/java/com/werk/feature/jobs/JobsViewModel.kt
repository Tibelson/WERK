package com.werk.feature.jobs

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.R
import com.werk.core.data.WerkRepository
import com.werk.core.network.ApiException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.IOException

data class JobRow(
    val id: String,
    val title: String,
    val payPesewas: Long,
    val payUnit: String,
    val area: String,
    val startsAt: String,
    val verified: Boolean,
    val applied: Boolean,
)

data class JobsUiState(
    val jobs: List<JobRow> = emptyList(),
    val isOffline: Boolean = false,
    val lastUpdated: Long? = null,
    val isLoading: Boolean = false,
    @StringRes val error: Int? = null,
)

class JobsViewModel(
    private val repo: WerkRepository,
    online: Flow<Boolean>,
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
        val applied = apps.map { it.application.jobId }.toSet()
        JobsUiState(
            jobs = jobs.map {
                JobRow(it.id, it.title, it.payAmountPesewas, it.payUnit, it.area, it.startsAt, it.posterVerified, it.id in applied)
            },
            isOffline = !isOnline,
            lastUpdated = last,
            isLoading = isRefreshing,
            error = err,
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

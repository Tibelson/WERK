package com.werk.feature.post

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.R
import com.werk.core.data.PosterRepository
import com.werk.core.database.PosterJobRow
import com.werk.core.network.ApiException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.IOException

data class MyJobsUiState(
    val jobs: List<PosterJobRow> = emptyList(),
    val isOffline: Boolean = false,
    val lastUpdated: Long? = null,
    val isLoading: Boolean = true,
    @StringRes val error: Int? = null,
)

class MyJobsViewModel(
    private val repo: PosterRepository,
    online: Flow<Boolean>,
    lastUpdated: Flow<Long?>,
) : ViewModel() {
    private val loading = MutableStateFlow(true)
    private val error = MutableStateFlow<Int?>(null)

    val state: StateFlow<MyJobsUiState> = combine(repo.myJobs(), online, lastUpdated, loading, error) { jobs, on, last, l, e ->
        MyJobsUiState(jobs, !on, last, l && jobs.isEmpty(), e)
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

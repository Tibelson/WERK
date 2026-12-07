package com.werk.feature.agent

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.R
import com.werk.core.auth.normalizeGhanaPhone
import com.werk.core.data.AgentRepository
import com.werk.core.data.WorkerRegistration
import com.werk.core.database.RegisteredWorkerEntity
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

data class AgentUiState(
    val workers: List<RegisteredWorkerEntity> = emptyList(),
    /** "12 registrations waiting to sync". */
    val waiting: Int = 0,
    val isOffline: Boolean = false,
    val lastUpdated: Long? = null,
    val isLoading: Boolean = true,
    @StringRes val error: Int? = null,
)

class AgentViewModel(
    private val repo: AgentRepository,
    online: Flow<Boolean>,
    lastUpdated: Flow<Long?>,
) : ViewModel() {
    private val loading = MutableStateFlow(true)
    private val error = MutableStateFlow<Int?>(null)

    val state: StateFlow<AgentUiState> = combine(repo.workers(), repo.pendingCount(), online, lastUpdated, combine(loading, error, ::Pair)) { w, n, on, last, (l, e) ->
        AgentUiState(w, n, !on, last, l && w.isEmpty(), e)
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), AgentUiState())

    init { refresh() }

    fun refresh() {
        loading.value = true
        repo.syncNow()
        viewModelScope.launch {
            error.value = try {
                repo.refresh(); null
            } catch (e: IOException) {
                R.string.error_network
            } catch (e: ApiException) {
                if (e.code == "NOT_ALLOWED") R.string.agent_not_agent else R.string.error_generic
            }
            loading.value = false
        }
    }

    fun dismiss(id: String) = viewModelScope.launch { repo.dismiss(id) }
}

enum class RegField(@StringRes val message: Int) {
    NAME(R.string.agent_err_name),
    PHONE(R.string.signin_phone_invalid),
    AREA(R.string.post_err_area),
    CATEGORIES(R.string.agent_err_categories),
    CONSENT(R.string.agent_err_consent),
}

data class RegisterUiState(
    val name: String = "",
    val phone: String = "",
    val area: String = "",
    val categories: List<String> = emptyList(),
    val consent: Boolean = false,
    val errors: Set<RegField> = emptySet(),
    val isOffline: Boolean = false,
    val isSaving: Boolean = false,
    /** Set once queued; the screen goes back and says so. */
    val savedOffline: Boolean? = null,
)

/** Pure checks, the same ones the server applies (REGISTER_WORKER in openapi.yaml). */
fun registrationErrors(s: RegisterUiState): Set<RegField> = buildSet {
    if (s.name.trim().length < 2) add(RegField.NAME)
    if (normalizeGhanaPhone(s.phone) == null) add(RegField.PHONE)
    if (s.area.isBlank()) add(RegField.AREA)
    if (s.categories.size !in 1..5) add(RegField.CATEGORIES)
    if (!s.consent) add(RegField.CONSENT)
}

/** Works 100% offline: saving writes Room + the outbox and returns at once. */
class RegisterWorkerViewModel(
    private val repo: AgentRepository,
    online: Flow<Boolean>,
) : ViewModel() {
    private val local = MutableStateFlow(RegisterUiState())
    val state: StateFlow<RegisterUiState> = combine(local, online) { s, on -> s.copy(isOffline = !on) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), RegisterUiState())

    private fun edit(f: (RegisterUiState) -> RegisterUiState) = local.update {
        val n = f(it); n.copy(errors = it.errors intersect registrationErrors(n))
    }

    fun onName(v: String) = edit { it.copy(name = v.take(80)) }
    fun onPhone(v: String) = edit { it.copy(phone = v.take(16)) }
    fun onArea(v: String) = edit { it.copy(area = v.take(80)) }
    fun onConsent(v: Boolean) = edit { it.copy(consent = v) }
    fun toggleCategory(c: String) = edit {
        it.copy(categories = if (c in it.categories) it.categories - c else (it.categories + c).take(5))
    }

    fun save() {
        val s = local.value
        if (s.isSaving) return
        val errs = registrationErrors(s)
        if (errs.isNotEmpty()) return local.update { it.copy(errors = errs) }
        local.update { it.copy(isSaving = true) }
        viewModelScope.launch {
            repo.register(WorkerRegistration(s.name, normalizeGhanaPhone(s.phone)!!, s.area, s.categories, s.consent))
            local.update { it.copy(isSaving = false, savedOffline = state.value.isOffline) }
        }
    }
}

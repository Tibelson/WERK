package com.werk.feature.profile

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.R
import com.werk.core.data.ProfileEdit
import com.werk.core.data.ProfileRepository
import com.werk.core.database.MeEntity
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

data class ProfileUiState(
    val me: MeEntity? = null,
    /** From the session, so the screen has something before GET /v1/me lands. */
    val phone: String = "",
    val role: String = "worker",
    val pendingOps: Int = 0,
    val isOffline: Boolean = false,
    val lastUpdated: Long? = null,
    val server: String = "",
    /** Non-null while editing. */
    val edit: ProfileEdit? = null,
    val isSaving: Boolean = false,
    val isLoading: Boolean = false,
    @StringRes val error: Int? = null,
    @StringRes val message: Int? = null,
) {
    val tier: String get() = me?.verificationTier ?: "phone"
}

/** Inputs the ViewModel does not own (session, outbox count, network), so it stays JVM-testable. */
data class ProfileContext(
    val phone: String,
    val role: String,
    val pendingOps: Int,
    val online: Boolean,
    val lastUpdated: Long?,
)

private data class Local(
    val edit: ProfileEdit? = null,
    val isSaving: Boolean = false,
    val isLoading: Boolean = true,
    val error: Int? = null,
    val message: Int? = null,
)

class ProfileViewModel(
    private val repo: ProfileRepository,
    context: Flow<ProfileContext>,
    private val server: String,
) : ViewModel() {
    private val local = MutableStateFlow(Local())
    private var online = true

    val state: StateFlow<ProfileUiState> = combine(repo.me(), context, local) { me, c, l ->
        online = c.online
        ProfileUiState(
            me = me, phone = me?.phone ?: c.phone, role = me?.role ?: c.role, pendingOps = c.pendingOps,
            isOffline = !c.online, lastUpdated = c.lastUpdated, server = server,
            edit = l.edit, isSaving = l.isSaving, isLoading = l.isLoading && me == null,
            error = l.error, message = l.message,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ProfileUiState(server = server))

    init { refresh() }

    fun refresh() {
        viewModelScope.launch {
            val error = try { repo.refreshMe(); null } catch (e: IOException) { null } catch (e: ApiException) { R.string.error_generic }
            local.update { it.copy(isLoading = false, error = error) }
        }
    }

    fun startEdit() {
        val me = state.value.me
        local.update {
            it.copy(edit = ProfileEdit(me?.name.orEmpty(), me?.area.orEmpty(), me?.categoryList.orEmpty(), me?.bio), error = null)
        }
    }

    fun cancelEdit() = local.update { it.copy(edit = null, error = null) }

    fun onEdit(edit: ProfileEdit) = local.update { it.copy(edit = edit.copy(categories = edit.categories.take(5)), error = null) }

    fun toggleCategory(value: String) {
        val e = local.value.edit ?: return
        val next = if (value in e.categories) e.categories - value else (e.categories + value).take(5)
        onEdit(e.copy(categories = next))
    }

    fun save() {
        val e = local.value.edit ?: return
        if (local.value.isSaving) return
        if (e.name.isBlank()) return local.update { it.copy(error = R.string.profile_name_required) }
        if (!online) return local.update { it.copy(error = R.string.profile_edit_offline) }
        local.update { it.copy(isSaving = true, error = null) }
        viewModelScope.launch {
            try {
                repo.updateProfile(state.value.me, e)
                local.update { it.copy(isSaving = false, edit = null, message = R.string.profile_saved) }
            } catch (x: IOException) {
                local.update { it.copy(isSaving = false, error = R.string.profile_edit_offline) }
            } catch (x: ApiException) {
                local.update { it.copy(isSaving = false, error = R.string.error_generic) }
            }
        }
    }

    fun messageShown() = local.update { it.copy(message = null) }
}

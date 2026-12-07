package com.werk.feature.verify

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.R
import com.werk.core.data.ProfileRepository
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

data class VerifyUiState(
    val idType: String = "ghana_card",
    /** Held in memory only: never saved, logged or shown back in full (privacy-review, Act 843). */
    val idNumber: String = "",
    val photoBytes: Int? = null,
    val consent: Boolean = false,
    val isOffline: Boolean = false,
    val isWorking: Boolean = false,
    val done: Boolean = false,
    @StringRes val error: Int? = null,
) {
    val canSubmit: Boolean get() = idNumber.trim().length >= 5 && photoBytes != null && consent && !isWorking && !isOffline
}

/**
 * ID verification: type + number + photo + explicit consent → POST /v1/verifications.
 * Online only (multipart, not a sync op). [loadPhoto] turns a picked/captured
 * photo reference into a JPEG under 150 KB.
 */
class VerifyViewModel(
    private val repo: ProfileRepository,
    online: Flow<Boolean>,
    private val loadPhoto: suspend (String) -> ByteArray,
) : ViewModel() {
    private val local = MutableStateFlow(VerifyUiState())
    private var photo: ByteArray? = null

    val state: StateFlow<VerifyUiState> = combine(local, online) { s, on -> s.copy(isOffline = !on) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), VerifyUiState())

    fun onType(t: String) = local.update { it.copy(idType = t, error = null) }
    fun onNumber(n: String) = local.update { it.copy(idNumber = n.filter { c -> c.isLetterOrDigit() || c == '-' }.take(30), error = null) }
    fun onConsent(c: Boolean) = local.update { it.copy(consent = c, error = null) }

    fun onPhoto(ref: String) {
        local.update { it.copy(isWorking = true, error = null) }
        viewModelScope.launch {
            try {
                val bytes = loadPhoto(ref)
                photo = bytes
                local.update { it.copy(isWorking = false, photoBytes = bytes.size) }
            } catch (e: Exception) {
                local.update { it.copy(isWorking = false, error = R.string.verify_photo_failed) }
            }
        }
    }

    fun submit() {
        val s = state.value
        val bytes = photo
        if (!s.consent) return local.update { it.copy(error = R.string.verify_consent_required) }
        if (bytes == null || !s.canSubmit) return
        local.update { it.copy(isWorking = true, error = null) }
        viewModelScope.launch {
            try {
                repo.submitVerification(s.idType, s.idNumber.trim(), bytes)
                photo = null
                // Drop the number as soon as it has been sent.
                local.update { VerifyUiState(done = true) }
            } catch (e: IOException) {
                local.update { it.copy(isWorking = false, error = R.string.error_network_action) }
            } catch (e: ApiException) {
                val msg = when (e.code) {
                    "IMAGE_TOO_LARGE" -> R.string.verify_too_large
                    "CONSENT_REQUIRED" -> R.string.verify_consent_required
                    "VALIDATION_FAILED" -> R.string.verify_invalid
                    else -> R.string.error_generic
                }
                local.update { it.copy(isWorking = false, error = msg) }
            }
        }
    }

    override fun onCleared() { photo = null }
}

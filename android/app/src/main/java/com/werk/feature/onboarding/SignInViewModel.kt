package com.werk.feature.onboarding

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.R
import com.werk.core.auth.normalizeGhanaPhone
import com.werk.core.data.WerkRepository
import com.werk.core.network.ApiException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.IOException

data class SignInUiState(
    val phoneInput: String = "",
    val code: String = "",
    /** E.164, set once the code was requested. */
    val phone: String? = null,
    /** Shown only in debug builds, behind the dev banner. */
    val devCode: String? = null,
    /** worker | poster | agent. Set on first sign-up only; the server ignores it afterwards. */
    val role: String = "worker",
    /** Agent sign-up only (docs/android.md §6). Checked online once; the role is then kept in the session. */
    val inviteCode: String = "",
    val isLoading: Boolean = false,
    @StringRes val error: Int? = null,
) {
    val step: Step get() = if (phone == null) Step.PHONE else Step.CODE
    enum class Step { PHONE, CODE }
}

class SignInViewModel(
    private val repo: WerkRepository,
    private val showDevCode: Boolean,
) : ViewModel() {
    private val _state = MutableStateFlow(SignInUiState())
    val state: StateFlow<SignInUiState> = _state.asStateFlow()

    fun onPhoneChange(v: String) = _state.update { it.copy(phoneInput = v.take(16), error = null) }
    fun onCodeChange(v: String) = _state.update { it.copy(code = v.filter(Char::isDigit).take(6), error = null) }
    fun changeNumber() = _state.update { SignInUiState(phoneInput = it.phoneInput, role = it.role, inviteCode = it.inviteCode) }
    fun onRoleChange(role: String) = _state.update { it.copy(role = role, error = null) }
    fun onInviteCodeChange(v: String) = _state.update { it.copy(inviteCode = v.take(64), error = null) }

    fun requestCode() {
        val phone = normalizeGhanaPhone(_state.value.phoneInput)
            ?: return _state.update { it.copy(error = R.string.signin_phone_invalid) }
        run {
            val res = repo.requestOtp(phone)
            _state.update {
                it.copy(phone = phone, devCode = if (showDevCode) res.devCode else null, code = "")
            }
        }
    }

    fun verify() {
        val s = _state.value
        val phone = s.phone ?: return
        if (s.code.length != 6) return _state.update { it.copy(error = R.string.signin_code_invalid) }
        run {
            repo.signIn(phone, s.code, s.role, s.inviteCode.takeIf { s.role == "agent" })
            // The screen comes back after sign-out; start it fresh, not on the last person's code step.
            _state.value = SignInUiState()
        }
    }

    private fun run(block: suspend () -> Unit) {
        _state.update { it.copy(isLoading = true, error = null) }
        viewModelScope.launch {
            val error = try {
                block(); null
            } catch (e: IOException) {
                R.string.error_network
            } catch (e: ApiException) {
                when (e.code) {
                    "OTP_INVALID" -> R.string.signin_code_invalid
                    "OTP_EXPIRED" -> R.string.signin_code_expired
                    "RATE_LIMITED" -> R.string.signin_rate_limited
                    "VALIDATION_FAILED" -> R.string.signin_phone_invalid
                    // Wrong or missing agent invite code. The OTP is not used up, so the
                    // person fixes the code and taps Sign in again with the same OTP.
                    "NOT_ALLOWED" -> R.string.signin_invite_wrong
                    else -> R.string.error_generic
                }
            }
            _state.update { it.copy(isLoading = false, error = error) }
        }
    }
}

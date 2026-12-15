package com.werk.feature.onboarding

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.RadioButton
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.Role
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import androidx.compose.ui.text.style.TextAlign
import com.werk.core.ui.theme.BrandLockup
import com.werk.core.ui.theme.WerkWordmark
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.Surface
import com.werk.core.auth.maskPhone
import com.werk.core.ui.theme.WerkTheme

@Composable
fun SignInScreen(
    state: SignInUiState,
    onPhoneChange: (String) -> Unit,
    onCodeChange: (String) -> Unit,
    onRequestCode: () -> Unit,
    onVerify: () -> Unit,
    onChangeNumber: () -> Unit,
    onRoleChange: (String) -> Unit = {},
    onInviteCodeChange: (String) -> Unit = {},
) {
    Column(Modifier.fillMaxSize()) {
        state.devCode?.let { code ->
            val cd = stringResource(R.string.dev_banner_cd, code.toList().joinToString(" "))
            Text(
                stringResource(R.string.dev_banner, code),
                color = WerkColors.pending,
                style = MaterialTheme.typography.labelLarge,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Surface)
                    .padding(12.dp)
                    .clearAndSetSemantics { contentDescription = cd },
            )
        }
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (state.step == SignInUiState.Step.PHONE) {
                BrandLockup(Modifier.padding(top = 24.dp, bottom = 8.dp))
            } else {
                WerkWordmark(Modifier.semantics { heading() })
            }
            Text(
                stringResource(R.string.signin_title),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = if (state.step == SignInUiState.Step.PHONE) TextAlign.Center else TextAlign.Start,
                modifier = Modifier.fillMaxWidth(),
            )

            when (state.step) {
                SignInUiState.Step.PHONE -> {
                    Column(Modifier.selectableGroup()) {
                        Text(stringResource(R.string.signin_role_label), style = MaterialTheme.typography.titleSmall)
                        listOf(
                            "worker" to R.string.signin_role_worker,
                            "poster" to R.string.signin_role_poster,
                            "agent" to R.string.signin_role_agent,
                        ).forEach { (value, label) ->
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 48.dp)
                                    .selectable(state.role == value, role = Role.RadioButton, onClick = { onRoleChange(value) }),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                RadioButton(selected = state.role == value, onClick = null)
                                Text(stringResource(label), Modifier.padding(start = 8.dp))
                            }
                        }
                        if (state.role == "agent") InviteCodeField(state, onInviteCodeChange)
                        Text(
                            stringResource(R.string.signin_role_note),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    OutlinedTextField(
                        value = state.phoneInput,
                        onValueChange = onPhoneChange,
                        label = { Text(stringResource(R.string.signin_phone_label)) },
                        placeholder = { Text(stringResource(R.string.signin_phone_hint)) },
                        singleLine = true,
                        isError = state.error != null,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = { onRequestCode() }),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    WerkPrimaryButton(stringResource(R.string.signin_send_code), onClick = onRequestCode, enabled = !state.isLoading)
                }
                SignInUiState.Step.CODE -> {
                    Text(stringResource(R.string.signin_code_sent, maskPhone(state.phone.orEmpty())))
                    // Still editable here: a wrong code comes back after the OTP step and the OTP stays valid.
                    if (state.role == "agent") InviteCodeField(state, onInviteCodeChange)
                    OutlinedTextField(
                        value = state.code,
                        onValueChange = onCodeChange,
                        label = { Text(stringResource(R.string.signin_code_label)) },
                        singleLine = true,
                        isError = state.error != null,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = { onVerify() }),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    WerkPrimaryButton(stringResource(R.string.signin_verify), onClick = onVerify, enabled = !state.isLoading && state.code.length == 6)
                    TextButton(onClick = onChangeNumber, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.signin_change_number))
                    }
                }
            }
            state.error?.let {
                Text(
                    stringResource(it),
                    color = WerkColors.danger,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
        }
    }
}

@Composable
private fun InviteCodeField(state: SignInUiState, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = state.inviteCode,
        onValueChange = onChange,
        label = { Text(stringResource(R.string.signin_invite_label)) },
        supportingText = { Text(stringResource(R.string.signin_invite_hint)) },
        singleLine = true,
        isError = state.error == R.string.signin_invite_wrong,
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, autoCorrectEnabled = false),
        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
    )
}

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun SignInAgentPreview() = WerkTheme {
    SignInScreen(SignInUiState(phone = "+233241234567", role = "agent", inviteCode = "WERK-AGNT", code = "123456", error = R.string.signin_invite_wrong), {}, {}, {}, {}, {})
}

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun SignInPhonePreview() = WerkTheme {
    SignInScreen(SignInUiState(phoneInput = "0241234567"), {}, {}, {}, {}, {})
}

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun SignInCodePreview() = WerkTheme {
    SignInScreen(SignInUiState(phone = "+233241234567", devCode = "123456", code = "12"), {}, {}, {}, {}, {})
}

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun SignInErrorPreview() = WerkTheme {
    SignInScreen(SignInUiState(phoneInput = "12", error = R.string.signin_phone_invalid), {}, {}, {}, {}, {})
}

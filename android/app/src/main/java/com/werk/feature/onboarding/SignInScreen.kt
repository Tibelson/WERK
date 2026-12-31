package com.werk.feature.onboarding

import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.werk.R
import com.werk.core.auth.maskPhone
import com.werk.core.ui.IconDisc
import com.werk.core.ui.StatusLine
import com.werk.core.ui.theme.BrandLockup
import com.werk.core.ui.theme.CardGrey
import com.werk.core.ui.theme.FieldOutline
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Line
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.ui.theme.WerkTheme
import com.werk.core.ui.theme.WerkWordmark
import com.werk.core.ui.theme.isLargeText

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
    // An invite code error belongs to the invite field, if that field is on the page.
    val inviteError = state.role == "agent" && state.error == R.string.signin_invite_wrong
    val fieldError = if (inviteError) null else state.error
    Column(Modifier.fillMaxSize()) {
        state.devCode?.let { DevCodeBanner(it) }
        Column(
            Modifier
                .fillMaxSize()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            when (state.step) {
                SignInUiState.Step.PHONE -> {
                    BrandLockup()
                    Text(
                        stringResource(R.string.signin_title),
                        style = MaterialTheme.typography.bodyLarge,
                        color = Muted,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    RolePicker(state.role, onRoleChange)
                    if (state.role == "agent") InviteCodeField(state.inviteCode, inviteError, onInviteCodeChange)
                    OutlinedTextField(
                        value = state.phoneInput,
                        onValueChange = onPhoneChange,
                        label = { Text(stringResource(R.string.signin_phone_label)) },
                        placeholder = { Text(stringResource(R.string.signin_phone_hint)) },
                        supportingText = { Text(stringResource(R.string.signin_phone_note)) },
                        singleLine = true,
                        isError = fieldError != null,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = { onRequestCode() }),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (fieldError != null) ErrorLine(fieldError)
                    SubmitButton(R.string.signin_send_code, state.isLoading, enabled = true, onClick = onRequestCode)
                }
                SignInUiState.Step.CODE -> {
                    WerkWordmark()
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            stringResource(R.string.signin_code_title),
                            style = MaterialTheme.typography.titleLarge,
                            color = Ink,
                            modifier = Modifier.semantics { heading() },
                        )
                        Text(
                            stringResource(R.string.signin_code_sent, maskPhone(state.phone.orEmpty())),
                            style = MaterialTheme.typography.bodyMedium,
                            color = Muted,
                        )
                    }
                    // Still editable here: a wrong code comes back after the OTP step and the OTP stays valid.
                    if (state.role == "agent") InviteCodeField(state.inviteCode, inviteError, onInviteCodeChange)
                    OutlinedTextField(
                        value = state.code,
                        onValueChange = onCodeChange,
                        label = { Text(stringResource(R.string.signin_code_label)) },
                        textStyle = MaterialTheme.typography.headlineSmall.copy(letterSpacing = 8.sp),
                        singleLine = true,
                        isError = fieldError != null,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = { onVerify() }),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (fieldError != null) ErrorLine(fieldError)
                    SubmitButton(R.string.signin_verify, state.isLoading, enabled = state.code.length == 6, onClick = onVerify)
                    TextButton(onClick = onChangeNumber, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.signin_change_number))
                    }
                }
            }
        }
    }
}

/** Debug builds only: no SMS is sent there. */
@Composable
private fun DevCodeBanner(code: String) {
    val cd = stringResource(R.string.dev_banner_cd, code.toList().joinToString(" "))
    Text(
        stringResource(R.string.dev_banner, code),
        color = WerkColors.pending,
        style = MaterialTheme.typography.labelLarge,
        modifier = Modifier
            .fillMaxWidth()
            .background(WerkColors.pendingSoft)
            .padding(horizontal = 16.dp, vertical = 12.dp)
            .clearAndSetSemantics { contentDescription = cd },
    )
}

/** Two cards for almost everyone, and one quiet row for WERK's own agents. */
@Composable
private fun RolePicker(role: String, onChange: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
            stringResource(R.string.signin_role_label),
            style = MaterialTheme.typography.titleMedium,
            color = Ink,
            modifier = Modifier.semantics { heading() },
        )
        Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (isLargeText()) {
                WorkerCard(role, onChange, Modifier.fillMaxWidth())
                PosterCard(role, onChange, Modifier.fillMaxWidth())
            } else {
                // Both cards are as tall as the taller one.
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    WorkerCard(role, onChange, Modifier.weight(1f).fillMaxHeight())
                    PosterCard(role, onChange, Modifier.weight(1f).fillMaxHeight())
                }
            }
            AgentRow(selected = role == "agent", onClick = { onChange("agent") })
        }
        Text(
            stringResource(R.string.signin_role_note),
            style = MaterialTheme.typography.bodySmall,
            color = Muted,
        )
    }
}

@Composable
private fun WorkerCard(role: String, onChange: (String) -> Unit, modifier: Modifier) = RoleCard(
    icon = Icons.Filled.Search,
    title = R.string.signin_role_worker,
    detail = R.string.signin_role_worker_detail,
    selected = role == "worker",
    onClick = { onChange("worker") },
    modifier = modifier,
)

@Composable
private fun PosterCard(role: String, onChange: (String) -> Unit, modifier: Modifier) = RoleCard(
    icon = Icons.Filled.Person,
    title = R.string.signin_role_poster_short,
    detail = R.string.signin_role_poster_detail,
    selected = role == "poster",
    onClick = { onChange("poster") },
    modifier = modifier,
)

@Composable
private fun RoleCard(
    icon: ImageVector,
    @StringRes title: Int,
    @StringRes detail: Int,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier,
) {
    val shape = MaterialTheme.shapes.medium
    Column(
        modifier
            .clip(shape)
            .background(CardGrey)
            .border(if (selected) 2.dp else 1.dp, if (selected) Ink else Line, shape)
            .selectable(selected, role = Role.RadioButton, onClick = onClick)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(Modifier.fillMaxWidth().padding(bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            IconDisc(icon, size = 40.dp)
            Spacer(Modifier.weight(1f))
            RoleRadio(selected)
        }
        Text(stringResource(title), style = MaterialTheme.typography.titleMedium, color = Ink)
        Text(stringResource(detail), style = MaterialTheme.typography.bodySmall, color = Muted)
    }
}

@Composable
private fun AgentRow(selected: Boolean, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.extraSmall)
            .selectable(selected, role = Role.RadioButton, onClick = onClick)
            .heightIn(min = 48.dp)
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            stringResource(R.string.signin_role_agent),
            style = MaterialTheme.typography.bodyMedium,
            color = Ink,
            modifier = Modifier.weight(1f).padding(end = 12.dp),
        )
        RoleRadio(selected)
    }
}

/** Shows the choice; the card or row around it takes the tap. */
@Composable
private fun RoleRadio(selected: Boolean) =
    RadioButton(selected = selected, onClick = null, colors = RadioButtonDefaults.colors(unselectedColor = FieldOutline))

@Composable
private fun InviteCodeField(code: String, isError: Boolean, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = code,
        onValueChange = onChange,
        label = { Text(stringResource(R.string.signin_invite_label)) },
        supportingText = { Text(stringResource(R.string.signin_invite_hint)) },
        singleLine = true,
        isError = isError,
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, autoCorrectEnabled = false),
        modifier = Modifier.fillMaxWidth(),
    )
    if (isError) ErrorLine(R.string.signin_invite_wrong)
}

@Composable
private fun ErrorLine(@StringRes text: Int) = StatusLine(
    Icons.Filled.Warning,
    stringResource(text),
    WerkColors.danger,
    Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
)

/** The step's one main action. It can't be pressed twice while it works. */
@Composable
private fun SubmitButton(@StringRes text: Int, isLoading: Boolean, enabled: Boolean, onClick: () -> Unit) {
    WerkPrimaryButton(
        stringResource(text),
        onClick = onClick,
        enabled = enabled && !isLoading,
        leading = if (isLoading) {
            { CircularProgressIndicator(Modifier.padding(end = 8.dp).size(20.dp), color = LocalContentColor.current, strokeWidth = 2.dp) }
        } else null,
    )
}

@Preview(showBackground = true, widthDp = 360, heightDp = 1000)
@Composable
private fun SignInPhonePreview() = WerkTheme {
    SignInScreen(SignInUiState(phoneInput = "0241234567"), {}, {}, {}, {}, {})
}

@Preview(showBackground = true, widthDp = 360, heightDp = 1800, fontScale = 2f)
@Composable
private fun SignInPhoneLargeTextPreview() = WerkTheme {
    SignInScreen(SignInUiState(phoneInput = "12", role = "agent", error = R.string.signin_phone_invalid), {}, {}, {}, {}, {})
}

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun SignInCodePreview() = WerkTheme {
    SignInScreen(SignInUiState(phone = "+233241234567", devCode = "123456", code = "12"), {}, {}, {}, {}, {})
}

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun SignInAgentPreview() = WerkTheme {
    SignInScreen(SignInUiState(phone = "+233241234567", role = "agent", inviteCode = "WERK-AGNT", code = "123456", error = R.string.signin_invite_wrong), {}, {}, {}, {}, {})
}

@Preview(showBackground = true, widthDp = 360, fontScale = 2f)
@Composable
private fun SignInCodeLoadingLargeTextPreview() = WerkTheme {
    SignInScreen(SignInUiState(phone = "+233241234567", code = "123456", isLoading = true), {}, {}, {}, {}, {})
}

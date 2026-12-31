package com.werk.feature.agent

import androidx.activity.compose.BackHandler
import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.database.RegisteredWorkerEntity
import com.werk.core.database.WorkerStatus
import com.werk.core.ui.Avatar
import com.werk.core.ui.EmptyCard
import com.werk.core.ui.Loading
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.SectionHeading
import com.werk.core.ui.StatusChip
import com.werk.core.ui.StatusIcon
import com.werk.core.ui.StatusLine
import com.werk.core.ui.StatusTone
import com.werk.core.ui.WerkBottomBar
import com.werk.core.ui.WerkCard
import com.werk.core.ui.categoryLabel
import com.werk.core.ui.navBarSpace
import com.werk.core.ui.statusIcon
import com.werk.core.ui.theme.FieldOutline
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.WerkOutlinedButton
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.ui.theme.WerkTheme
import com.werk.feature.profile.CategoryChips

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AgentScreen(state: AgentUiState, onRefresh: () -> Unit, onRegister: () -> Unit, onDismiss: (String) -> Unit) {
    // After a failed refresh we don't know that there are no workers, so we don't say it.
    val isEmpty = !state.isLoading && state.workers.isEmpty() && state.error == null
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            TopAppBar(
                title = { Text(stringResource(R.string.agent_title)) },
                actions = {
                    IconButton(onClick = onRefresh) { Icon(Icons.Filled.Refresh, contentDescription = stringResource(R.string.refresh)) }
                },
            )
            if (state.isOffline) OfflineBanner(state.lastUpdated)
            if (state.isLoading) {
                Loading()
            } else {
                LazyColumn(
                    Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, top = 16.dp, end = 16.dp, bottom = navBarSpace() + 80.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    if (state.waiting > 0) {
                        item(key = "waiting") {
                            StatusChip(
                                pluralStringResource(R.plurals.agent_waiting, state.waiting, state.waiting),
                                Icons.Filled.Refresh,
                                StatusTone.Pending,
                            )
                        }
                    }
                    if (state.error != null) {
                        item(key = "error") {
                            if (state.workers.isEmpty()) LoadFailedCard(state.error, onRefresh) else ErrorLine(state.error)
                        }
                    }
                    if (isEmpty) {
                        item(key = "empty") {
                            EmptyCard(
                                Icons.Filled.Person,
                                stringResource(R.string.agent_empty_title),
                                stringResource(R.string.agent_empty_message),
                                actionLabel = stringResource(R.string.agent_register),
                                onAction = onRegister,
                            )
                        }
                    }
                    items(state.workers, key = { it.id }) { w -> WorkerCard(w, onDismiss) }
                }
            }
        }
        // The empty card has the same button.
        if (!isEmpty) {
            ExtendedFloatingActionButton(
                onClick = onRegister,
                icon = { Icon(Icons.Filled.Add, contentDescription = null) },
                text = { Text(stringResource(R.string.agent_register)) },
                shape = CircleShape,
                modifier = Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = navBarSpace()),
            )
        }
    }
}

@Composable
private fun ErrorLine(@StringRes text: Int) = StatusLine(
    Icons.Filled.Warning,
    stringResource(text),
    WerkColors.danger,
    Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
)

@Composable
private fun LoadFailedCard(@StringRes reason: Int, onRetry: () -> Unit) {
    WerkCard {
        ErrorLine(R.string.agent_load_failed)
        Text(stringResource(reason), style = MaterialTheme.typography.bodyMedium, color = Muted)
        WerkOutlinedButton(onClick = onRetry, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.retry)) }
    }
}

@Composable
private fun WorkerCard(w: RegisteredWorkerEntity, onDismiss: (String) -> Unit) {
    val kinds = w.categories.split(',').filter { it.isNotBlank() }.map { categoryLabel(it) }
    WerkCard(Modifier.semantics(mergeDescendants = true) {}) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Avatar(w.name)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(w.name, style = MaterialTheme.typography.titleMedium, color = Ink)
                Text("${w.phoneMasked} · ${w.area}", style = MaterialTheme.typography.bodyMedium, color = Muted)
            }
        }
        if (kinds.isNotEmpty()) Text(kinds.joinToString(", "), style = MaterialTheme.typography.bodyMedium, color = Ink)
        when (w.status) {
            WorkerStatus.PENDING_SYNC ->
                StatusChip(stringResource(R.string.status_pending_sync), Icons.Filled.Refresh, StatusTone.Pending)
            WorkerStatus.PENDING_CONFIRMATION ->
                StatusChip(stringResource(R.string.agent_pending_confirmation), statusIcon(StatusIcon.Waiting), StatusTone.Info)
            WorkerStatus.ACTIVE ->
                StatusChip(stringResource(R.string.agent_active), Icons.Filled.CheckCircle, StatusTone.Ok)
            else -> {
                StatusChip(stringResource(R.string.agent_failed, registerReason(w.reason)), Icons.Filled.Warning, StatusTone.Danger)
                TextButton(onClick = { onDismiss(w.id) }, modifier = Modifier.align(Alignment.End).heightIn(min = 48.dp)) {
                    Text(stringResource(R.string.dismiss))
                }
            }
        }
    }
}

@Composable
fun registerReason(code: String?): String = stringResource(
    when (code) {
        "PHONE_TAKEN" -> R.string.agent_phone_taken
        "CONSENT_REQUIRED" -> R.string.agent_err_consent
        "NOT_ALLOWED" -> R.string.agent_not_agent
        "VALIDATION_FAILED" -> R.string.agent_invalid
        else -> R.string.error_generic
    },
)

data class RegisterActions(
    val onBack: () -> Unit = {},
    val onName: (String) -> Unit = {},
    val onPhone: (String) -> Unit = {},
    val onArea: (String) -> Unit = {},
    val onToggleCategory: (String) -> Unit = {},
    val onConsent: (Boolean) -> Unit = {},
    val onSave: () -> Unit = {},
    val onSaved: (offline: Boolean) -> Unit = {},
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RegisterWorkerScreen(state: RegisterUiState, actions: RegisterActions) {
    BackHandler(onBack = actions.onBack)
    LaunchedEffect(state.savedOffline) { state.savedOffline?.let(actions.onSaved) }
    // The bar with the button stays above the keyboard.
    Column(Modifier.fillMaxSize().imePadding()) {
        TopAppBar(
            title = { Text(stringResource(R.string.agent_register)) },
            navigationIcon = {
                IconButton(onClick = actions.onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back))
                }
            },
        )
        if (state.isOffline) OfflineBanner(null)
        Column(
            Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(stringResource(R.string.agent_register_intro), style = MaterialTheme.typography.bodyLarge, color = Ink)
            WithError(RegField.NAME, state) {
                Field(state.name, R.string.profile_name, actions.onName, RegField.NAME in state.errors, KeyboardOptions(capitalization = KeyboardCapitalization.Words))
            }
            WithError(RegField.PHONE, state) {
                Field(state.phone, R.string.signin_phone_label, actions.onPhone, RegField.PHONE in state.errors, KeyboardOptions(keyboardType = KeyboardType.Phone), R.string.signin_phone_hint)
            }
            WithError(RegField.AREA, state) {
                Field(state.area, R.string.profile_area, actions.onArea, RegField.AREA in state.errors, KeyboardOptions(capitalization = KeyboardCapitalization.Words), R.string.profile_area_hint)
            }
            WithError(RegField.CATEGORIES, state) {
                SectionHeading(stringResource(R.string.profile_categories))
                Text(stringResource(R.string.profile_categories_hint), style = MaterialTheme.typography.bodySmall, color = Muted)
                CategoryChips(state.categories, actions.onToggleCategory)
            }
            WithError(RegField.CONSENT, state) {
                WerkCard {
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 48.dp)
                            .toggleable(state.consent, role = Role.Checkbox, onValueChange = actions.onConsent),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Checkbox(checked = state.consent, onCheckedChange = null, colors = CheckboxDefaults.colors(uncheckedColor = FieldOutline))
                        Text(
                            stringResource(R.string.agent_consent),
                            style = MaterialTheme.typography.bodyMedium,
                            color = Ink,
                            modifier = Modifier.padding(start = 12.dp),
                        )
                    }
                }
            }
            Text(stringResource(R.string.agent_offline_note), style = MaterialTheme.typography.bodySmall, color = Muted)
        }
        WerkBottomBar {
            // The field itself may be scrolled out of sight.
            if (state.errors.isNotEmpty()) ErrorLine(R.string.post_invalid)
            WerkPrimaryButton(stringResource(R.string.agent_save), onClick = actions.onSave, enabled = !state.isSaving)
        }
    }
}

@Composable
private fun Field(value: String, @StringRes label: Int, onChange: (String) -> Unit, error: Boolean, keyboard: KeyboardOptions, @StringRes placeholder: Int? = null) =
    OutlinedTextField(
        value = value, onValueChange = onChange, label = { Text(stringResource(label)) },
        placeholder = placeholder?.let { { Text(stringResource(it)) } },
        isError = error, singleLine = true, keyboardOptions = keyboard, modifier = Modifier.fillMaxWidth(),
    )

/** [content] with what is wrong with it right under it. */
@Composable
private fun WithError(f: RegField, s: RegisterUiState, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        content()
        if (f in s.errors) StatusLine(Icons.Filled.Warning, stringResource(f.message), WerkColors.danger)
    }
}

private val previewWorkers = listOf(
    RegisteredWorkerEntity("1", "Akosua Boateng", "+23324****567", "Kejetia", "cleaning,moving", WorkerStatus.PENDING_SYNC, createdAt = ""),
    RegisteredWorkerEntity("2", "Yaw Darko", "+23320****111", "Adum", "events", WorkerStatus.PENDING_CONFIRMATION, createdAt = ""),
    RegisteredWorkerEntity("3", "Efua Asante", "+23355****890", "Bantama", "retail", WorkerStatus.FAILED, "PHONE_TAKEN", ""),
)

@Preview(showBackground = true, widthDp = 360, heightDp = 900)
@Composable
private fun AgentPreview() = WerkTheme { AgentScreen(AgentUiState(previewWorkers, waiting = 1, isLoading = false, isOffline = true), {}, {}, {}) }

@Preview(showBackground = true, widthDp = 360, heightDp = 1600, fontScale = 2f)
@Composable
private fun AgentLargeTextPreview() = WerkTheme { AgentScreen(AgentUiState(previewWorkers, waiting = 1, isLoading = false), {}, {}, {}) }

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun AgentEmptyPreview() = WerkTheme { AgentScreen(AgentUiState(isLoading = false), {}, {}, {}) }

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun AgentLoadFailedPreview() = WerkTheme {
    AgentScreen(AgentUiState(isLoading = false, isOffline = true, error = R.string.error_network), {}, {}, {})
}

@Preview(showBackground = true, widthDp = 360, heightDp = 1000)
@Composable
private fun RegisterPreview() = WerkTheme {
    RegisterWorkerScreen(RegisterUiState(name = "Akosua", phone = "024", errors = setOf(RegField.PHONE, RegField.CONSENT)), RegisterActions())
}

@Preview(showBackground = true, widthDp = 360, heightDp = 2000, fontScale = 2f)
@Composable
private fun RegisterLargeTextPreview() = WerkTheme { RegisterWorkerScreen(RegisterUiState(isOffline = true), RegisterActions()) }

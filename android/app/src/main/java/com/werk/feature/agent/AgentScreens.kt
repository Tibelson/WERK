package com.werk.feature.agent

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import androidx.compose.foundation.shape.CircleShape
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.Surface
import com.werk.core.database.RegisteredWorkerEntity
import com.werk.core.database.WorkerStatus
import com.werk.core.ui.CenteredMessage
import com.werk.core.ui.Loading
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.SectionHeading
import com.werk.core.ui.StatusLine
import com.werk.core.ui.categoryLabel
import com.werk.core.ui.theme.WerkTheme
import com.werk.feature.profile.CategoryChips

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AgentScreen(state: AgentUiState, onRefresh: () -> Unit, onRegister: () -> Unit, onDismiss: (String) -> Unit) {
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            TopAppBar(
                title = { Text(stringResource(R.string.agent_title)) },
                actions = {
                    IconButton(onClick = onRefresh) { Icon(Icons.Filled.Refresh, contentDescription = stringResource(R.string.refresh)) }
                },
            )
            if (state.isOffline) OfflineBanner(state.lastUpdated)
            if (state.waiting > 0) {
                Row(
                    Modifier.fillMaxWidth().background(Surface).padding(16.dp, 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    StatusLine(Icons.Filled.Refresh, pluralStringResource(R.plurals.agent_waiting, state.waiting, state.waiting), WerkColors.pending)
                }
            }
            state.error?.let { Text(stringResource(it), Modifier.padding(16.dp, 8.dp), color = MaterialTheme.colorScheme.error) }
            when {
                state.isLoading -> Loading()
                state.workers.isEmpty() -> CenteredMessage(stringResource(R.string.agent_empty), stringResource(R.string.agent_register), onRegister)
                else -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 96.dp)) {
                    items(state.workers, key = { it.id }) { w ->
                        WorkerRow(w, onDismiss)
                        HorizontalDivider()
                    }
                }
            }
        }
        ExtendedFloatingActionButton(
            onClick = onRegister,
            icon = { Icon(Icons.Filled.Add, contentDescription = null) },
            text = { Text(stringResource(R.string.agent_register)) },
            shape = CircleShape,
            modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp),
        )
    }
}

@Composable
private fun WorkerRow(w: RegisteredWorkerEntity, onDismiss: (String) -> Unit) {
    Column(
        Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}.padding(16.dp, 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(w.name, style = MaterialTheme.typography.titleMedium)
        Text("${w.phoneMasked} · ${w.area}")
        val cats = w.categories.split(',').filter { it.isNotBlank() }
        if (cats.isNotEmpty()) Text(cats.map { categoryLabel(it) }.joinToString(", "), style = MaterialTheme.typography.bodySmall)
        when (w.status) {
            WorkerStatus.PENDING_SYNC -> StatusLine(Icons.Filled.Refresh, stringResource(R.string.status_pending_sync), WerkColors.pending)
            WorkerStatus.PENDING_CONFIRMATION -> StatusLine(Icons.Filled.Info, stringResource(R.string.agent_pending_confirmation), WerkColors.info)
            WorkerStatus.ACTIVE -> StatusLine(Icons.Filled.CheckCircle, stringResource(R.string.agent_active), WerkColors.ok)
            else -> Row(verticalAlignment = Alignment.CenterVertically) {
                StatusLine(Icons.Filled.Warning, stringResource(R.string.agent_failed, registerReason(w.reason)), WerkColors.danger, Modifier.weight(1f))
                TextButton(onClick = { onDismiss(w.id) }, modifier = Modifier.heightIn(min = 48.dp)) { Text(stringResource(R.string.dismiss)) }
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
    Column(Modifier.fillMaxSize()) {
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
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(stringResource(R.string.agent_register_intro))
            Field(state.name, R.string.profile_name, actions.onName, RegField.NAME in state.errors, KeyboardOptions(capitalization = KeyboardCapitalization.Words))
            Err(RegField.NAME, state)
            Field(state.phone, R.string.signin_phone_label, actions.onPhone, RegField.PHONE in state.errors, KeyboardOptions(keyboardType = KeyboardType.Phone), R.string.signin_phone_hint)
            Err(RegField.PHONE, state)
            Field(state.area, R.string.profile_area, actions.onArea, RegField.AREA in state.errors, KeyboardOptions(capitalization = KeyboardCapitalization.Words), R.string.profile_area_hint)
            Err(RegField.AREA, state)
            SectionHeading(stringResource(R.string.profile_categories))
            Text(stringResource(R.string.profile_categories_hint), style = MaterialTheme.typography.bodySmall)
            CategoryChips(state.categories, actions.onToggleCategory)
            Err(RegField.CATEGORIES, state)
            Row(
                Modifier.fillMaxWidth().heightIn(min = 48.dp)
                    .toggleable(state.consent, role = Role.Checkbox, onValueChange = actions.onConsent),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Checkbox(checked = state.consent, onCheckedChange = null)
                Text(stringResource(R.string.agent_consent), Modifier.padding(start = 8.dp))
            }
            Err(RegField.CONSENT, state)
            WerkPrimaryButton(stringResource(R.string.agent_save), onClick = actions.onSave, enabled = !state.isSaving)
            Text(
                stringResource(R.string.agent_offline_note),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun Field(value: String, label: Int, onChange: (String) -> Unit, error: Boolean, keyboard: KeyboardOptions, placeholder: Int? = null) =
    OutlinedTextField(
        value = value, onValueChange = onChange, label = { Text(stringResource(label)) },
        placeholder = placeholder?.let { { Text(stringResource(it)) } },
        isError = error, singleLine = true, keyboardOptions = keyboard, modifier = Modifier.fillMaxWidth(),
    )

@Composable
private fun Err(f: RegField, s: RegisterUiState) {
    if (f in s.errors) Text(stringResource(f.message), color = WerkColors.danger, style = MaterialTheme.typography.bodySmall)
}

private val previewWorkers = listOf(
    RegisteredWorkerEntity("1", "Akosua Boateng", "+23324****567", "Kejetia", "cleaning,moving", WorkerStatus.PENDING_SYNC, createdAt = ""),
    RegisteredWorkerEntity("2", "Yaw Darko", "+23320****111", "Adum", "events", WorkerStatus.PENDING_CONFIRMATION, createdAt = ""),
    RegisteredWorkerEntity("3", "Efua Asante", "+23355****890", "Bantama", "retail", WorkerStatus.FAILED, "PHONE_TAKEN", ""),
)

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun AgentPreview() = WerkTheme { AgentScreen(AgentUiState(previewWorkers, waiting = 1, isLoading = false, isOffline = true), {}, {}, {}) }

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun AgentEmptyPreview() = WerkTheme { AgentScreen(AgentUiState(isLoading = false), {}, {}, {}) }

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun RegisterPreview() = WerkTheme {
    RegisterWorkerScreen(RegisterUiState(name = "Akosua", phone = "024", errors = setOf(RegField.PHONE, RegField.CONSENT)), RegisterActions())
}

package com.werk.feature.verify

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import androidx.compose.foundation.layout.size
import androidx.compose.material3.LocalContentColor
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.ui.theme.WerkOutlinedButton
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.SectionHeading
import com.werk.core.ui.StatusLine
import com.werk.core.ui.theme.WerkTheme

data class VerifyActions(
    val onBack: () -> Unit = {},
    val onType: (String) -> Unit = {},
    val onNumber: (String) -> Unit = {},
    val onConsent: (Boolean) -> Unit = {},
    val onPhoto: (String) -> Unit = {},
    val onSubmit: () -> Unit = {},
    /** Returns a content:// uri the camera app may write to. */
    val newCaptureUri: () -> Uri? = { null },
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VerifyScreen(state: VerifyUiState, actions: VerifyActions) {
    var pending by rememberSaveable { mutableStateOf<String?>(null) }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val ref = pending
        if (ok && ref != null) actions.onPhoto(ref)
    }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) actions.onPhoto(uri.toString())
    }
    LaunchedEffect(state.done) { if (state.done) actions.onBack() }

    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text(stringResource(R.string.verify_title)) },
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
            Text(stringResource(R.string.verify_intro))
            SectionHeading(stringResource(R.string.verify_id_type))
            Column(Modifier.selectableGroup()) {
                listOf(
                    "ghana_card" to R.string.id_ghana_card,
                    "voter" to R.string.id_voter,
                    "passport" to R.string.id_passport,
                ).forEach { (value, label) ->
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 48.dp)
                            .selectable(state.idType == value, role = Role.RadioButton, onClick = { actions.onType(value) }),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(selected = state.idType == value, onClick = null)
                        Text(stringResource(label), Modifier.padding(start = 8.dp))
                    }
                }
            }
            OutlinedTextField(
                value = state.idNumber,
                onValueChange = actions.onNumber,
                label = { Text(stringResource(R.string.verify_id_number)) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, autoCorrectEnabled = false),
                modifier = Modifier.fillMaxWidth(),
            )
            SectionHeading(stringResource(R.string.verify_photo))
            if (state.photoBytes != null) {
                StatusLine(Icons.Filled.CheckCircle, stringResource(R.string.verify_photo_ready, state.photoBytes / 1024), WerkColors.ok)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                WerkOutlinedButton(
                    onClick = {
                        val uri = actions.newCaptureUri() ?: return@WerkOutlinedButton
                        pending = uri.toString()
                        camera.launch(uri)
                    },
                    modifier = Modifier.heightIn(min = 48.dp),
                ) { Text(stringResource(R.string.verify_take_photo)) }
                WerkOutlinedButton(
                    onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                    modifier = Modifier.heightIn(min = 48.dp),
                ) { Text(stringResource(R.string.verify_choose_photo)) }
            }
            Row(
                Modifier.fillMaxWidth().heightIn(min = 48.dp)
                    .toggleable(state.consent, role = Role.Checkbox, onValueChange = actions.onConsent),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Checkbox(checked = state.consent, onCheckedChange = null)
                Text(stringResource(R.string.verify_consent), Modifier.padding(start = 8.dp))
            }
            state.error?.let {
                Text(stringResource(it), color = WerkColors.danger, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            }
            WerkPrimaryButton(
                stringResource(R.string.verify_submit),
                onClick = actions.onSubmit,
                enabled = state.canSubmit,
                leading = if (state.isWorking) {
                    { CircularProgressIndicator(Modifier.padding(end = 8.dp).size(20.dp), color = LocalContentColor.current, strokeWidth = 2.dp) }
                } else null,
            )
            Text(
                stringResource(R.string.verify_privacy),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun VerifyPreview() = WerkTheme {
    VerifyScreen(VerifyUiState(idNumber = "GHA-123456789-0", photoBytes = 140_000, consent = true), VerifyActions())
}

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun VerifyOfflinePreview() = WerkTheme {
    VerifyScreen(VerifyUiState(isOffline = true, error = R.string.error_network_action), VerifyActions())
}

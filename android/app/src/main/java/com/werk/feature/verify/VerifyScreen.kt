package com.werk.feature.verify

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.SectionHeading
import com.werk.core.ui.StatusChip
import com.werk.core.ui.StatusLine
import com.werk.core.ui.StatusTone
import com.werk.core.ui.WerkBottomBar
import com.werk.core.ui.WerkCard
import com.werk.core.ui.theme.FieldOutline
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.WerkOutlinedButton
import com.werk.core.ui.theme.WerkPrimaryButton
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

    // The bar with the button stays above the keyboard.
    Column(Modifier.fillMaxSize().imePadding()) {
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
            Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(24.dp),
        ) {
            Text(stringResource(R.string.verify_intro), style = MaterialTheme.typography.bodyLarge, color = Ink)
            Section(R.string.verify_consent_heading) {
                ConsentCard(state.consent, actions.onConsent)
            }
            Section(R.string.verify_id_type) {
                IdTypeCard(state.idType, actions.onType)
                OutlinedTextField(
                    value = state.idNumber,
                    onValueChange = actions.onNumber,
                    label = { Text(stringResource(R.string.verify_id_number)) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, autoCorrectEnabled = false),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Section(R.string.verify_photo) {
                PhotoCard(
                    photoBytes = state.photoBytes,
                    onTake = {
                        val uri = actions.newCaptureUri()
                        if (uri != null) {
                            pending = uri.toString()
                            camera.launch(uri)
                        }
                    },
                    onChoose = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                )
            }
        }
        SendBar(state, actions.onSubmit)
    }
}

@Composable
private fun Section(@StringRes title: Int, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SectionHeading(stringResource(title))
        content()
    }
}

/** Asked before the ID itself, next to what happens to it (Act 843). */
@Composable
private fun ConsentCard(consent: Boolean, onConsent: (Boolean) -> Unit) {
    WerkCard {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 48.dp)
                .toggleable(consent, role = Role.Checkbox, onValueChange = onConsent),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Checkbox(checked = consent, onCheckedChange = null, colors = CheckboxDefaults.colors(uncheckedColor = FieldOutline))
            Text(
                stringResource(R.string.verify_consent),
                style = MaterialTheme.typography.bodyMedium,
                color = Ink,
                modifier = Modifier.padding(start = 12.dp),
            )
        }
        Text(stringResource(R.string.verify_privacy), style = MaterialTheme.typography.bodySmall, color = Muted)
    }
}

@Composable
private fun IdTypeCard(selected: String, onType: (String) -> Unit) {
    WerkCard {
        Column(Modifier.selectableGroup()) {
            listOf(
                "ghana_card" to R.string.id_ghana_card,
                "voter" to R.string.id_voter,
                "passport" to R.string.id_passport,
            ).forEach { (value, label) ->
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 48.dp)
                        .selectable(selected == value, role = Role.RadioButton, onClick = { onType(value) }),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    RadioButton(
                        selected = selected == value,
                        onClick = null,
                        colors = RadioButtonDefaults.colors(unselectedColor = FieldOutline),
                    )
                    Text(
                        stringResource(label),
                        style = MaterialTheme.typography.bodyLarge,
                        color = Ink,
                        modifier = Modifier.padding(start = 12.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun PhotoCard(photoBytes: Int?, onTake: () -> Unit, onChoose: () -> Unit) {
    WerkCard {
        if (photoBytes != null) {
            StatusChip(stringResource(R.string.verify_photo_ready, photoBytes / 1024), Icons.Filled.CheckCircle, StatusTone.Ok)
        }
        Text(stringResource(R.string.verify_photo_tip), style = MaterialTheme.typography.bodyMedium, color = Muted)
        WerkOutlinedButton(onClick = onTake, modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.verify_take_photo))
        }
        WerkOutlinedButton(onClick = onChoose, modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.verify_choose_photo))
        }
    }
}

/** Always in reach, with what went wrong or what is still missing right above the button. */
@Composable
private fun SendBar(state: VerifyUiState, onSubmit: () -> Unit) {
    val missing = missingText(state)
    WerkBottomBar {
        if (state.error != null) {
            StatusLine(
                Icons.Filled.Warning,
                stringResource(state.error),
                WerkColors.danger,
                Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
            )
        } else if (missing != null) {
            Text(stringResource(missing), style = MaterialTheme.typography.bodyMedium, color = Muted)
        }
        WerkPrimaryButton(
            stringResource(R.string.verify_submit),
            onClick = onSubmit,
            enabled = state.canSubmit,
            leading = if (state.isWorking) {
                { CircularProgressIndicator(Modifier.padding(end = 8.dp).size(20.dp), color = LocalContentColor.current, strokeWidth = 2.dp) }
            } else null,
        )
    }
}

/** Why the button is off, in the order of the page. The rule itself is [VerifyUiState.canSubmit]. */
@StringRes
private fun missingText(state: VerifyUiState): Int? = when {
    state.canSubmit || state.isWorking || state.done -> null
    state.isOffline -> R.string.error_network_action
    !state.consent -> R.string.verify_consent_required
    state.photoBytes == null && state.idNumber.trim().length >= 5 -> R.string.verify_need_photo
    else -> R.string.verify_need_number
}

@Preview(showBackground = true, widthDp = 360, heightDp = 1100)
@Composable
private fun VerifyPreview() = WerkTheme {
    VerifyScreen(VerifyUiState(idNumber = "GHA-123456789-0", photoBytes = 140_000, consent = true), VerifyActions())
}

@Preview(showBackground = true, widthDp = 360, heightDp = 1100)
@Composable
private fun VerifyOfflinePreview() = WerkTheme {
    VerifyScreen(VerifyUiState(isOffline = true, error = R.string.error_network_action), VerifyActions())
}

@Preview(showBackground = true, widthDp = 360, heightDp = 2000, fontScale = 2f)
@Composable
private fun VerifyLargeTextPreview() = WerkTheme { VerifyScreen(VerifyUiState(), VerifyActions()) }

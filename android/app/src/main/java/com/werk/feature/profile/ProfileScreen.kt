package com.werk.feature.profile

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.WerkDangerOutlinedButton
import com.werk.core.ui.theme.WerkOutlinedButton
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.auth.maskPhone
import com.werk.core.data.ProfileEdit
import com.werk.core.database.CATEGORIES
import com.werk.core.database.MeEntity
import com.werk.core.database.Tier
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.SectionHeading
import com.werk.core.ui.TierBadge
import com.werk.core.ui.categoryLabel
import com.werk.core.ui.roleLabel
import com.werk.core.ui.theme.WerkTheme

data class ProfileActions(
    val onEdit: () -> Unit = {},
    val onChange: (ProfileEdit) -> Unit = {},
    val onToggleCategory: (String) -> Unit = {},
    val onSave: () -> Unit = {},
    val onCancel: () -> Unit = {},
    val onVerify: () -> Unit = {},
    val onSyncNow: () -> Unit = {},
    val onUseUssd: () -> Unit = {},
    val onSignOut: () -> Unit = {},
    val onDeleteAccount: () -> Unit = {},
    val onConfirmDelete: () -> Unit = {},
    val onCancelDelete: () -> Unit = {},
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(state: ProfileUiState, actions: ProfileActions) {
    var confirming by rememberSaveable { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text(stringResource(if (state.edit != null) R.string.profile_edit else R.string.profile_title)) },
            actions = {
                if (state.edit == null) {
                    IconButton(onClick = actions.onEdit) {
                        Icon(Icons.Filled.Edit, contentDescription = stringResource(R.string.profile_edit))
                    }
                }
            },
        )
        if (state.isOffline) OfflineBanner(state.lastUpdated)
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            state.error?.let { Text(stringResource(it), color = MaterialTheme.colorScheme.error) }
            if (state.edit != null) {
                EditForm(state.edit, state.role, state.isSaving, actions)
            } else {
                Details(state, actions)
                if (state.pendingOps > 0) Text(stringResource(R.string.profile_pending_ops, state.pendingOps))
                WerkOutlinedButton(onClick = actions.onSyncNow, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                    Text(stringResource(R.string.sync_now))
                }
                WerkOutlinedButton(onClick = actions.onUseUssd, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                    Text(stringResource(R.string.use_ussd))
                }
                WerkOutlinedButton(onClick = { confirming = true }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                    Text(stringResource(R.string.sign_out))
                }
                Text(
                    stringResource(R.string.server, state.server),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(12.dp))
                WerkDangerOutlinedButton(onClick = actions.onDeleteAccount, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.delete_account))
                }
            }
        }
    }
    if (confirming) {
        AlertDialog(
            onDismissRequest = { confirming = false },
            title = { Text(stringResource(R.string.sign_out_confirm_title)) },
            text = {
                Text(
                    if (state.pendingOps > 0) stringResource(R.string.sign_out_confirm_pending, state.pendingOps)
                    else stringResource(R.string.sign_out_confirm),
                )
            },
            confirmButton = {
                TextButton(onClick = { confirming = false; actions.onSignOut() }) { Text(stringResource(R.string.sign_out)) }
            },
            dismissButton = { TextButton(onClick = { confirming = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
    if (state.delete.confirming) DeleteAccountDialog(state.delete, actions)
}

/** Says plainly what is erased and what is kept (DELETE /v1/me in openapi.yaml) before anything happens. */
@Composable
private fun DeleteAccountDialog(d: DeleteState, actions: ProfileActions) {
    AlertDialog(
        onDismissRequest = actions.onCancelDelete,
        title = { Text(stringResource(R.string.delete_account_title)) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    stringResource(R.string.delete_account_erased_heading),
                    style = MaterialTheme.typography.titleSmall,
                    modifier = Modifier.semantics { heading() },
                )
                Text(stringResource(R.string.delete_account_erased), style = MaterialTheme.typography.bodyMedium)
                Text(
                    stringResource(R.string.delete_account_kept_heading),
                    style = MaterialTheme.typography.titleSmall,
                    modifier = Modifier.semantics { heading() },
                )
                Text(stringResource(R.string.delete_account_kept), style = MaterialTheme.typography.bodyMedium)
                Text(stringResource(R.string.delete_account_after), style = MaterialTheme.typography.bodyMedium)
                val error = d.errorText ?: d.error?.let { stringResource(it) }
                if (error != null) {
                    Text(
                        error,
                        color = WerkColors.danger,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = actions.onConfirmDelete,
                enabled = !d.isDeleting,
                colors = ButtonDefaults.textButtonColors(contentColor = WerkColors.danger),
                modifier = Modifier.heightIn(min = 48.dp),
            ) {
                Text(stringResource(if (d.isDeleting) R.string.delete_account_deleting else R.string.delete_account_confirm))
            }
        },
        dismissButton = {
            TextButton(onClick = actions.onCancelDelete, enabled = !d.isDeleting, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(stringResource(R.string.cancel))
            }
        },
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Details(state: ProfileUiState, actions: ProfileActions) {
    val me = state.me
    val notSet = stringResource(R.string.profile_not_set)
    SectionHeading(stringResource(R.string.profile_name))
    Text(me?.name ?: notSet, style = MaterialTheme.typography.bodyLarge)
    SectionHeading(stringResource(R.string.profile_phone))
    Text(maskPhone(state.phone), style = MaterialTheme.typography.bodyLarge)
    SectionHeading(stringResource(R.string.profile_role))
    Text(roleLabel(state.role), style = MaterialTheme.typography.bodyLarge)
    SectionHeading(stringResource(R.string.profile_verification))
    TierBadge(state.tier)
    if (state.tier == Tier.PHONE) {
        WerkPrimaryButton(stringResource(R.string.verify_my_id), onClick = actions.onVerify)
    }
    SectionHeading(stringResource(R.string.profile_area))
    Text(me?.area ?: notSet, style = MaterialTheme.typography.bodyLarge)
    if (state.role == "worker") {
        SectionHeading(stringResource(R.string.profile_categories))
        val cats = me?.categoryList.orEmpty()
        Text(if (cats.isEmpty()) notSet else cats.map { categoryLabel(it) }.joinToString(", "), style = MaterialTheme.typography.bodyLarge)
        SectionHeading(stringResource(R.string.profile_bio))
        Text(me?.bio?.takeIf { it.isNotBlank() } ?: notSet, style = MaterialTheme.typography.bodyLarge)
        SectionHeading(stringResource(R.string.profile_rating))
        Text(
            me?.ratingAvg?.let { stringResource(R.string.profile_rating_value, it, me.jobsCompleted) }
                ?: stringResource(R.string.profile_rating_none, me?.jobsCompleted ?: 0),
            style = MaterialTheme.typography.bodyLarge,
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EditForm(edit: ProfileEdit, role: String, saving: Boolean, actions: ProfileActions) {
    OutlinedTextField(
        value = edit.name,
        onValueChange = { actions.onChange(edit.copy(name = it.take(80))) },
        label = { Text(stringResource(R.string.profile_name)) },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    OutlinedTextField(
        value = edit.area,
        onValueChange = { actions.onChange(edit.copy(area = it.take(80))) },
        label = { Text(stringResource(R.string.profile_area)) },
        placeholder = { Text(stringResource(R.string.profile_area_hint)) },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    if (role == "worker") {
        SectionHeading(stringResource(R.string.profile_categories))
        Text(stringResource(R.string.profile_categories_hint), style = MaterialTheme.typography.bodySmall)
        CategoryChips(edit.categories, actions.onToggleCategory)
        OutlinedTextField(
            value = edit.bio.orEmpty(),
            onValueChange = { actions.onChange(edit.copy(bio = it.take(280))) },
            label = { Text(stringResource(R.string.profile_bio)) },
            placeholder = { Text(stringResource(R.string.profile_bio_hint)) },
            minLines = 2,
            modifier = Modifier.fillMaxWidth(),
        )
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        WerkPrimaryButton(stringResource(R.string.profile_save), onClick = actions.onSave, enabled = !saving, fullWidth = false)
        TextButton(onClick = actions.onCancel, modifier = Modifier.heightIn(min = 48.dp)) {
            Text(stringResource(R.string.cancel))
        }
    }
}

/** The fixed category list as filter chips; shared with agent registration and post-a-job. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CategoryChips(selected: List<String>, onToggle: (String) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        CATEGORIES.forEach { c ->
            val on = c in selected
            FilterChip(
                selected = on,
                onClick = { onToggle(c) },
                label = { Text(categoryLabel(c)) },
                leadingIcon = if (on) {
                    { Icon(Icons.Filled.Check, contentDescription = null, modifier = Modifier.padding(0.dp)) }
                } else null,
                colors = FilterChipDefaults.filterChipColors(),
                modifier = Modifier.heightIn(min = 48.dp),
            )
        }
    }
}

private val previewMe = MeEntity(
    id = "u", phone = "+233241234567", role = "worker", verificationTier = Tier.PHONE, name = "Ama Owusu",
    area = "Adum", categories = "hospitality,events", bio = "Two years serving at events.", ratingAvg = 4.6, jobsCompleted = 7,
)

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun ProfilePreview() = WerkTheme {
    ProfileScreen(ProfileUiState(me = previewMe, phone = previewMe.phone, pendingOps = 2, server = "http://10.0.2.2:3001"), ProfileActions())
}

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun ProfileEditPreview() = WerkTheme {
    ProfileScreen(
        ProfileUiState(me = previewMe, edit = ProfileEdit("Ama Owusu", "Adum", listOf("events"), null)),
        ProfileActions(),
    )
}

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun DeleteAccountBusyPreview() = WerkTheme {
    ProfileScreen(
        ProfileUiState(
            me = previewMe,
            delete = DeleteState(confirming = true, errorText = "Finish or report your accepted jobs before deleting your account."),
        ),
        ProfileActions(),
    )
}

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun ProfileLoadingPreview() = WerkTheme { ProfileScreen(ProfileUiState(isOffline = true, isLoading = true), ProfileActions()) }

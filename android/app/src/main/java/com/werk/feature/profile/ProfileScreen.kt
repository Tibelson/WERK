package com.werk.feature.profile

import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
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
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.auth.maskPhone
import com.werk.core.data.ProfileEdit
import com.werk.core.database.CATEGORIES
import com.werk.core.database.MeEntity
import com.werk.core.database.Tier
import com.werk.core.ui.Avatar
import com.werk.core.ui.DetailRow
import com.werk.core.ui.HeroCard
import com.werk.core.ui.LabeledColumn
import com.werk.core.ui.Loading
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.SectionHeading
import com.werk.core.ui.SideBySide
import com.werk.core.ui.StatusChip
import com.werk.core.ui.StatusIcon
import com.werk.core.ui.StatusLine
import com.werk.core.ui.StatusTone
import com.werk.core.ui.TintCard
import com.werk.core.ui.WerkCard
import com.werk.core.ui.categoryLabel
import com.werk.core.ui.formatWhen
import com.werk.core.ui.navBarSpace
import com.werk.core.ui.roleLabel
import com.werk.core.ui.statusIcon
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.MutedOnInk
import com.werk.core.ui.theme.OnInk
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.WerkDangerOutlinedButton
import com.werk.core.ui.theme.WerkOutlinedButton
import com.werk.core.ui.theme.WerkPillButton
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.ui.theme.WerkTheme
import com.werk.core.ui.theme.isLargeText
import java.time.Instant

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
            Modifier
                .fillMaxSize()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, top = 16.dp, end = 16.dp, bottom = navBarSpace()),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (state.edit != null) {
                EditForm(state.edit, state, actions)
            } else {
                state.error?.let { ErrorLine(stringResource(it)) }
                PersonCard(state)
                AboutYou(state)
                if (state.tier == Tier.PHONE && !state.isWaiting) VerifyCard(state.role, actions.onVerify)
                SyncCard(state, actions.onSyncNow)
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    WerkOutlinedButton(onClick = actions.onUseUssd, modifier = Modifier.fillMaxWidth()) {
                        Text(stringResource(R.string.use_ussd))
                    }
                    WerkOutlinedButton(onClick = { confirming = true }, modifier = Modifier.fillMaxWidth()) {
                        Text(stringResource(R.string.sign_out))
                    }
                    WerkDangerOutlinedButton(onClick = actions.onDeleteAccount, modifier = Modifier.fillMaxWidth()) {
                        Text(stringResource(R.string.delete_account))
                    }
                }
                Text(
                    stringResource(R.string.server, state.server),
                    style = MaterialTheme.typography.bodySmall,
                    color = Muted,
                )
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

/** No profile yet, and it may still come: the session (and so the number) or GET /v1/me is on its way. */
private val ProfileUiState.isWaiting: Boolean get() = me == null && (isLoading || phone.isEmpty())

@Composable
private fun ErrorLine(text: String) = StatusLine(
    Icons.Filled.Warning,
    text,
    WerkColors.danger,
    Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
)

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
                    ErrorLine(error)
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

/** Who is signed in: name, masked number and how far they are verified. Read as one. */
@Composable
private fun PersonCard(state: ProfileUiState) {
    WerkCard(Modifier.semantics(mergeDescendants = true) {}) {
        if (isLargeText()) {
            Avatar(state.me?.name, size = 64.dp)
            PersonLines(state)
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                Avatar(state.me?.name, size = 64.dp)
                PersonLines(state, Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun PersonLines(state: ProfileUiState, modifier: Modifier = Modifier) {
    val name = state.me?.name?.takeIf { it.isNotBlank() }
    Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            // Until the profile has loaded we don't know whether they gave a name.
            name ?: if (state.me == null) roleLabel(state.role) else stringResource(R.string.profile_add_name),
            style = MaterialTheme.typography.titleLarge,
            color = if (name == null) Muted else Ink,
        )
        Text(maskPhone(state.phone), style = MaterialTheme.typography.bodyMedium, color = Muted)
        TierChip(state.tier, Modifier.padding(top = 4.dp))
    }
}

@Composable
private fun TierChip(tier: String, modifier: Modifier = Modifier) = when (tier) {
    Tier.ID_VERIFIED ->
        StatusChip(stringResource(R.string.tier_id_verified), Icons.Filled.CheckCircle, StatusTone.Ok, modifier)
    Tier.ID_SUBMITTED ->
        StatusChip(stringResource(R.string.tier_id_submitted), statusIcon(StatusIcon.Waiting), StatusTone.Pending, modifier)
    else -> StatusChip(stringResource(R.string.tier_phone), Icons.Filled.Call, StatusTone.Neutral, modifier)
}

/** What GET /v1/me brings. Nothing is called "not set" before it has. */
@Composable
private fun AboutYou(state: ProfileUiState) {
    val me = state.me
    when {
        me != null -> {
            if (state.role == "worker") WorkerStats(me)
            DetailsCard(me, state.role)
        }
        state.isWaiting -> Loading()
        else -> Text(stringResource(R.string.profile_not_loaded), style = MaterialTheme.typography.bodyMedium, color = Muted)
    }
}

@Composable
private fun WorkerStats(me: MeEntity) {
    val jobs = me.jobsCompleted.toString()
    val rating = me.ratingAvg?.let { stringResource(R.string.profile_rating_short, it) } ?: stringResource(R.string.profile_rating_new)
    if (isLargeText()) {
        StatCard(R.string.profile_jobs_completed, jobs)
        StatCard(R.string.profile_rating, rating)
    } else {
        // Both cards are as tall as the taller one.
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            StatCard(R.string.profile_jobs_completed, jobs, Modifier.weight(1f).fillMaxHeight())
            StatCard(R.string.profile_rating, rating, Modifier.weight(1f).fillMaxHeight())
        }
    }
}

@Composable
private fun StatCard(@StringRes label: Int, value: String, modifier: Modifier = Modifier) {
    WerkCard(modifier) { LabeledColumn(stringResource(label), value) }
}

@Composable
private fun DetailsCard(me: MeEntity, role: String) {
    val notSet = stringResource(R.string.profile_not_set)
    TintCard(stringResource(R.string.profile_details), Icons.Filled.Person) {
        DetailRow(stringResource(R.string.profile_role), roleLabel(role))
        DetailRow(stringResource(R.string.profile_area), me.area?.takeIf { it.isNotBlank() } ?: notSet)
        if (role == "worker") {
            val kinds = me.categoryList.map { categoryLabel(it) }
            DetailRow(stringResource(R.string.profile_categories), if (kinds.isEmpty()) notSet else kinds.joinToString(", "))
            val bio = me.bio?.takeIf { it.isNotBlank() }
            if (bio == null) {
                DetailRow(stringResource(R.string.profile_bio), notSet)
            } else {
                // A sentence or two reads better under its label than squeezed beside it.
                Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(stringResource(R.string.profile_bio), style = MaterialTheme.typography.bodyMedium, color = Muted)
                    Text(bio, style = MaterialTheme.typography.bodyMedium, color = Ink)
                }
            }
        }
    }
}

/** The page's one main action, until the ID has been sent. */
@Composable
private fun VerifyCard(role: String, onVerify: () -> Unit) {
    val why = when (role) {
        "worker" -> R.string.profile_verify_worker
        "poster" -> R.string.profile_verify_poster
        else -> R.string.profile_verify_other
    }
    val spoken = stringResource(R.string.profile_verify_start_cd)
    HeroCard {
        SideBySide(
            start = {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        stringResource(R.string.profile_verify_title),
                        style = MaterialTheme.typography.titleLarge,
                        color = OnInk,
                        modifier = Modifier.semantics { heading() },
                    )
                    Text(stringResource(why), style = MaterialTheme.typography.bodyMedium, color = MutedOnInk)
                }
            },
            end = {
                WerkPillButton(
                    stringResource(R.string.profile_verify_start),
                    onClick = onVerify,
                    modifier = Modifier.semantics { contentDescription = spoken },
                )
            },
        )
    }
}

@Composable
private fun SyncCard(state: ProfileUiState, onSyncNow: () -> Unit) {
    val updated = state.lastUpdated?.let { formatWhen(Instant.ofEpochMilli(it).toString()) } ?: stringResource(R.string.profile_never)
    TintCard(stringResource(R.string.profile_sync), Icons.Filled.Refresh) {
        DetailRow(stringResource(R.string.profile_network)) {
            if (state.isOffline) {
                StatusLine(Icons.Filled.Warning, stringResource(R.string.profile_offline), WerkColors.pending)
            } else {
                StatusLine(Icons.Filled.CheckCircle, stringResource(R.string.profile_online), WerkColors.ok)
            }
        }
        DetailRow(stringResource(R.string.profile_last_updated), updated)
        DetailRow(stringResource(R.string.status_pending_sync), state.pendingOps.toString())
        WerkOutlinedButton(onClick = onSyncNow, modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.sync_now))
        }
    }
}

@Composable
private fun EditForm(edit: ProfileEdit, state: ProfileUiState, actions: ProfileActions) {
    OutlinedTextField(
        value = edit.name,
        onValueChange = { actions.onChange(edit.copy(name = it.take(80))) },
        label = { Text(stringResource(R.string.profile_name)) },
        singleLine = true,
        isError = state.error == R.string.profile_name_required,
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
    if (state.role == "worker") {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            SectionHeading(stringResource(R.string.profile_categories))
            Text(stringResource(R.string.profile_categories_hint), style = MaterialTheme.typography.bodySmall, color = Muted)
            CategoryChips(edit.categories, actions.onToggleCategory)
        }
        OutlinedTextField(
            value = edit.bio.orEmpty(),
            onValueChange = { actions.onChange(edit.copy(bio = it.take(280))) },
            label = { Text(stringResource(R.string.profile_bio)) },
            placeholder = { Text(stringResource(R.string.profile_bio_hint)) },
            minLines = 2,
            modifier = Modifier.fillMaxWidth(),
        )
    }
    // Next to Save, which is what it answers.
    state.error?.let { ErrorLine(stringResource(it)) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        WerkPrimaryButton(stringResource(R.string.profile_save), onClick = actions.onSave, enabled = !state.isSaving)
        WerkOutlinedButton(onClick = actions.onCancel, modifier = Modifier.fillMaxWidth()) {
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
                    { Icon(Icons.Filled.Check, contentDescription = null, modifier = Modifier.size(FilterChipDefaults.IconSize)) }
                } else null,
                modifier = Modifier.heightIn(min = 48.dp),
            )
        }
    }
}

private val previewMe = MeEntity(
    id = "u", phone = "+233241234567", role = "worker", verificationTier = Tier.PHONE, name = "Ama Owusu",
    area = "Adum", categories = "hospitality,events", bio = "Two years serving at events.", ratingAvg = 4.6, jobsCompleted = 7,
)

@Preview(showBackground = true, widthDp = 360, heightDp = 1200)
@Composable
private fun ProfilePreview() = WerkTheme {
    ProfileScreen(
        ProfileUiState(me = previewMe, phone = previewMe.phone, pendingOps = 2, lastUpdated = 1_800_000_000_000, server = "http://10.0.2.2:3001"),
        ProfileActions(),
    )
}

@Preview(showBackground = true, widthDp = 360, heightDp = 2400, fontScale = 2f)
@Composable
private fun ProfileLargeTextPreview() = WerkTheme {
    ProfileScreen(
        ProfileUiState(me = previewMe.copy(verificationTier = Tier.ID_SUBMITTED), phone = previewMe.phone, isOffline = true),
        ProfileActions(),
    )
}

@Preview(showBackground = true, widthDp = 360, heightDp = 1000)
@Composable
private fun ProfilePosterPreview() = WerkTheme {
    ProfileScreen(
        ProfileUiState(me = previewMe.copy(role = "poster", name = null, area = null), phone = previewMe.phone, role = "poster"),
        ProfileActions(),
    )
}

@Preview(showBackground = true, widthDp = 360, heightDp = 900)
@Composable
private fun ProfileEditPreview() = WerkTheme {
    ProfileScreen(
        ProfileUiState(me = previewMe, edit = ProfileEdit("", "Adum", listOf("events"), null), error = R.string.profile_name_required),
        ProfileActions(),
    )
}

@Preview(showBackground = true, widthDp = 360, heightDp = 1600, fontScale = 2f)
@Composable
private fun ProfileEditLargeTextPreview() = WerkTheme {
    ProfileScreen(
        ProfileUiState(me = previewMe, edit = ProfileEdit("Ama Owusu", "Adum", listOf("events"), null)),
        ProfileActions(),
    )
}

@Preview(showBackground = true, widthDp = 360)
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

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun ProfileLoadingPreview() = WerkTheme { ProfileScreen(ProfileUiState(isOffline = true, isLoading = true), ProfileActions()) }

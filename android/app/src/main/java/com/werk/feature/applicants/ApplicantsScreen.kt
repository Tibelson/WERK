package com.werk.feature.applicants

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.database.AppStatus
import com.werk.core.database.ApplicantEntity
import com.werk.core.database.JobEntity
import com.werk.core.ui.ApplicationStatusLabel
import com.werk.core.ui.CenteredMessage
import com.werk.core.ui.Loading
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.TierBadge
import com.werk.core.ui.formatWhen
import com.werk.core.ui.payText
import com.werk.core.ui.theme.WerkTheme

data class ApplicantsActions(
    val onBack: () -> Unit = {},
    val onRefresh: () -> Unit = {},
    val onAccept: (String) -> Unit = {},
    val onReject: (String) -> Unit = {},
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ApplicantsScreen(state: ApplicantsUiState, actions: ApplicantsActions) {
    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text(stringResource(R.string.applicants_title)) },
            navigationIcon = {
                IconButton(onClick = actions.onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back))
                }
            },
            actions = {
                IconButton(onClick = actions.onRefresh) { Icon(Icons.Filled.Refresh, contentDescription = stringResource(R.string.refresh)) }
            },
        )
        if (state.isOffline) OfflineBanner(null)
        state.job?.let { j ->
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(j.title, style = MaterialTheme.typography.titleLarge)
                Text(payText(j.payAmountPesewas, j.payUnit), color = MaterialTheme.colorScheme.primary)
                Text("${j.area} · ${formatWhen(j.startsAt)}")
                Text(pluralStringResource(R.plurals.slots_left, j.slotsRemaining, j.slotsRemaining), style = MaterialTheme.typography.labelLarge)
                j.shortCode?.let { Text(stringResource(R.string.job_short_code, it)) }
            }
            HorizontalDivider()
        }
        state.error?.let {
            Text(
                stringResource(it), Modifier.padding(16.dp, 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
                color = MaterialTheme.colorScheme.error,
            )
        }
        when {
            state.isLoading -> Loading()
            state.applicants.isEmpty() -> CenteredMessage(stringResource(R.string.applicants_empty))
            else -> LazyColumn(Modifier.fillMaxSize()) {
                items(state.applicants, key = { it.applicationId }) { a ->
                    ApplicantRow(a, state, actions)
                    HorizontalDivider()
                }
            }
        }
    }
}

@Composable
private fun ApplicantRow(a: ApplicantEntity, state: ApplicantsUiState, actions: ApplicantsActions) {
    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(a.name ?: stringResource(R.string.applicant_unnamed), style = MaterialTheme.typography.titleMedium)
        TierBadge(a.verificationTier)
        Text(
            a.ratingAvg?.let { stringResource(R.string.profile_rating_value, it, a.jobsCompleted) }
                ?: stringResource(R.string.profile_rating_none, a.jobsCompleted),
        )
        a.message?.let { Text("“$it”") }
        a.appliedAt?.let { Text(stringResource(R.string.applied_at, formatWhen(it)), style = MaterialTheme.typography.bodySmall) }
        // Pending needs no label: the Accept/Reject buttons say it all.
        if (a.status != AppStatus.PENDING) ApplicationStatusLabel(a.status)
        if (a.status == AppStatus.PENDING) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(
                    onClick = { actions.onAccept(a.applicationId) },
                    enabled = state.canAccept,
                    modifier = Modifier.heightIn(min = 48.dp),
                ) { Text(stringResource(if (state.busyId == a.applicationId) R.string.working else R.string.accept)) }
                OutlinedButton(
                    onClick = { actions.onReject(a.applicationId) },
                    enabled = !state.isOffline && state.busyId == null,
                    modifier = Modifier.heightIn(min = 48.dp),
                ) { Text(stringResource(R.string.reject)) }
            }
        }
    }
}

private val previewJob = JobEntity("1", "Weekend waiter", "hospitality", 8050, "shift", "Adum", "2026-12-12T08:00:00Z", 1, false, "J4821")

@Preview(showBackground = true)
@Composable
private fun ApplicantsPreview() = WerkTheme {
    ApplicantsScreen(
        ApplicantsUiState(
            job = previewJob, isLoading = false,
            applicants = listOf(
                ApplicantEntity("a1", "1", "w1", "Kofi Mensah", "pending", "id_verified", 4.8, 12, "I have done this before.", "2026-12-08T10:00:00Z"),
                ApplicantEntity("a2", "1", "w2", null, "accepted", "phone", null, 0, null, null),
            ),
        ),
        ApplicantsActions(),
    )
}

@Preview(showBackground = true)
@Composable
private fun ApplicantsEmptyPreview() = WerkTheme { ApplicantsScreen(ApplicantsUiState(job = previewJob, isLoading = false, isOffline = true), ApplicantsActions()) }

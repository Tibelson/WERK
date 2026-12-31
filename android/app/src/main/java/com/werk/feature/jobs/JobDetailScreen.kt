package com.werk.feature.jobs

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.database.AgreementEntity
import com.werk.core.database.AppStatus
import com.werk.core.database.ApplicationEntity
import com.werk.core.database.JobEntity
import com.werk.core.ui.CategoryDisc
import com.werk.core.ui.CenteredMessage
import com.werk.core.ui.DetailRow
import com.werk.core.ui.LabeledColumn
import com.werk.core.ui.Loading
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.PayLine
import com.werk.core.ui.SideBySide
import com.werk.core.ui.StatusChip
import com.werk.core.ui.StatusLine
import com.werk.core.ui.StepTracker
import com.werk.core.ui.TintCard
import com.werk.core.ui.VerifiedBadge
import com.werk.core.ui.WerkBottomBar
import com.werk.core.ui.WerkCard
import com.werk.core.ui.categoryLabel
import com.werk.core.ui.formatWhen
import com.werk.core.ui.reasonText
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.ui.theme.WerkTheme
import com.werk.core.ui.theme.isLargeText
import java.time.Instant

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun JobDetailScreen(state: JobDetailUiState, onBack: () -> Unit, onApply: () -> Unit) {
    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text(stringResource(R.string.job_title)) },
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back))
                }
            },
        )
        if (state.isOffline) OfflineBanner(state.lastUpdated)
        val job = state.job
        when {
            job == null && state.isLoading -> Loading()
            job == null -> CenteredMessage(stringResource(R.string.job_not_found))
            else -> {
                JobBody(job, state, Modifier.weight(1f))
                if (state.canApply) {
                    WerkBottomBar { WerkPrimaryButton(stringResource(R.string.apply), onClick = onApply) }
                }
            }
        }
    }
}

@Composable
private fun JobBody(job: JobEntity, state: JobDetailUiState, modifier: Modifier) {
    Column(
        modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            // The bottom bar clears the gesture bar when there is one.
            .then(if (state.canApply) Modifier else Modifier.navigationBarsPadding())
            .padding(start = 16.dp, top = 8.dp, end = 16.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        JobHeader(job, state)
        StepTracker(state.steps)
        JobNotes(job, state)
        JobDetails(job)
        job.description?.takeIf { it.isNotBlank() }?.let { TextCard(stringResource(R.string.job_about), it) }
        job.requirements?.takeIf { it.isNotBlank() }?.let { TextCard(stringResource(R.string.job_requirements), it) }
    }
}

/** Kind of work, code and status in one row, then the title and the pay. */
@Composable
private fun JobHeader(job: JobEntity, state: JobDetailUiState) {
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        SideBySide(
            start = {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    CategoryDisc(job.category, size = 56.dp)
                    job.shortCode?.let { code ->
                        // One character at a time, as it is typed on USSD.
                        val spoken = stringResource(R.string.job_short_code_cd, code.toList().joinToString(" "))
                        LabeledColumn(
                            stringResource(R.string.jobs_code),
                            code,
                            Modifier.clearAndSetSemantics { contentDescription = spoken },
                        )
                    }
                }
            },
            end = { state.status?.let { StatusChip(it) } },
            verticalAlignment = Alignment.CenterVertically,
        )
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                job.title,
                style = MaterialTheme.typography.headlineSmall,
                color = Ink,
                modifier = Modifier.semantics { heading() },
            )
            PayLine(job.payAmountPesewas, job.payUnit)
        }
    }
}

/** What the chip and the tracker can't say in two words. */
@Composable
private fun JobNotes(job: JobEntity, state: JobDetailUiState) {
    val app = state.application
    when {
        state.agreement?.hasOpenReport == true ->
            StatusLine(Icons.Filled.Warning, stringResource(R.string.report_open), WerkColors.pending)
        app == null ->
            if (job.slotsRemaining <= 0) StatusLine(Icons.Filled.Info, stringResource(R.string.job_full), Muted)
        app.status == AppStatus.PENDING_SYNC ->
            StatusLine(Icons.Filled.Refresh, stringResource(R.string.apply_sending), WerkColors.pending)
        app.status == AppStatus.FAILED ->
            StatusLine(Icons.Filled.Warning, reasonText(app.syncError), WerkColors.danger)
    }
}

@Composable
private fun JobDetails(job: JobEntity) {
    TintCard(stringResource(R.string.jobs_details), ImageVector.vectorResource(R.drawable.ic_briefcase)) {
        DetailRow(stringResource(R.string.job_when), formatWhen(job.startsAt))
        job.durationMinutes?.let { DetailRow(stringResource(R.string.jobs_how_long), durationText(it)) }
        DetailRow(stringResource(R.string.job_where), listOfNotNull(job.area, job.landmark).joinToString(" · "))
        DetailRow(stringResource(R.string.jobs_places_left), placesText(job.slotsRemaining, job.slots))
        DetailRow(stringResource(R.string.post_category), categoryLabel(job.category))
        val poster = job.posterName?.takeIf { it.isNotBlank() }
        // The server can say a poster is verified without sending the name.
        if (poster != null || job.posterVerified) {
            val large = isLargeText()
            DetailRow(stringResource(R.string.jobs_posted_by)) {
                Column(
                    horizontalAlignment = if (large) Alignment.Start else Alignment.End,
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    if (poster != null) {
                        Text(
                            poster,
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = Ink,
                            textAlign = if (large) TextAlign.Start else TextAlign.End,
                        )
                    }
                    if (job.posterVerified) VerifiedBadge()
                }
            }
        }
    }
}

/** "8 hours", "45 minutes" or "1 hour 30 minutes". */
@Composable
private fun durationText(minutes: Int): String {
    val h = minutes / 60
    val m = minutes % 60
    val hours = pluralStringResource(R.plurals.jobs_hours, h, h)
    val rest = pluralStringResource(R.plurals.jobs_minutes, m, m)
    return when {
        m == 0 -> hours
        h == 0 -> rest
        else -> "$hours $rest"
    }
}

/** The poster's own words. */
@Composable
private fun TextCard(title: String, text: String) {
    WerkCard {
        Text(
            title,
            style = MaterialTheme.typography.titleMedium,
            color = Ink,
            modifier = Modifier.semantics { heading() },
        )
        Text(text, style = MaterialTheme.typography.bodyMedium, color = Ink)
    }
}

private val previewJob = JobEntity(
    id = "1", title = "Weekend waiter", category = "hospitality", payAmountPesewas = 8000, payUnit = "shift",
    area = "Adum", startsAt = "2026-12-12T08:00:00Z", slotsRemaining = 3, posterVerified = true, shortCode = "J4821",
    landmark = "Behind Adum post office", durationMinutes = 480, description = "Serve tables at a busy chop bar.",
    posterName = "Mensah Chop Bar", hasDetail = true, slots = 4,
)

private val previewAgreement = AgreementEntity(
    id = "g", jobId = "1", workerId = "w", posterId = "p", jobTitle = "Weekend waiter", shortCode = "J4821",
    payAmountPesewas = 8000, payUnit = "shift", startsAt = "2026-12-12T08:00:00Z", durationMinutes = 480,
    locationText = "Adum", contactPhone = null, acceptedAt = "2026-12-08T16:42:00Z", workerConfirmedAt = "2026-12-12T16:05:00Z",
)

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun DetailPreview() = WerkTheme { JobDetailScreen(JobDetailUiState(job = previewJob, isLoading = false), {}, {}) }

@Preview(showBackground = true, widthDp = 360, fontScale = 2f)
@Composable
private fun DetailLargeTextPreview() = WerkTheme { JobDetailScreen(JobDetailUiState(job = previewJob, isLoading = false), {}, {}) }

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun DetailPendingPreview() = WerkTheme {
    JobDetailScreen(
        JobDetailUiState(
            job = previewJob, isOffline = true, lastUpdated = 1_765_000_000_000, isLoading = false,
            application = ApplicationEntity("a", "1", "w", AppStatus.PENDING_SYNC, createdAt = ""),
        ),
        {}, {},
    )
}

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun DetailAcceptedPreview() = WerkTheme {
    JobDetailScreen(
        JobDetailUiState(
            job = previewJob, isLoading = false,
            application = ApplicationEntity("a", "1", "w", AppStatus.ACCEPTED, agreementId = "g", createdAt = "2026-12-07T09:00:00Z"),
            agreement = previewAgreement, now = Instant.parse("2026-12-12T17:00:00Z"),
        ),
        {}, {},
    )
}

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun DetailLoadingPreview() = WerkTheme { JobDetailScreen(JobDetailUiState(), {}, {}) }

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun DetailMissingPreview() = WerkTheme { JobDetailScreen(JobDetailUiState(isLoading = false), {}, {}) }

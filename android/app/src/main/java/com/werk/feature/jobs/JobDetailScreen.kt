package com.werk.feature.jobs

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.database.AppStatus
import com.werk.core.database.ApplicationEntity
import com.werk.core.database.JobEntity
import com.werk.core.ui.ApplicationStatusLabel
import com.werk.core.ui.CenteredMessage
import com.werk.core.ui.Loading
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.SectionHeading
import com.werk.core.ui.VerifiedBadge
import com.werk.core.ui.formatWhen
import com.werk.core.ui.payText
import com.werk.core.ui.paySpoken
import com.werk.core.ui.reasonText
import com.werk.core.ui.theme.WerkTheme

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
            else -> JobBody(job, state, onApply)
        }
    }
}

@Composable
private fun JobBody(job: JobEntity, state: JobDetailUiState, onApply: () -> Unit) {
    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .navigationBarsPadding()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(job.title, style = MaterialTheme.typography.headlineSmall)
        val spoken = paySpoken(job.payAmountPesewas, job.payUnit)
        Text(
            payText(job.payAmountPesewas, job.payUnit),
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.semantics { contentDescription = spoken },
        )
        if (job.posterVerified) VerifiedBadge()
        job.posterName?.let { Text(stringResource(R.string.job_posted_by, it)) }

        SectionHeading(stringResource(R.string.job_where))
        Text(listOfNotNull(job.area, job.landmark).joinToString(" — "))
        SectionHeading(stringResource(R.string.job_when))
        Text(formatWhen(job.startsAt))
        job.durationMinutes?.let { Text(stringResource(R.string.job_duration, it / 60, it % 60)) }
        Text(pluralStringResource(R.plurals.slots_left, job.slotsRemaining, job.slotsRemaining))

        job.description?.takeIf { it.isNotBlank() }?.let {
            SectionHeading(stringResource(R.string.job_about))
            Text(it)
        }
        job.requirements?.takeIf { it.isNotBlank() }?.let {
            SectionHeading(stringResource(R.string.job_requirements))
            Text(it)
        }
        job.shortCode?.let { code ->
            val cd = stringResource(R.string.job_short_code_cd, code.toList().joinToString(" "))
            Text(
                stringResource(R.string.job_short_code, code),
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.semantics { contentDescription = cd },
            )
        }

        val app = state.application
        if (app != null) {
            ApplicationStatusLabel(app.status)
            if (app.status == AppStatus.PENDING_SYNC) Text(stringResource(R.string.apply_sending))
            if (app.status == AppStatus.FAILED) Text(reasonText(app.syncError))
        }
        if (state.canApply) {
            WerkPrimaryButton(stringResource(R.string.apply), onClick = onApply)
        } else if (app == null && job.slotsRemaining <= 0) {
            Text(stringResource(R.string.job_full))
        }
    }
}

private val previewJob = JobEntity(
    id = "1", title = "Weekend waiter", category = "hospitality", payAmountPesewas = 8000, payUnit = "shift",
    area = "Adum", startsAt = "2026-12-12T08:00:00Z", slotsRemaining = 3, posterVerified = true, shortCode = "J4821",
    landmark = "Behind Adum post office", durationMinutes = 480, description = "Serve tables at a busy chop bar.",
    posterName = "Mensah Chop Bar", hasDetail = true,
)

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun DetailPreview() = WerkTheme { JobDetailScreen(JobDetailUiState(job = previewJob, isLoading = false), {}, {}) }

@Preview(showBackground = true, backgroundColor = 0xFF060708)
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

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun DetailLoadingPreview() = WerkTheme { JobDetailScreen(JobDetailUiState(), {}, {}) }

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun DetailMissingPreview() = WerkTheme { JobDetailScreen(JobDetailUiState(isLoading = false), {}, {}) }

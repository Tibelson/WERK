package com.werk.feature.applicants

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.database.AppStatus
import com.werk.core.database.ApplicantEntity
import com.werk.core.database.JobEntity
import com.werk.core.ui.Avatar
import com.werk.core.ui.CategoryDisc
import com.werk.core.ui.DetailRow
import com.werk.core.ui.EmptyCard
import com.werk.core.ui.JobProgress
import com.werk.core.ui.JobStatus
import com.werk.core.ui.Loading
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.PayLine
import com.werk.core.ui.SectionTitle
import com.werk.core.ui.SideBySide
import com.werk.core.ui.StatusChip
import com.werk.core.ui.StatusIcon
import com.werk.core.ui.StatusLine
import com.werk.core.ui.StatusTone
import com.werk.core.ui.TierBadge
import com.werk.core.ui.TintCard
import com.werk.core.ui.WerkCard
import com.werk.core.ui.categoryLabel
import com.werk.core.ui.formatWhen
import com.werk.core.ui.theme.Copper
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.WerkOutlinedButton
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.ui.theme.WerkTheme
import com.werk.core.ui.theme.isLargeText
import com.werk.feature.post.posterStatus
import java.time.Instant

data class ApplicantsActions(
    val onBack: () -> Unit = {},
    val onRefresh: () -> Unit = {},
    val onAccept: (String) -> Unit = {},
    val onReject: (String) -> Unit = {},
)

/** One of the poster's jobs: its terms, then the people to accept or decline. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ApplicantsScreen(state: ApplicantsUiState, actions: ApplicantsActions) {
    val waiting = state.applicants.filter { it.status == AppStatus.PENDING }
    val accepted = state.applicants.filter { it.status == AppStatus.ACCEPTED }
    val others = state.applicants.filter { it.status != AppStatus.PENDING && it.status != AppStatus.ACCEPTED }
    val acceptedTitle = stringResource(R.string.status_accepted)
    val declinedTitle = stringResource(R.string.poster_declined)
    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text(stringResource(R.string.job_title)) },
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
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, top = 8.dp, end = 16.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            state.job?.let { j ->
                item(key = "job") { JobHeader(j, state.now) }
                item(key = "details") { JobDetails(j) }
            }
            item(key = "applicants") { SectionTitle(stringResource(R.string.applicants_title)) }
            if (state.error != null && state.applicants.isNotEmpty() && waiting.none { it.applicationId == state.errorId }) {
                item(key = "error") { ErrorLine(state.error) }
            }
            when {
                state.isLoading -> item(key = "loading") { Box(Modifier.padding(vertical = 24.dp)) { Loading() } }
                state.applicants.isEmpty() && state.error != null -> item(key = "failed") {
                    EmptyCard(
                        Icons.Filled.Warning,
                        stringResource(R.string.poster_applicants_failed),
                        stringResource(if (state.error == R.string.error_network) R.string.poster_check_connection else state.error),
                        actionLabel = stringResource(R.string.retry),
                        onAction = actions.onRefresh,
                    )
                }
                state.applicants.isEmpty() -> item(key = "empty") {
                    EmptyCard(
                        ImageVector.vectorResource(R.drawable.ic_person),
                        stringResource(R.string.poster_no_applicants),
                        stringResource(R.string.poster_no_applicants_message),
                    )
                }
                waiting.isEmpty() -> item(key = "none waiting") {
                    WerkCard {
                        Text(stringResource(R.string.poster_no_one_waiting), style = MaterialTheme.typography.bodyMedium, color = Muted)
                    }
                }
                state.isFull -> item(key = "full") {
                    StatusLine(ImageVector.vectorResource(R.drawable.ic_person), stringResource(R.string.poster_all_filled), Muted)
                }
            }
            items(waiting, key = { it.applicationId }) { WaitingCard(it, state, actions) }
            answered(acceptedTitle, accepted)
            answered(declinedTitle, others)
            item(key = "end") { Spacer(Modifier.navigationBarsPadding()) }
        }
    }
}

private fun LazyListScope.answered(title: String, applicants: List<ApplicantEntity>) {
    if (applicants.isEmpty()) return
    item(key = "title $title") { SectionTitle(title) }
    items(applicants, key = { it.applicationId }) { AnsweredCard(it) }
}

// The job

@Composable
private fun JobHeader(j: JobEntity, now: Instant) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SideBySide(
            start = { CategoryDisc(j.category, size = 56.dp) },
            end = { StatusChip(posterStatus(j, now)) },
            verticalAlignment = Alignment.CenterVertically,
        )
        Text(j.title, style = MaterialTheme.typography.headlineSmall, color = Ink, modifier = Modifier.semantics { heading() })
        PayLine(j.payAmountPesewas, j.payUnit)
    }
}

@Composable
private fun JobDetails(j: JobEntity) {
    TintCard(stringResource(R.string.poster_job_details), ImageVector.vectorResource(R.drawable.ic_briefcase)) {
        DetailRow(stringResource(R.string.job_when), formatWhen(j.startsAt))
        j.durationMinutes?.let { DetailRow(stringResource(R.string.poster_how_long), durationText(it)) }
        DetailRow(stringResource(R.string.job_where), listOfNotNull(j.area, j.landmark).joinToString(" · "))
        DetailRow(
            stringResource(R.string.poster_places_left),
            j.slots?.let { stringResource(R.string.poster_places_of, j.slotsRemaining, it) } ?: j.slotsRemaining.toString(),
        )
        DetailRow(stringResource(R.string.post_category), categoryLabel(j.category))
        j.shortCode?.let { DetailRow(stringResource(R.string.poster_ussd_code), it) }
    }
}

@Composable
private fun durationText(minutes: Int): String {
    val hours = minutes / 60
    val rest = minutes % 60
    return if (rest == 0) {
        pluralStringResource(R.plurals.poster_hours, hours, hours)
    } else {
        stringResource(R.string.poster_hours_minutes, hours, rest)
    }
}

// The people

/** Someone waiting for an answer. What went wrong with that answer is said here, not at the top of the page. */
@Composable
private fun WaitingCard(a: ApplicantEntity, state: ApplicantsUiState, actions: ApplicantsActions) {
    WerkCard {
        ApplicantSummary(a, Modifier.semantics(mergeDescendants = true) {})
        AnswerButtons(a, state, actions)
        if (state.error != null && state.errorId == a.applicationId) ErrorLine(state.error)
    }
}

@Composable
private fun AnswerButtons(a: ApplicantEntity, state: ApplicantsUiState, actions: ApplicantsActions) {
    // The state knows whose answer is on its way, not which one.
    var declining by remember { mutableStateOf(false) }
    val isBusy = state.busyId == a.applicationId
    val name = a.name ?: stringResource(R.string.role_worker)
    val working = stringResource(R.string.working)
    val acceptSpoken = if (isBusy && !declining) working else stringResource(R.string.poster_accept_cd, name)
    val declineSpoken = if (isBusy && declining) working else stringResource(R.string.poster_decline_cd, name)

    val accept: @Composable (Modifier) -> Unit = { modifier ->
        WerkPrimaryButton(
            if (isBusy && !declining) working else stringResource(R.string.accept),
            onClick = {
                declining = false
                actions.onAccept(a.applicationId)
            },
            modifier = modifier.semantics { contentDescription = acceptSpoken },
            enabled = state.canAccept,
        )
    }
    val decline: @Composable (Modifier) -> Unit = { modifier ->
        WerkOutlinedButton(
            onClick = {
                declining = true
                actions.onReject(a.applicationId)
            },
            modifier = modifier.heightIn(min = 52.dp).semantics { contentDescription = declineSpoken },
            enabled = !state.isOffline && state.busyId == null,
        ) { Text(if (isBusy && declining) working else stringResource(R.string.poster_decline)) }
    }

    if (state.isFull) {
        decline(Modifier.fillMaxWidth())
    } else if (isLargeText()) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            accept(Modifier)
            decline(Modifier.fillMaxWidth())
        }
    } else {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            decline(Modifier.weight(1f))
            accept(Modifier.weight(1f))
        }
    }
}

@Composable
private fun AnsweredCard(a: ApplicantEntity) {
    WerkCard(Modifier.semantics(mergeDescendants = true) {}) {
        ApplicantSummary(a)
        StatusChip(answeredStatus(a.status))
    }
}

/** "Not selected" is what the worker reads; the poster declined them. */
private fun answeredStatus(status: String): JobStatus =
    if (status == AppStatus.REJECTED) {
        JobStatus(R.string.poster_declined, StatusIcon.Ended, StatusTone.Neutral)
    } else {
        JobProgress.applicationStatus(status)
    }

/** What a poster needs to choose between people. */
@Composable
private fun ApplicantSummary(a: ApplicantEntity, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Avatar(a.name)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(a.name ?: stringResource(R.string.role_worker), style = MaterialTheme.typography.titleMedium, color = Ink)
                TrackRecord(a.ratingAvg, a.jobsCompleted)
                TierBadge(a.verificationTier)
            }
        }
        a.message?.takeIf { it.isNotBlank() }?.let { Text("“$it”", style = MaterialTheme.typography.bodyMedium, color = Ink) }
        a.appliedAt?.let {
            Text(stringResource(R.string.applied_at, formatWhen(it)), style = MaterialTheme.typography.bodySmall, color = Muted)
        }
    }
}

/** A star with the rating, then the number of jobs. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TrackRecord(rating: Double?, jobs: Int) {
    val style = MaterialTheme.typography.bodyMedium
    FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        if (rating != null) {
            val spoken = stringResource(R.string.poster_rating_cd, rating)
            Row(
                Modifier.clearAndSetSemantics { contentDescription = spoken },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(Icons.Filled.Star, contentDescription = null, tint = Copper, modifier = Modifier.size(18.dp))
                Text(stringResource(R.string.poster_rating, rating), style = style, fontWeight = FontWeight.SemiBold, color = Ink)
            }
        } else {
            Text(stringResource(R.string.poster_no_ratings), style = style, color = Muted)
        }
        Text(pluralStringResource(R.plurals.poster_jobs_completed, jobs, jobs), style = style, color = Muted)
    }
}

@Composable
private fun ErrorLine(error: Int) {
    StatusLine(
        Icons.Filled.Warning, stringResource(error), WerkColors.danger,
        Modifier.semantics { liveRegion = LiveRegionMode.Polite },
    )
}

// Previews

private val previewJob = JobEntity(
    "1", "Weekend waiter", "hospitality", 8050, "shift", "Adum", "2026-12-12T08:00:00Z", 1, false, "J4821",
    landmark = "Behind Adum post office", durationMinutes = 480, slots = 2,
)

private val previewState = ApplicantsUiState(
    job = previewJob,
    applicants = listOf(
        ApplicantEntity("a1", "1", "w1", "Kofi Mensah", "pending", "id_verified", 4.8, 12, "I have done this before.", "2026-12-08T10:00:00Z"),
        ApplicantEntity("a2", "1", "w2", null, "accepted", "phone", null, 0, null, null),
        ApplicantEntity("a3", "1", "w3", "Esi Owusu", "rejected", "id_submitted", 4.0, 1, null, "2026-12-08T11:00:00Z"),
    ),
    isLoading = false,
    now = Instant.parse("2026-12-11T09:00:00Z"),
)

@Preview(showBackground = true, widthDp = 360, heightDp = 1100)
@Composable
private fun ApplicantsPreview() = WerkTheme {
    ApplicantsScreen(previewState.copy(error = R.string.error_network_action, errorId = "a1"), ApplicantsActions())
}

@Preview(showBackground = true, widthDp = 360, heightDp = 1600, fontScale = 2f)
@Composable
private fun ApplicantsLargeTextPreview() = WerkTheme { ApplicantsScreen(previewState, ApplicantsActions()) }

@Preview(showBackground = true, widthDp = 360, heightDp = 1100)
@Composable
private fun ApplicantsFullPreview() = WerkTheme {
    ApplicantsScreen(previewState.copy(job = previewJob.copy(slotsRemaining = 0, status = "filled")), ApplicantsActions())
}

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun ApplicantsEmptyPreview() = WerkTheme {
    ApplicantsScreen(ApplicantsUiState(job = previewJob, isLoading = false, isOffline = true, now = previewState.now), ApplicantsActions())
}

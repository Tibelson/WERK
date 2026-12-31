package com.werk.feature.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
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
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.database.JobEntity
import com.werk.core.database.PosterJobRow
import com.werk.core.money.Money
import com.werk.core.ui.Avatar
import com.werk.core.ui.EmptyCard
import com.werk.core.ui.HeroCard
import com.werk.core.ui.JobProgress
import com.werk.core.ui.JobStatus
import com.werk.core.ui.LabeledColumn
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.PayLine
import com.werk.core.ui.PayTotals
import com.werk.core.ui.SectionTitle
import com.werk.core.ui.SideBySide
import com.werk.core.ui.StatusChip
import com.werk.core.ui.StatusIcon
import com.werk.core.ui.StatusLine
import com.werk.core.ui.StatusTone
import com.werk.core.ui.StepState
import com.werk.core.ui.StepTracker
import com.werk.core.ui.TrackStep
import com.werk.core.ui.WerkCard
import com.werk.core.ui.dayText
import com.werk.core.ui.formatClock
import com.werk.core.ui.navBarSpace
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.MutedOnInk
import com.werk.core.ui.theme.OnInk
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.WerkPillButton
import com.werk.core.ui.theme.WerkTheme
import com.werk.core.ui.theme.isLargeText
import com.werk.feature.jobs.JobCard
import com.werk.feature.jobs.LoadingCards
import com.werk.feature.jobs.jobStatus
import com.werk.feature.jobs.nothingSavedText
import com.werk.feature.jobs.toRow
import java.time.Instant

data class HomeActions(
    val onRefresh: () -> Unit = {},
    /** Worker: the Jobs tab. */
    val onFindWork: () -> Unit = {},
    /** The My work tab, called Agreements for a poster. */
    val onMyWork: () -> Unit = {},
    /** Worker: a job's page, by job id. */
    val onOpenJob: (String) -> Unit = {},
    val onPostJob: () -> Unit = {},
    /** Poster: the My jobs tab. */
    val onMyJobs: () -> Unit = {},
    /** Poster: a job's applicants, by job id. */
    val onOpenApplicants: (String) -> Unit = {},
)

/** Who you are, what you've earned or paid, the job that matters now, then jobs to open. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(state: HomeUiState, actions: HomeActions) {
    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        if (state.isOffline) OfflineBanner(state.lastUpdated)
        PullToRefreshBox(
            isRefreshing = state.isLoading,
            onRefresh = actions.onRefresh,
            modifier = Modifier.fillMaxSize(),
        ) {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(start = 16.dp, top = 12.dp, end = 16.dp, bottom = navBarSpace()),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                HomeHeader(state, actions.onRefresh)
                // Offline has its own banner, and a first load that failed its own card.
                if (state.error != null && state.hasSynced && !state.isOffline) {
                    StatusLine(Icons.Filled.Warning, stringResource(state.error), WerkColors.danger)
                }
                HomeHero(state, actions)
                CurrentJobSection(state, actions)
                if (state.isPoster) YourJobs(state, actions) else JobsForYou(state, actions)
            }
        }
    }
}

@Composable
private fun HomeHeader(state: HomeUiState, onRefresh: () -> Unit) {
    // A poster's name is often a business, which has no first name.
    val name = if (state.isPoster) state.name else state.name?.substringBefore(' ')
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Avatar(state.name, size = 48.dp)
        Column(Modifier.weight(1f).semantics(mergeDescendants = true) { heading() }) {
            Text(
                if (name != null) stringResource(R.string.home_hello_name, name) else stringResource(R.string.home_hello),
                style = MaterialTheme.typography.titleMedium,
                color = Ink,
            )
            if (state.area != null) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Icon(Icons.Filled.LocationOn, contentDescription = null, tint = Muted, modifier = Modifier.size(16.dp))
                    Text(state.area, style = MaterialTheme.typography.bodyMedium, color = Muted)
                }
            }
        }
        IconButton(onClick = onRefresh) {
            Icon(Icons.Filled.Refresh, contentDescription = stringResource(R.string.refresh), tint = Ink)
        }
    }
}

// The ink card

private class HeroAction(val text: String, val icon: ImageVector, val onClick: () -> Unit)

/** Pay the user recorded so far, never a balance: WERK doesn't hold money. Then the things they do most. */
@Composable
private fun HomeHero(state: HomeUiState, actions: HomeActions) {
    // People open WERK where others can see the screen.
    var hidden by rememberSaveable { mutableStateOf(false) }
    val caption = stringResource(if (state.isPoster) R.string.home_paid_out else R.string.home_earned)
    val large = isLargeText()
    val pills = if (state.isPoster) {
        listOf(
            HeroAction(stringResource(R.string.post_title), Icons.Filled.Add, actions.onPostJob),
            HeroAction(stringResource(R.string.nav_my_jobs), ImageVector.vectorResource(R.drawable.ic_briefcase), actions.onMyJobs),
        )
    } else {
        listOf(
            HeroAction(stringResource(R.string.home_find_work), Icons.Filled.Search, actions.onFindWork),
            HeroAction(stringResource(R.string.nav_my_work), ImageVector.vectorResource(R.drawable.ic_checklist), actions.onMyWork),
        )
    }
    val applicants = if (state.applicantsWaiting > 0) {
        pluralStringResource(R.plurals.applicants_count, state.applicantsWaiting, state.applicantsWaiting)
    } else {
        null
    }
    HeroCard {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            // Spoken with the amount instead.
            Text(caption, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f).clearAndSetSemantics {})
            if (applicants != null && !large) WerkPillButton(applicants, onClick = actions.onMyJobs)
        }
        Amount(caption, state.total.pesewas, hidden, onToggle = { hidden = !hidden })
        heroNotes(state).forEach { Text(it, style = MaterialTheme.typography.bodySmall, color = MutedOnInk) }
        if (large) {
            Column(Modifier.padding(top = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                pills.forEach { WerkPillButton(it.text, it.onClick, Modifier.fillMaxWidth(), icon = it.icon) }
                // No room for it beside the caption.
                if (applicants != null) WerkPillButton(applicants, actions.onMyJobs, Modifier.fillMaxWidth())
            }
        } else {
            Row(Modifier.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                pills.forEach { WerkPillButton(it.text, it.onClick, Modifier.weight(1f), icon = it.icon) }
            }
        }
    }
}

@Composable
private fun Amount(caption: String, pesewas: Long, hidden: Boolean, onToggle: () -> Unit) {
    val (cedis, rest) = Money.parts(pesewas)
    val spoken = when {
        hidden -> stringResource(R.string.home_amount_hidden_cd, caption)
        rest == 0L -> stringResource(R.string.home_amount_whole_cd, caption, cedis)
        else -> stringResource(R.string.home_amount_cd, caption, cedis, rest)
    }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(
            if (hidden) stringResource(R.string.home_amount_hidden) else Money.format(pesewas),
            style = MaterialTheme.typography.headlineMedium,
            modifier = Modifier.weight(1f, fill = false).semantics { contentDescription = spoken },
        )
        IconButton(onClick = onToggle) {
            Icon(
                ImageVector.vectorResource(if (hidden) R.drawable.ic_eye_off else R.drawable.ic_eye),
                contentDescription = stringResource(if (hidden) R.string.home_show_amount else R.string.home_hide_amount),
                tint = OnInk,
            )
        }
    }
}

/** What the total is made of, and what it leaves out. */
@Composable
private fun heroNotes(state: HomeUiState): List<String> {
    val jobs = state.total.jobs
    val unknown = state.total.unknown
    val sum = when {
        jobs > 0 -> pluralStringResource(if (state.isPoster) R.plurals.home_paid_out_note else R.plurals.home_earned_note, jobs, jobs)
        unknown > 0 -> null
        !state.hasSynced -> stringResource(R.string.home_not_updated)
        else -> stringResource(if (state.isPoster) R.string.home_paid_out_empty else R.string.home_earned_empty)
    }
    val left = if (unknown > 0) pluralStringResource(R.plurals.home_unknown_note, unknown, unknown) else null
    return listOfNotNull(sum, left)
}

// Sections

@Composable
private fun Section(title: String, onSeeAll: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    Column {
        SectionTitle(title, onSeeAll = onSeeAll)
        Column(verticalArrangement = Arrangement.spacedBy(12.dp), content = content)
    }
}

@Composable
private fun CurrentJobSection(state: HomeUiState, actions: HomeActions) {
    val job = state.current
    val isApplication = job != null && job.agreementId == null
    Section(stringResource(if (isApplication) R.string.home_your_application else R.string.home_current_job)) {
        when {
            job != null -> CurrentJobCard(job, state.now) {
                if (job.agreementId == null) actions.onOpenJob(job.jobId) else actions.onMyWork()
            }
            state.isLoading -> LoadingCards(count = 1)
            state.loadFailed -> EmptyCard(
                Icons.Filled.Warning,
                stringResource(R.string.home_load_failed),
                stringResource(nothingSavedText(state.error)),
                actionLabel = stringResource(R.string.retry),
                onAction = actions.onRefresh,
            )
            state.canShowEmpty && state.isPoster -> EmptyCard(
                ImageVector.vectorResource(R.drawable.ic_person),
                stringResource(R.string.home_no_current),
                stringResource(R.string.home_no_current_poster),
                actionLabel = if (state.yourJobs.isEmpty()) stringResource(R.string.post_title) else null,
                onAction = actions.onPostJob,
            )
            state.canShowEmpty -> EmptyCard(
                ImageVector.vectorResource(R.drawable.ic_briefcase),
                stringResource(R.string.home_no_current),
                stringResource(R.string.home_no_current_worker),
                actionLabel = stringResource(R.string.home_find_work),
                onAction = actions.onFindWork,
            )
        }
    }
}

/** The whole card opens the agreement, or the job while the worker still waits for an answer. */
@Composable
private fun CurrentJobCard(job: CurrentJob, now: Instant, onClick: () -> Unit) {
    WerkCard(onClick = onClick) {
        if (job.shortCode != null) {
            SideBySide(
                start = { LabeledColumn(stringResource(R.string.jobs_code), job.shortCode) },
                end = { StatusChip(job.status) },
            )
        } else {
            StatusChip(job.status)
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            if (job.title != null) Text(job.title, style = MaterialTheme.typography.titleMedium, color = Ink)
            if (job.payPesewas != null && job.payUnit != null) PayLine(job.payPesewas, job.payUnit)
            if (job.workerName != null) {
                Text(
                    stringResource(R.string.home_worker_name, job.workerName),
                    style = MaterialTheme.typography.bodyMedium,
                    color = Muted,
                )
            }
        }
        if (isLargeText()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { WhenAndWhere(job, now, Modifier) }
        } else {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                WhenAndWhere(job, now, Modifier.weight(1f))
            }
        }
        StepTracker(job.steps)
    }
}

/** Laid out by the row or column around it. */
@Composable
private fun WhenAndWhere(job: CurrentJob, now: Instant, each: Modifier) {
    if (job.startsAt != null) {
        LabeledColumn(stringResource(R.string.job_when), dayText(job.startsAt, now), each, detail = formatClock(job.startsAt))
    }
    if (job.place != null) LabeledColumn(stringResource(R.string.job_where), job.place, each)
}

@Composable
private fun JobsForYou(state: HomeUiState, actions: HomeActions) {
    // When the first load failed, the card above has said so and offers to try again.
    if (state.jobsForYou.isEmpty() && !state.isLoading && !state.canShowEmpty) return
    Section(stringResource(R.string.home_jobs_for_you), onSeeAll = actions.onFindWork) {
        when {
            state.jobsForYou.isNotEmpty() -> state.jobsForYou.forEach { job ->
                JobCard(job.toRow(), state.now, onClick = { actions.onOpenJob(job.id) })
            }
            state.isLoading -> LoadingCards(count = 2)
            else -> EmptyCard(
                Icons.Filled.Search,
                stringResource(R.string.home_no_new_jobs),
                stringResource(R.string.jobs_none_message),
            )
        }
    }
}

/** Nothing at all without jobs: the card above offers to post the first one. */
@Composable
private fun YourJobs(state: HomeUiState, actions: HomeActions) {
    if (state.yourJobs.isEmpty()) return
    Section(stringResource(R.string.home_your_jobs), onSeeAll = actions.onMyJobs) {
        state.yourJobs.forEach { row ->
            JobCard(
                // The badge tells workers about the poster; to the poster it says nothing.
                row.job.toRow().copy(verified = false),
                state.now,
                onClick = { actions.onOpenApplicants(row.job.id) },
                status = jobStatus(row.job, state.now),
                applicants = if (JobProgress.takesApplicants(row.job, state.now)) row.pendingApplicants else 0,
            )
        }
    }
}

// Previews

private val sampleNow = Instant.parse("2026-12-12T06:00:00Z")

private val sampleJob = JobEntity(
    id = "1", title = "Kitchen helper", category = "hospitality", payAmountPesewas = 6000, payUnit = "shift",
    area = "Adum", startsAt = "2026-12-13T08:00:00Z", slotsRemaining = 2, posterVerified = true, shortCode = "J8146", slots = 2,
)

private val sampleCurrent = CurrentJob(
    jobId = "2", agreementId = "a", title = "Weekend waiter", shortCode = "J6215", payPesewas = 8000, payUnit = "shift",
    workerName = null, startsAt = Instant.parse("2026-12-12T08:00:00Z"), place = "Adum",
    status = JobStatus(R.string.chip_upcoming, StatusIcon.Upcoming, StatusTone.Info),
    steps = listOf(
        TrackStep(R.string.step_accepted, StepState.Done, at = Instant.parse("2026-12-08T16:42:00Z")),
        TrackStep(R.string.step_work_done, StepState.Current),
        TrackStep(R.string.step_paid, StepState.Todo),
    ),
)

private val sampleWorker = HomeUiState(
    name = "Kwesi Boateng", area = "Adum", total = PayTotals.Total(120_075, 3, 1), current = sampleCurrent,
    jobsForYou = listOf(sampleJob), now = sampleNow, isLoading = false, hasSynced = true,
)

@Preview(showBackground = true, widthDp = 360, heightDp = 1200)
@Composable
private fun WorkerHomePreview() = WerkTheme { HomeScreen(sampleWorker, HomeActions()) }

@Preview(showBackground = true, widthDp = 360, heightDp = 2400, fontScale = 2f)
@Composable
private fun WorkerHomeLargeTextPreview() = WerkTheme { HomeScreen(sampleWorker, HomeActions()) }

@Preview(showBackground = true, widthDp = 360, heightDp = 1200)
@Composable
private fun PosterHomePreview() = WerkTheme {
    HomeScreen(
        HomeUiState(
            isPoster = true, name = "Auntie Ama Chop Bar", area = "Adum", total = PayTotals.Total(8000, 1),
            current = sampleCurrent.copy(workerName = "Kwesi Boateng"), yourJobs = listOf(PosterJobRow(sampleJob, 5)),
            applicantsWaiting = 5, now = sampleNow, isLoading = false, hasSynced = true,
        ),
        HomeActions(),
    )
}

@Preview(showBackground = true, widthDp = 360, heightDp = 900)
@Composable
private fun EmptyHomePreview() = WerkTheme { HomeScreen(HomeUiState(isLoading = false, hasSynced = true), HomeActions()) }

@Preview(showBackground = true, widthDp = 360, heightDp = 900)
@Composable
private fun LoadingHomePreview() = WerkTheme { HomeScreen(HomeUiState(), HomeActions()) }

@Preview(showBackground = true, widthDp = 360, heightDp = 900)
@Composable
private fun FailedHomePreview() = WerkTheme {
    HomeScreen(HomeUiState(isLoading = false, error = R.string.error_network), HomeActions())
}

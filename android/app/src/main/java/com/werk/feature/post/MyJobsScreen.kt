package com.werk.feature.post

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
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
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.database.JobEntity
import com.werk.core.database.PosterJobRow
import com.werk.core.ui.CategoryDisc
import com.werk.core.ui.EmptyCard
import com.werk.core.ui.JobProgress
import com.werk.core.ui.Loading
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.PayLine
import com.werk.core.ui.SectionTitle
import com.werk.core.ui.StatusChip
import com.werk.core.ui.StatusLine
import com.werk.core.ui.StatusTone
import com.werk.core.ui.WerkCard
import com.werk.core.ui.dayText
import com.werk.core.ui.formatClock
import com.werk.core.ui.formatWhen
import com.werk.core.ui.instantOrNull
import com.werk.core.ui.navBarSpace
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.Page
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.WerkTheme
import java.time.Instant

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MyJobsScreen(state: MyJobsUiState, onRefresh: () -> Unit, onOpen: (String) -> Unit, onPost: () -> Unit) {
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            TopAppBar(
                title = { Text(stringResource(R.string.my_jobs_title)) },
                actions = {
                    IconButton(onClick = onRefresh) { Icon(Icons.Filled.Refresh, contentDescription = stringResource(R.string.refresh)) }
                },
            )
            if (state.isOffline) OfflineBanner(state.lastUpdated)
            if (state.isLoading) Loading() else JobList(state, onRefresh, onOpen, onPost)
        }
        // The empty card already offers it.
        if (!state.isEmpty) {
            ExtendedFloatingActionButton(
                onClick = onPost,
                icon = { Icon(Icons.Filled.Add, contentDescription = null) },
                text = { Text(stringResource(R.string.post_title)) },
                shape = CircleShape,
                modifier = Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = navBarSpace()),
            )
        }
    }
}

@Composable
private fun JobList(state: MyJobsUiState, onRefresh: () -> Unit, onOpen: (String) -> Unit, onPost: () -> Unit) {
    val (past, active) = state.jobs.partition { JobProgress.isPast(it.job, state.now) }
    val activeTitle = stringResource(R.string.poster_jobs_active)
    val pastTitle = stringResource(R.string.poster_jobs_past)
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, top = 8.dp, end = 16.dp, bottom = navBarSpace() + 80.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (state.loadFailed) {
            item(key = "failed") {
                EmptyCard(
                    Icons.Filled.Warning,
                    stringResource(R.string.home_load_failed),
                    stringResource(if (state.error == R.string.error_network) R.string.poster_check_connection else R.string.error_generic),
                    actionLabel = stringResource(R.string.retry),
                    onAction = onRefresh,
                )
            }
        } else if (state.error != null) {
            item(key = "error") {
                StatusLine(
                    Icons.Filled.Warning, stringResource(state.error), WerkColors.danger,
                    Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
        }
        if (state.isEmpty) {
            item(key = "empty") {
                EmptyCard(
                    ImageVector.vectorResource(R.drawable.ic_briefcase),
                    stringResource(R.string.poster_no_jobs),
                    stringResource(R.string.my_jobs_empty),
                    actionLabel = stringResource(R.string.post_title),
                    onAction = onPost,
                )
            }
        }
        jobSection(activeTitle, active, state.now, onOpen)
        jobSection(pastTitle, past, state.now, onOpen)
    }
}

private fun LazyListScope.jobSection(title: String, jobs: List<PosterJobRow>, now: Instant, onOpen: (String) -> Unit) {
    if (jobs.isEmpty()) return
    item(key = "title $title") { SectionTitle(title) }
    items(jobs, key = { it.job.id }) { row -> JobCard(row, now) { onOpen(row.job.id) } }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun JobCard(row: PosterJobRow, now: Instant, onClick: () -> Unit) {
    val j = row.job
    // Nobody waits for an answer on a job that is full or over.
    val waiting = if (JobProgress.takesApplicants(j, now)) row.pendingApplicants else 0
    WerkCard(onClick = onClick) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            CategoryDisc(j.category, fill = Page)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(j.title, style = MaterialTheme.typography.titleMedium, color = Ink)
                PayLine(j.payAmountPesewas, j.payUnit)
                Text("${j.area} · ${startText(j.startsAt, now)}", style = MaterialTheme.typography.bodyMedium, color = Muted)
            }
        }
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            StatusChip(posterStatus(j, now), Modifier.align(Alignment.CenterVertically))
            if (!JobProgress.isPast(j, now)) {
                Text(
                    placesLeftText(j),
                    style = MaterialTheme.typography.bodyMedium,
                    color = Muted,
                    modifier = Modifier.align(Alignment.CenterVertically),
                )
            }
            if (waiting > 0) {
                StatusChip(
                    pluralStringResource(R.plurals.applicants_waiting, waiting, waiting),
                    ImageVector.vectorResource(R.drawable.ic_person),
                    StatusTone.Pending,
                )
            }
        }
    }
}

/** "Tomorrow, 08:00". */
@Composable
private fun startText(iso: String, now: Instant): String {
    val at = instantOrNull(iso) ?: return formatWhen(iso)
    return "${dayText(at, now)}, ${formatClock(at)}"
}

/** "1 of 2 places left", or "1 place left" when the phone doesn't know the total. */
@Composable
private fun placesLeftText(job: JobEntity): String {
    val total = job.slots ?: return pluralStringResource(R.plurals.slots_left, job.slotsRemaining, job.slotsRemaining)
    return pluralStringResource(R.plurals.poster_places_left_of, total, job.slotsRemaining, total)
}

// Previews

private val previewNow = Instant.parse("2026-12-11T09:00:00Z")

private val previewJob = JobEntity(
    "1", "Weekend waiter", "hospitality", 8050, "shift", "Adum", "2026-12-12T08:00:00Z", 1, false, "J4821",
    durationMinutes = 480, slots = 2,
)

@Composable
private fun MyJobsSample() = WerkTheme {
    MyJobsScreen(
        MyJobsUiState(
            jobs = listOf(
                PosterJobRow(previewJob, 3),
                PosterJobRow(previewJob.copy(id = "2", title = "Kitchen helper for a wedding reception", status = "filled", slotsRemaining = 0), 0),
                PosterJobRow(previewJob.copy(id = "3", title = "Shop cleaner", category = "cleaning", startsAt = "2026-12-01T08:00:00Z"), 1),
            ),
            isLoading = false,
            now = previewNow,
        ),
        {}, {}, {},
    )
}

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun MyJobsPreview() = MyJobsSample()

@Preview(showBackground = true, widthDp = 360, fontScale = 2f)
@Composable
private fun MyJobsLargeTextPreview() = MyJobsSample()

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun MyJobsEmptyPreview() = WerkTheme { MyJobsScreen(MyJobsUiState(isLoading = false, isOffline = true), {}, {}, {}) }

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun MyJobsFailedPreview() = WerkTheme {
    MyJobsScreen(MyJobsUiState(isLoading = false, isOffline = true, error = R.string.error_network), {}, {}, {})
}

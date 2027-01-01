package com.werk.feature.jobs

import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.database.AppStatus
import com.werk.core.ui.CategoryDisc
import com.werk.core.ui.EmptyCard
import com.werk.core.ui.JobProgress
import com.werk.core.ui.JobStatus
import com.werk.core.ui.LabeledColumn
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.PayLine
import com.werk.core.ui.StatusChip
import com.werk.core.ui.StatusTone
import com.werk.core.ui.VerifiedBadge
import com.werk.core.ui.WerkCard
import com.werk.core.ui.dayText
import com.werk.core.ui.formatClock
import com.werk.core.ui.instantOrNull
import com.werk.core.ui.navBarSpace
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Line
import com.werk.core.ui.theme.Page
import com.werk.core.ui.theme.WerkTheme
import com.werk.core.ui.theme.isLargeText
import java.time.Instant

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun JobsScreen(state: JobsUiState, onRefresh: () -> Unit, onOpen: (String) -> Unit) {
    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text(stringResource(R.string.jobs_title)) },
            actions = {
                IconButton(onClick = onRefresh) {
                    Icon(Icons.Filled.Refresh, contentDescription = stringResource(R.string.refresh))
                }
            },
        )
        if (state.isOffline) OfflineBanner(state.lastUpdated)
        PullToRefreshBox(
            isRefreshing = state.isLoading,
            onRefresh = onRefresh,
            modifier = Modifier.fillMaxSize(),
        ) {
            if (state.jobs.isEmpty()) {
                // Scrolls so that pulling down works here too.
                Column(
                    Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(start = 16.dp, top = 8.dp, end = 16.dp, bottom = navBarSpace()),
                ) { NoJobs(state, onRefresh) }
            } else {
                LazyColumn(
                    Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = 16.dp, top = 8.dp, end = 16.dp, bottom = navBarSpace()),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    items(state.jobs, key = { it.id }) { row ->
                        JobCard(row, state.now, onClick = { onOpen(row.id) })
                    }
                }
            }
        }
    }
}

@Composable
private fun NoJobs(state: JobsUiState, onRefresh: () -> Unit) {
    when {
        state.isLoading -> LoadingCards(count = 3)
        state.error != null -> EmptyCard(
            Icons.Filled.Warning,
            stringResource(R.string.jobs_load_failed),
            stringResource(nothingSavedText(state.error)),
            actionLabel = stringResource(R.string.retry),
            onAction = onRefresh,
        )
        else -> EmptyCard(
            ImageVector.vectorResource(R.drawable.ic_briefcase),
            stringResource(R.string.jobs_none_title),
            stringResource(R.string.jobs_none_message),
        )
    }
}

/** With nothing on the phone, "showing what was saved" would be untrue. */
@StringRes
internal fun nothingSavedText(@StringRes error: Int?): Int =
    if (error == null || error == R.string.error_network) R.string.error_network_action else error

/**
 * A job in a list (Jobs, Home): what and how much on top, then when, where and how many places.
 * [status] is the worker's own application, or how a poster's job stands; [applicants] are those a poster
 * still has to answer. No images in list rows (performance-budget): the disc is an icon.
 */
@Composable
internal fun JobCard(
    row: JobRow,
    now: Instant,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    status: JobStatus? = row.applicationStatus?.let { JobProgress.applicationStatus(it) },
    applicants: Int = 0,
) {
    WerkCard(modifier, onClick = onClick) {
        if (isLargeText()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                CategoryDisc(row.category, fill = Page)
                TitleAndPay(row)
            }
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                CategoryDisc(row.category, fill = Page)
                TitleAndPay(row, Modifier.weight(1f))
            }
        }
        JobFacts(row, now)
        if (status != null || applicants > 0 || row.verified) {
            if (isLargeText()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { Badges(status, applicants, row.verified) }
            } else {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) { Badges(status, applicants, row.verified) }
            }
        }
    }
}

/** Laid out by the row or column around it. */
@Composable
private fun Badges(status: JobStatus?, applicants: Int, verified: Boolean) {
    if (status != null) StatusChip(status)
    if (applicants > 0) {
        StatusChip(
            pluralStringResource(R.plurals.applicants_count, applicants, applicants),
            ImageVector.vectorResource(R.drawable.ic_person),
            StatusTone.Pending,
        )
    }
    if (verified) VerifiedBadge()
}

@Composable
private fun TitleAndPay(row: JobRow, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(row.title, style = MaterialTheme.typography.titleMedium, color = Ink)
        PayLine(row.payPesewas, row.payUnit)
    }
}

@Composable
private fun JobFacts(row: JobRow, now: Instant) {
    val startsAt = instantOrNull(row.startsAt)
    val day = startsAt?.let { dayText(it, now) } ?: row.startsAt
    val clock = startsAt?.let { formatClock(it) }
    val whenLabel = stringResource(R.string.job_when)
    val whereLabel = stringResource(R.string.job_where)
    val placesLabel = stringResource(R.string.jobs_places_left)
    val places = placesText(row.slotsRemaining, row.slots)
    if (isLargeText()) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            LabeledColumn(whenLabel, day, detail = clock)
            LabeledColumn(whereLabel, row.area)
            LabeledColumn(placesLabel, places)
        }
    } else {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            LabeledColumn(whenLabel, day, Modifier.weight(1f), detail = clock)
            LabeledColumn(whereLabel, row.area, Modifier.weight(1f))
            LabeledColumn(placesLabel, places, Modifier.weight(1f))
        }
    }
}

/** "2 of 3", or only "2" until the job's detail has said how many there are. */
@Composable
internal fun placesText(left: Int, total: Int?): String =
    if (total == null) left.toString() else stringResource(R.string.jobs_places_of, left, total)

/** Where cards will be. Still: the pull-to-refresh spinner above them does the moving. */
@Composable
internal fun LoadingCards(count: Int, modifier: Modifier = Modifier) {
    val label = stringResource(R.string.loading)
    Column(
        modifier.clearAndSetSemantics { contentDescription = label },
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        repeat(count) {
            WerkCard {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(Modifier.size(46.dp).background(Line, CircleShape))
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(Modifier.width(160.dp).height(14.dp).background(Line, CircleShape))
                        Box(Modifier.width(96.dp).height(12.dp).background(Line, CircleShape))
                    }
                }
                Box(Modifier.fillMaxWidth().height(32.dp).background(Line, MaterialTheme.shapes.extraSmall))
            }
        }
    }
}

private val sample = listOf(
    JobRow(
        "1", "Weekend waiter", 8000, "shift", "Adum", "2026-12-12T08:00:00Z", verified = true, applied = false,
        category = "hospitality", slotsRemaining = 2, slots = 3,
    ),
    JobRow(
        "2", "Stock count helper for a large market store", 1500, "hour", "Kejetia", "2026-12-13T09:00:00Z",
        verified = true, applied = true, category = "stocktaking", slotsRemaining = 1, applicationStatus = AppStatus.PENDING_SYNC,
    ),
)

private val sampleNow = Instant.parse("2026-12-12T06:00:00Z")

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun JobsDataPreview() = WerkTheme { JobsScreen(JobsUiState(jobs = sample, now = sampleNow), {}, {}) }

@Preview(showBackground = true, widthDp = 360, fontScale = 2f)
@Composable
private fun JobsLargeTextPreview() = WerkTheme { JobsScreen(JobsUiState(jobs = sample, now = sampleNow), {}, {}) }

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun JobsOfflinePreview() = WerkTheme {
    JobsScreen(JobsUiState(jobs = sample, isOffline = true, lastUpdated = 1_765_000_000_000, now = sampleNow), {}, {})
}

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun JobsLoadingPreview() = WerkTheme { JobsScreen(JobsUiState(isLoading = true), {}, {}) }

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun JobsErrorPreview() = WerkTheme { JobsScreen(JobsUiState(error = R.string.error_network), {}, {}) }

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun JobsEmptyPreview() = WerkTheme { JobsScreen(JobsUiState(), {}, {}) }

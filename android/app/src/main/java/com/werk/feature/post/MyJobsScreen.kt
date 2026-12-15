package com.werk.feature.post

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import androidx.compose.foundation.shape.CircleShape
import com.werk.core.database.JobEntity
import com.werk.core.database.PosterJobRow
import com.werk.core.ui.CenteredMessage
import com.werk.core.ui.Loading
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.formatWhen
import com.werk.core.ui.payText
import com.werk.core.ui.theme.WerkTheme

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
            state.error?.let {
                Text(stringResource(it), Modifier.padding(16.dp, 8.dp), color = MaterialTheme.colorScheme.error)
            }
            when {
                state.isLoading -> Loading()
                state.jobs.isEmpty() -> CenteredMessage(stringResource(R.string.my_jobs_empty), stringResource(R.string.post_title), onPost)
                else -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 96.dp)) {
                    items(state.jobs, key = { it.job.id }) { row ->
                        JobRow(row) { onOpen(row.job.id) }
                        HorizontalDivider()
                    }
                }
            }
        }
        ExtendedFloatingActionButton(
            onClick = onPost,
            icon = { Icon(Icons.Filled.Add, contentDescription = null) },
            text = { Text(stringResource(R.string.post_title)) },
            shape = CircleShape,
            modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp),
        )
    }
}

@Composable
private fun JobRow(row: PosterJobRow, onClick: () -> Unit) {
    val j = row.job
    Column(
        Modifier.fillMaxWidth().heightIn(min = 72.dp).clickable(onClick = onClick)
            .semantics(mergeDescendants = true) {}.padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(j.title, style = MaterialTheme.typography.titleMedium)
        Text(payText(j.payAmountPesewas, j.payUnit), color = MaterialTheme.colorScheme.primary)
        Text("${j.area} · ${formatWhen(j.startsAt)}")
        Text(
            listOf(
                pluralStringResource(R.plurals.applicants_waiting, row.pendingApplicants, row.pendingApplicants),
                pluralStringResource(R.plurals.slots_left, j.slotsRemaining, j.slotsRemaining),
                stringResource(jobStatusLabel(j.status)),
            ).joinToString(" · "),
            style = MaterialTheme.typography.labelLarge,
        )
    }
}

fun jobStatusLabel(status: String) = when (status) {
    "filled" -> R.string.job_status_filled
    "in_progress" -> R.string.job_status_in_progress
    "completed" -> R.string.job_status_completed
    "cancelled" -> R.string.job_status_cancelled
    else -> R.string.job_status_open
}

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun MyJobsPreview() = WerkTheme {
    MyJobsScreen(
        MyJobsUiState(
            jobs = listOf(
                PosterJobRow(
                    JobEntity("1", "Weekend waiter", "hospitality", 8050, "shift", "Adum", "2026-12-12T08:00:00Z", 2, false, "J4821"),
                    3,
                ),
            ),
            isLoading = false,
        ),
        {}, {}, {},
    )
}

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun MyJobsEmptyPreview() = WerkTheme { MyJobsScreen(MyJobsUiState(isLoading = false, isOffline = true), {}, {}, {}) }

package com.werk.feature.jobs

import androidx.compose.foundation.clickable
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
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import androidx.compose.material.icons.filled.CheckCircle
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.StatusLine
import com.werk.core.ui.CenteredMessage
import com.werk.core.ui.Loading
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.VerifiedBadge
import com.werk.core.ui.formatWhen
import com.werk.core.ui.payText
import com.werk.core.ui.paySpoken
import com.werk.core.ui.theme.WerkTheme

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
            isRefreshing = state.isLoading && state.jobs.isNotEmpty(),
            onRefresh = onRefresh,
            modifier = Modifier.fillMaxSize(),
        ) {
            when {
                state.jobs.isEmpty() && state.isLoading -> Loading()
                state.jobs.isEmpty() && state.error != null ->
                    CenteredMessage(stringResource(state.error), stringResource(R.string.retry), onRefresh)
                state.jobs.isEmpty() -> CenteredMessage(stringResource(R.string.jobs_empty))
                else -> LazyColumn(Modifier.fillMaxSize()) {
                    items(state.jobs, key = { it.id }) { row ->
                        JobRowItem(row, onClick = { onOpen(row.id) })
                        HorizontalDivider()
                    }
                }
            }
        }
    }
}

/** title · pay · area · date · Verified. No images in list rows (performance-budget). */
@Composable
private fun JobRowItem(row: JobRow, onClick: () -> Unit) {
    val pay = payText(row.payPesewas, row.payUnit)
    val spoken = paySpoken(row.payPesewas, row.payUnit)
    val whenText = formatWhen(row.startsAt)
    val appliedText = stringResource(R.string.row_applied)
    val verifiedText = stringResource(R.string.verified_cd)
    val summary = listOfNotNull(
        row.title, spoken, row.area, whenText,
        verifiedText.takeIf { row.verified }, appliedText.takeIf { row.applied },
    ).joinToString(", ")
    Column(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 72.dp)
            .clickable(onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = summary }
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                row.title,
                style = MaterialTheme.typography.titleMedium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (row.applied) {
                StatusLine(Icons.Filled.CheckCircle, appliedText, WerkColors.info, Modifier.padding(start = 8.dp))
            }
        }
        Text(pay, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.primary)
        Text("${row.area} · $whenText", style = MaterialTheme.typography.bodyMedium)
        if (row.verified) VerifiedBadge()
    }
}

private val sample = listOf(
    JobRow("1", "Weekend waiter", 8000, "shift", "Adum", "2026-12-12T08:00:00Z", verified = true, applied = false),
    JobRow("2", "Stock count helper", 1500, "hour", "Kejetia", "2026-12-13T09:00:00Z", verified = false, applied = true),
)

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun JobsDataPreview() = WerkTheme { JobsScreen(JobsUiState(jobs = sample), {}, {}) }

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun JobsOfflinePreview() = WerkTheme {
    JobsScreen(JobsUiState(jobs = sample, isOffline = true, lastUpdated = 1_765_000_000_000), {}, {})
}

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun JobsLoadingPreview() = WerkTheme { JobsScreen(JobsUiState(isLoading = true), {}, {}) }

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun JobsErrorPreview() = WerkTheme { JobsScreen(JobsUiState(error = R.string.error_network), {}, {}) }

@Preview(showBackground = true, backgroundColor = 0xFF060708)
@Composable
private fun JobsEmptyPreview() = WerkTheme { JobsScreen(JobsUiState(), {}, {}) }

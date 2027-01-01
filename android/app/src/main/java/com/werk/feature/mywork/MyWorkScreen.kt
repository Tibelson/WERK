package com.werk.feature.mywork

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.database.AgreementEntity
import com.werk.core.database.AppStatus
import com.werk.core.database.ApplicationEntity
import com.werk.core.database.ApplicationWithJob
import com.werk.core.database.OpStatus
import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import com.werk.core.ui.EmptyCard
import com.werk.core.ui.JobProgress
import com.werk.core.ui.Loading
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.PayLine
import com.werk.core.ui.SegmentPills
import com.werk.core.ui.StatusLine
import com.werk.core.ui.StepTracker
import com.werk.core.ui.WerkCard
import com.werk.core.ui.dayText
import com.werk.core.ui.formatClock
import com.werk.core.ui.instantOrNull
import com.werk.core.ui.navBarSpace
import com.werk.core.ui.reasonText
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.WerkOutlinedButton
import com.werk.core.ui.theme.WerkTheme
import java.time.Instant

data class MyWorkActions(
    val onOpenJob: (String) -> Unit = {},
    val onRefresh: () -> Unit = {},
    val onConfirmDone: (String) -> Unit = {},
    val onRecordPaid: (String, String) -> Unit = { _, _ -> },
    val onReport: (String, String, String?) -> Unit = { _, _, _ -> },
    val onDismiss: (String) -> Unit = {},
    val onRate: (String, Int, String?) -> Unit = { _, _, _ -> },
    val onCall: (String) -> Unit = {},
    val onDirections: (String) -> Unit = {},
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MyWorkScreen(state: MyWorkUiState, actions: MyWorkActions) {
    var tab by rememberSaveable { mutableIntStateOf(0) }
    val tabs = if (state.isPoster) listOf(R.string.tab_upcoming, R.string.tab_completed)
    else listOf(R.string.tab_applied, R.string.tab_upcoming, R.string.tab_completed)
    val selected = tab.coerceIn(0, tabs.lastIndex)
    val shown = tabs[selected]
    val cards = if (shown == R.string.tab_completed) state.completed else state.upcoming
    val isEmpty = if (shown == R.string.tab_applied) state.applications.isEmpty() else cards.isEmpty()
    // An accepted application tells its agreement's story.
    val agreements = remember(state.upcoming, state.completed) {
        (state.upcoming + state.completed).associateBy { it.agreement.id }
    }
    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text(stringResource(if (state.isPoster) R.string.nav_agreements else R.string.my_work_title)) },
            actions = {
                IconButton(onClick = actions.onRefresh) {
                    Icon(Icons.Filled.Refresh, contentDescription = stringResource(R.string.refresh))
                }
            },
        )
        if (state.isOffline) OfflineBanner(state.lastUpdated)
        LazyColumn(
            Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(16.dp),
            contentPadding = PaddingValues(start = 16.dp, top = 8.dp, end = 16.dp, bottom = navBarSpace()),
        ) {
            // Scrolls with the cards: stacked at 200% text it would take half the screen.
            item(key = "segments") {
                SegmentPills(tabs.map { stringResource(it) }, selectedIndex = selected, onSelect = { tab = it })
            }
            if (state.isLoading) {
                item(key = "loading") { StillLoading(onRetry = null) }
            } else if (isEmpty) {
                item(key = "empty") { NothingHere(shown, state, actions.onRefresh) }
            } else if (shown == R.string.tab_applied) {
                items(state.applications, key = { it.application.id }) { item ->
                    ApplicationCardView(
                        item,
                        agreement = item.application.agreementId?.let { agreements[it] },
                        now = state.now,
                        onClick = { actions.onOpenJob(item.application.jobId) },
                    )
                }
            } else {
                items(cards, key = { it.agreement.id }) { card -> AgreementCardView(card, state.isPoster, state.now, actions) }
            }
        }
    }
}

/** Says a segment is empty only when that is known. Before the first load it says it is loading, or can't. */
@Composable
private fun NothingHere(shown: Int, state: MyWorkUiState, onRetry: () -> Unit) {
    when {
        !state.hasSynced && state.isOffline -> EmptyCard(
            Icons.Filled.Warning,
            stringResource(R.string.mywork_load_failed_title),
            stringResource(R.string.mywork_load_failed),
            actionLabel = stringResource(R.string.retry),
            onAction = onRetry,
        )
        !state.hasSynced -> StillLoading(onRetry)
        shown == R.string.tab_applied -> EmptyCard(
            ImageVector.vectorResource(R.drawable.ic_checklist),
            stringResource(R.string.mywork_empty_applied_title),
            stringResource(R.string.mywork_empty_applied),
        )
        shown == R.string.tab_upcoming -> EmptyCard(
            Icons.Filled.DateRange,
            stringResource(R.string.mywork_empty_upcoming_title),
            stringResource(if (state.isPoster) R.string.home_no_current_poster else R.string.mywork_empty_upcoming),
        )
        else -> EmptyCard(
            Icons.Filled.CheckCircle,
            stringResource(R.string.mywork_empty_completed_title),
            stringResource(R.string.mywork_empty_completed),
        )
    }
}

/** With [onRetry] for a first sync that may be failing: the sync worker retries, but doesn't say so. */
@Composable
private fun StillLoading(onRetry: (() -> Unit)?) {
    Column(
        Modifier.fillMaxWidth().padding(vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(24.dp),
    ) {
        Loading()
        if (onRetry != null) WerkOutlinedButton(onClick = onRetry) { Text(stringResource(R.string.retry)) }
    }
}

/** One application; the whole card opens the job. [agreement] is set once accepted and synced. */
@Composable
private fun ApplicationCardView(item: ApplicationWithJob, agreement: AgreementCard?, now: Instant, onClick: () -> Unit) {
    val application = item.application
    val status = if (agreement != null) {
        JobProgress.status(agreement.agreement, isWorker = true, now = now, pending = agreement.pendingTypes)
    } else {
        JobProgress.applicationStatus(application.status)
    }
    val starts = instantOrNull(item.jobStartsAt)
    val time = if (starts != null) "${dayText(starts, now)}, ${formatClock(starts)}" else null
    val placeAndTime = listOfNotNull(item.jobArea?.takeIf { it.isNotBlank() }, time).joinToString(" · ")
    val pay = item.jobPayPesewas
    val unit = item.jobPayUnit
    WerkCard(onClick = onClick) {
        CardHeader(status) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                CardTitle(item.jobTitle)
                if (placeAndTime.isNotEmpty()) Text(placeAndTime, style = MaterialTheme.typography.bodyMedium, color = Muted)
                if (pay != null && unit != null) PayLine(pay, unit)
            }
        }
        StepTracker(JobProgress.steps(application, agreement?.agreement))
        if (application.status == AppStatus.FAILED) {
            StatusLine(Icons.Filled.Warning, reasonText(application.syncError), WerkColors.danger)
        }
    }
}

// Previews

private val previewNow = Instant.parse("2026-12-12T18:00:00Z")

private val previewAgreement = AgreementEntity(
    id = "g1", jobId = "1", workerId = "w", posterId = "p", jobTitle = "Weekend waiter", shortCode = "J4821",
    payAmountPesewas = 8000, payUnit = "shift", startsAt = "2026-12-12T08:00:00Z", durationMinutes = 480,
    locationText = "Adum — behind Adum post office", contactPhone = "+233241234567", acceptedAt = "2026-12-08T16:42:00Z",
)

private fun previewApplication(id: String, status: String, syncError: String? = null) = ApplicationWithJob(
    ApplicationEntity(id, "1", "w", status, createdAt = "2026-12-08T09:30:00Z", syncError = syncError),
    "Weekend waiter", 8000, "shift", "Adum", "2026-12-13T08:00:00Z",
)

@Composable
private fun AppliedSample() = WerkTheme {
    MyWorkScreen(
        MyWorkUiState(
            applications = listOf(
                previewApplication("a", AppStatus.PENDING_SYNC),
                previewApplication("b", AppStatus.PENDING),
                previewApplication("c", AppStatus.FAILED, syncError = "JOB_FILLED"),
            ),
            isLoading = false, isOffline = true, now = previewNow, hasSynced = true,
        ),
        MyWorkActions(),
    )
}

@Composable
private fun AgreementSample(isPoster: Boolean) = WerkTheme {
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        AgreementCardView(AgreementCard(previewAgreement), isPoster, previewNow, MyWorkActions())
        AgreementCardView(
            AgreementCard(
                previewAgreement.copy(hasOpenReport = true),
                pending = listOf(OutboxOp("o", OpType.PAID, "g1", "{}", 0)),
                rejected = listOf(OutboxOp("r", OpType.COMPLETE, "g1", "{}", 0, status = OpStatus.REJECTED, reason = "REPORT_OPEN")),
            ),
            isPoster, previewNow, MyWorkActions(),
        )
    }
}

@Preview(showBackground = true, widthDp = 360, heightDp = 800)
@Composable
private fun AppliedPreview() = AppliedSample()

@Preview(showBackground = true, widthDp = 360, heightDp = 1600, fontScale = 2f)
@Composable
private fun AppliedLargeTextPreview() = AppliedSample()

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun WorkerCardPreview() = AgreementSample(isPoster = false)

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun PosterCardPreview() = AgreementSample(isPoster = true)

@Preview(showBackground = true, widthDp = 360, fontScale = 2f)
@Composable
private fun PosterCardLargeTextPreview() = AgreementSample(isPoster = true)

@Preview(showBackground = true, widthDp = 360, heightDp = 640)
@Composable
private fun EmptyPreview() = WerkTheme { MyWorkScreen(MyWorkUiState(isLoading = false, hasSynced = true), MyWorkActions()) }

@Preview(showBackground = true, widthDp = 360, heightDp = 640)
@Composable
private fun LoadFailedPreview() = WerkTheme { MyWorkScreen(MyWorkUiState(isLoading = false, isOffline = true), MyWorkActions()) }

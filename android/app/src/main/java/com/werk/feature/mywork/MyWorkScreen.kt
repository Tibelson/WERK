package com.werk.feature.mywork

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.outlined.Star
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.PrimaryScrollableTabRow
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.foundation.layout.Row
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.database.AgreementEntity
import com.werk.core.database.AppStatus
import com.werk.core.database.ApplicationEntity
import com.werk.core.database.ApplicationWithJob
import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import com.werk.core.ui.ApplicationStatusLabel
import com.werk.core.ui.CenteredMessage
import com.werk.core.ui.Loading
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.StatusLine
import com.werk.core.ui.formatWhen
import com.werk.core.ui.payText
import com.werk.core.ui.paySpoken
import com.werk.core.ui.reasonText
import com.werk.core.ui.theme.Brand500
import com.werk.core.ui.theme.Danger700
import com.werk.core.ui.theme.Warn700
import com.werk.core.ui.theme.WerkTheme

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
        // Scrollable so labels never break mid-word at 200% font scale.
        val tabs = if (state.isPoster) listOf(R.string.tab_upcoming, R.string.tab_completed)
        else listOf(R.string.tab_applied, R.string.tab_upcoming, R.string.tab_completed)
        if (tab >= tabs.size) tab = 0
        PrimaryScrollableTabRow(selectedTabIndex = tab, edgePadding = 0.dp) {
            tabs.forEachIndexed { i, label ->
                Tab(selected = tab == i, onClick = { tab = i }, text = { Text(stringResource(label), maxLines = 1, softWrap = false) })
            }
        }
        if (state.isLoading) return@Column Loading()
        when (tabs[tab]) {
            R.string.tab_applied -> if (state.applications.isEmpty()) {
                CenteredMessage(stringResource(R.string.empty_applied))
            } else {
                LazyColumn(Modifier.fillMaxSize()) {
                    items(state.applications, key = { it.application.id }) {
                        ApplicationRow(it, onClick = { actions.onOpenJob(it.application.jobId) })
                        HorizontalDivider()
                    }
                }
            }
            R.string.tab_upcoming -> AgreementList(state.upcoming, R.string.empty_upcoming, actions, state.isPoster)
            else -> AgreementList(state.completed, R.string.empty_completed, actions, state.isPoster)
        }
    }
}

@Composable
private fun ApplicationRow(item: ApplicationWithJob, onClick: () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 72.dp)
            .clickable(onClick = onClick)
            .semantics(mergeDescendants = true) {}
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(item.jobTitle ?: "—", style = MaterialTheme.typography.titleMedium)
        if (item.jobPayPesewas != null && item.jobPayUnit != null) {
            val spoken = paySpoken(item.jobPayPesewas, item.jobPayUnit)
            Text(
                payText(item.jobPayPesewas, item.jobPayUnit),
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.semantics { contentDescription = spoken },
            )
        }
        item.jobStartsAt?.let { Text("${item.jobArea.orEmpty()} · ${formatWhen(it)}") }
        ApplicationStatusLabel(item.application.status)
        if (item.application.status == AppStatus.FAILED) Text(reasonText(item.application.syncError))
    }
}

@Composable
private fun AgreementList(cards: List<AgreementCard>, emptyText: Int, actions: MyWorkActions, isPoster: Boolean) {
    if (cards.isEmpty()) return CenteredMessage(stringResource(emptyText))
    LazyColumn(
        Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
    ) {
        items(cards, key = { it.agreement.id }) {
            if (isPoster) PosterAgreementCardView(it, actions) else AgreementCardView(it, actions)
        }
    }
}

@Composable
private fun opName(type: String) = stringResource(
    when (type) {
        OpType.COMPLETE -> R.string.op_name_complete
        OpType.PAID -> R.string.op_name_paid
        OpType.REPORT -> R.string.op_name_report
        OpType.RATE -> R.string.op_name_rate
        else -> R.string.op_name_apply
    },
)

@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun AgreementCardView(card: AgreementCard, actions: MyWorkActions) {
    val a = card.agreement
    var reporting by remember { mutableStateOf(false) }
    var rating by remember { mutableStateOf(false) }
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(a.jobTitle ?: "—", style = MaterialTheme.typography.titleMedium)
            val spoken = paySpoken(a.payAmountPesewas, a.payUnit)
            Text(
                payText(a.payAmountPesewas, a.payUnit),
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.semantics { contentDescription = spoken },
            )
            Text(formatWhen(a.startsAt))
            a.locationText?.let { Text(it) }

            // Completion state, always icon + words.
            if (a.hasOpenReport) StatusLine(Icons.Filled.Warning, stringResource(R.string.report_open), Warn700)
            if (a.workerConfirmedAt != null) {
                StatusLine(Icons.Filled.CheckCircle, stringResource(R.string.confirmed_done), Brand500)
                if (a.posterConfirmedAt == null) StatusLine(Icons.Filled.Info, stringResource(R.string.waiting_poster), MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (a.posterConfirmedAt != null) StatusLine(Icons.Filled.CheckCircle, stringResource(R.string.poster_confirmed), Brand500)
            if (a.posterMarkedPaidAt != null) StatusLine(Icons.Filled.Info, stringResource(R.string.poster_marked_paid), MaterialTheme.colorScheme.primary)
            if (a.workerConfirmedPaidAt != null) StatusLine(Icons.Filled.CheckCircle, stringResource(R.string.paid_confirmed), Brand500)

            for (op in card.pending) {
                StatusLine(Icons.Filled.Refresh, stringResource(R.string.op_pending, opName(op.type)), Warn700)
            }
            for (op in card.rejected) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    StatusLine(
                        Icons.Filled.Warning,
                        stringResource(R.string.op_rejected, opName(op.type), reasonText(op.reason)),
                        Danger700,
                        Modifier.weight(1f),
                    )
                    TextButton(onClick = { actions.onDismiss(op.id) }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.dismiss))
                    }
                }
            }

            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                a.contactPhone?.let { phone ->
                    OutlinedButton(onClick = { actions.onCall(phone) }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.call_poster))
                    }
                }
                a.locationText?.let { loc ->
                    OutlinedButton(onClick = { actions.onDirections(loc) }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.location))
                    }
                }
                if (!a.isComplete && a.workerConfirmedAt == null && !a.hasOpenReport && !card.isPending(OpType.COMPLETE)) {
                    Button(onClick = { actions.onConfirmDone(a.id) }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.confirm_done))
                    }
                }
                if (a.workerConfirmedPaidAt == null && a.workerConfirmedAt != null && !card.isPending(OpType.PAID)) {
                    Button(onClick = { actions.onRecordPaid(a.id, "confirmed_received") }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.got_paid))
                    }
                    OutlinedButton(onClick = { actions.onRecordPaid(a.id, "not_received") }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.not_paid))
                    }
                }
                if (card.showRate) {
                    Button(onClick = { rating = true }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.rate))
                    }
                }
                if (!a.hasOpenReport && !card.isPending(OpType.REPORT)) {
                    TextButton(onClick = { reporting = true }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.report_problem))
                    }
                }
            }
        }
    }
    if (rating) {
        RateDialog(
            onDismiss = { rating = false },
            onSend = { stars, comment -> rating = false; actions.onRate(a.id, stars, comment) },
        )
    }
    if (reporting) {
        ReportDialog(
            onDismiss = { reporting = false },
            onSend = { type, details -> reporting = false; actions.onReport(a.id, type, details) },
        )
    }
}

/** The poster's view of the same agreement: confirm done, mark paid, rate, report. */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun PosterAgreementCardView(card: AgreementCard, actions: MyWorkActions) {
    val a = card.agreement
    var reporting by remember { mutableStateOf(false) }
    var rating by remember { mutableStateOf(false) }
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(a.jobTitle ?: "—", style = MaterialTheme.typography.titleMedium)
            val spoken = paySpoken(a.payAmountPesewas, a.payUnit)
            Text(
                payText(a.payAmountPesewas, a.payUnit),
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.semantics { contentDescription = spoken },
            )
            Text(formatWhen(a.startsAt))
            a.locationText?.let { Text(it) }

            if (a.hasOpenReport) StatusLine(Icons.Filled.Warning, stringResource(R.string.report_open), Warn700)
            if (a.workerConfirmedAt != null) StatusLine(Icons.Filled.CheckCircle, stringResource(R.string.worker_confirmed), Brand500)
            if (a.posterConfirmedAt != null) {
                StatusLine(Icons.Filled.CheckCircle, stringResource(R.string.confirmed_done), Brand500)
                if (a.workerConfirmedAt == null) StatusLine(Icons.Filled.Info, stringResource(R.string.waiting_worker), MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (a.posterMarkedPaidAt != null) StatusLine(Icons.Filled.CheckCircle, stringResource(R.string.you_marked_paid), Brand500)
            if (a.workerConfirmedPaidAt != null) StatusLine(Icons.Filled.CheckCircle, stringResource(R.string.worker_confirmed_paid), Brand500)

            for (op in card.pending) StatusLine(Icons.Filled.Refresh, stringResource(R.string.op_pending, opName(op.type)), Warn700)
            for (op in card.rejected) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    StatusLine(Icons.Filled.Warning, stringResource(R.string.op_rejected, opName(op.type), reasonText(op.reason)), Danger700, Modifier.weight(1f))
                    TextButton(onClick = { actions.onDismiss(op.id) }, modifier = Modifier.heightIn(min = 48.dp)) { Text(stringResource(R.string.dismiss)) }
                }
            }

            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                a.contactPhone?.let { phone ->
                    OutlinedButton(onClick = { actions.onCall(phone) }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.call_worker))
                    }
                }
                if (a.posterConfirmedAt == null && !a.hasOpenReport && !card.isPending(OpType.COMPLETE)) {
                    Button(onClick = { actions.onConfirmDone(a.id) }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.confirm_done))
                    }
                }
                if (a.posterMarkedPaidAt == null && !card.isPending(OpType.PAID)) {
                    OutlinedButton(onClick = { actions.onRecordPaid(a.id, "marked_paid") }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.mark_paid))
                    }
                }
                if (card.showRate) {
                    Button(onClick = { rating = true }, modifier = Modifier.heightIn(min = 48.dp)) { Text(stringResource(R.string.rate)) }
                }
                if (!a.hasOpenReport && !card.isPending(OpType.REPORT)) {
                    TextButton(onClick = { reporting = true }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text(stringResource(R.string.report_problem))
                    }
                }
            }
        }
    }
    if (rating) RateDialog(onDismiss = { rating = false }, onSend = { s, c -> rating = false; actions.onRate(a.id, s, c) })
    if (reporting) {
        ReportDialog(
            onDismiss = { reporting = false },
            onSend = { type, details -> reporting = false; actions.onReport(a.id, type, details) },
            isPoster = true,
        )
    }
}

@Composable
private fun ReportDialog(onDismiss: () -> Unit, onSend: (String, String?) -> Unit, isPoster: Boolean = false) {
    val types = listOf(
        "no_show" to if (isPoster) R.string.report_no_show_worker else R.string.report_no_show,
        "not_paid" to if (isPoster) R.string.report_not_paid_worker else R.string.report_not_paid,
        "unsafe" to R.string.report_unsafe,
        "other" to R.string.report_other,
    )
    var selected by rememberSaveable { mutableStateOf(if (isPoster) "no_show" else "not_paid") }
    var details by rememberSaveable { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.report_title)) },
        text = {
            Column(Modifier.selectableGroup()) {
                types.forEach { (value, label) ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .selectable(selected = selected == value, role = Role.RadioButton, onClick = { selected = value }),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(selected = selected == value, onClick = null)
                        Text(stringResource(label), Modifier.padding(start = 8.dp))
                    }
                }
                OutlinedTextField(
                    value = details,
                    onValueChange = { details = it.take(2000) },
                    label = { Text(stringResource(R.string.report_details)) },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = { TextButton(onClick = { onSend(selected, details) }) { Text(stringResource(R.string.report_send)) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.cancel)) } },
    )
}

@Composable
private fun RateDialog(onDismiss: () -> Unit, onSend: (Int, String?) -> Unit) {
    var stars by rememberSaveable { mutableIntStateOf(0) }
    var comment by rememberSaveable { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.rate_title)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(Modifier.selectableGroup()) {
                    for (n in 1..5) {
                        val cd = pluralStringResource(R.plurals.rate_stars_cd, n, n)
                        IconButton(
                            onClick = { stars = n },
                            modifier = Modifier.selectable(selected = stars == n, role = Role.RadioButton, onClick = { stars = n })
                                .semantics { contentDescription = cd },
                        ) {
                            Icon(
                                if (n <= stars) Icons.Filled.Star else Icons.Outlined.Star,
                                contentDescription = null,
                                tint = if (n <= stars) Warn700 else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
                if (stars > 0) Text(pluralStringResource(R.plurals.rate_stars_cd, stars, stars))
                OutlinedTextField(
                    value = comment,
                    onValueChange = { comment = it.take(500) },
                    label = { Text(stringResource(R.string.rate_comment)) },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            TextButton(onClick = { onSend(stars, comment) }, enabled = stars > 0) { Text(stringResource(R.string.rate_send)) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.cancel)) } },
    )
}

private val previewAgreement = AgreementEntity(
    id = "g1", jobId = "1", workerId = "w", posterId = "p", jobTitle = "Weekend waiter", shortCode = "J4821",
    payAmountPesewas = 8000, payUnit = "shift", startsAt = "2026-12-12T08:00:00Z", durationMinutes = 480,
    locationText = "Adum — behind Adum post office", contactPhone = "+233241234567", acceptedAt = "2026-12-08T16:42:00Z",
)

@Preview(showBackground = true)
@Composable
private fun MyWorkAppliedPreview() = WerkTheme {
    MyWorkScreen(
        MyWorkUiState(
            applications = listOf(
                ApplicationWithJob(ApplicationEntity("a", "1", "w", AppStatus.PENDING_SYNC, createdAt = ""), "Weekend waiter", 8000, "shift", "Adum", "2026-12-12T08:00:00Z"),
            ),
            isLoading = false,
        ),
        MyWorkActions(),
    )
}

@Preview(showBackground = true)
@Composable
private fun AgreementCardPreview() = WerkTheme {
    AgreementCardView(
        AgreementCard(previewAgreement, pending = listOf(OutboxOp("o", OpType.COMPLETE, "g1", "{}", 0))),
        MyWorkActions(),
    )
}

@Preview(showBackground = true)
@Composable
private fun MyWorkEmptyPreview() = WerkTheme { MyWorkScreen(MyWorkUiState(isLoading = false), MyWorkActions()) }

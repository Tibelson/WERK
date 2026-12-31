package com.werk.feature.mywork

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.database.AgreementEntity
import com.werk.core.database.OpType
import com.werk.core.ui.ContactCard
import com.werk.core.ui.JobProgress
import com.werk.core.ui.JobStatus
import com.werk.core.ui.LabeledColumn
import com.werk.core.ui.NextAction
import com.werk.core.ui.PayLine
import com.werk.core.ui.SideBySide
import com.werk.core.ui.StatusChip
import com.werk.core.ui.StatusLine
import com.werk.core.ui.StepTracker
import com.werk.core.ui.WerkCard
import com.werk.core.ui.dayText
import com.werk.core.ui.formatClock
import com.werk.core.ui.instantOrNull
import com.werk.core.ui.reasonText
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.WerkOutlinedButton
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.ui.theme.isLargeText
import java.time.Instant

/** An accepted job from either side: where it stands, the agreed terms, the other person, then what to do. */
@Composable
internal fun AgreementCardView(card: AgreementCard, isPoster: Boolean, now: Instant, actions: MyWorkActions) {
    val a = card.agreement
    var reporting by remember { mutableStateOf(false) }
    var rating by remember { mutableStateOf(false) }
    val status = JobProgress.status(a, isWorker = !isPoster, now = now, pending = card.pendingTypes)
    val code = a.shortCode
    WerkCard {
        if (code != null) {
            CardHeader(status) { LabeledColumn(stringResource(R.string.mywork_job_code), code) }
            Work(a)
        } else {
            CardHeader(status) { Work(a) }
        }
        StepTracker(JobProgress.steps(a, isWorker = !isPoster))
        Notes(card, actions.onDismiss)
        WhenAndWhere(a, now)
        a.locationText?.takeIf { !isPoster }?.let { place ->
            WerkOutlinedButton(onClick = { actions.onDirections(place) }, modifier = Modifier.fillMaxWidth()) {
                Icon(Icons.Filled.LocationOn, contentDescription = null, modifier = Modifier.padding(end = 8.dp).size(18.dp))
                Text(stringResource(R.string.mywork_directions))
            }
        }
        // Only once the server has released the number: without it there is nothing to show about the person.
        a.contactPhone?.let { phone ->
            val who = stringResource(if (isPoster) R.string.role_worker else R.string.role_poster)
            ContactCard(name = null, fallback = who, role = who, onCall = { actions.onCall(phone) })
        }
        CardActions(card, isPoster, actions, onRate = { rating = true }, onReport = { reporting = true })
    }
    if (rating) {
        RateDialog(
            onDismiss = { rating = false },
            onSend = { stars, comment -> rating = false; actions.onRate(a.id, stars, comment) },
        )
    }
    if (reporting) {
        ReportDialog(
            isPoster = isPoster,
            onDismiss = { reporting = false },
            onSend = { type, details -> reporting = false; actions.onReport(a.id, type, details) },
        )
    }
}

/** What the card is about, with its status on the right, or below when they don't both fit on the line. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun CardHeader(status: JobStatus, start: @Composable () -> Unit) {
    FlowRow(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(Modifier.padding(end = 12.dp)) { start() }
        StatusChip(status)
    }
}

@Composable
internal fun CardTitle(title: String?) {
    Text(
        title ?: stringResource(R.string.job_title),
        style = MaterialTheme.typography.titleMedium,
        color = Ink,
        modifier = Modifier.semantics { heading() },
    )
}

@Composable
private fun Work(a: AgreementEntity) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        CardTitle(a.jobTitle)
        PayLine(a.payAmountPesewas, a.payUnit)
    }
}

/** On hold, what is still on the phone, and what the server refused. */
@Composable
private fun Notes(card: AgreementCard, onDismiss: (String) -> Unit) {
    if (card.agreement.hasOpenReport) {
        StatusLine(Icons.Filled.Warning, stringResource(R.string.report_open), WerkColors.pending)
    }
    for (op in card.pending) {
        StatusLine(Icons.Filled.Refresh, stringResource(R.string.op_pending, opName(op.type)), WerkColors.pending)
    }
    for (op in card.rejected) {
        SideBySide(
            start = {
                StatusLine(
                    Icons.Filled.Warning,
                    stringResource(R.string.op_rejected, opName(op.type), reasonText(op.reason)),
                    WerkColors.danger,
                )
            },
            end = {
                TextButton(onClick = { onDismiss(op.id) }, modifier = Modifier.heightIn(min = 48.dp)) {
                    Text(stringResource(R.string.dismiss))
                }
            },
            verticalAlignment = Alignment.CenterVertically,
        )
    }
}

@Composable
private fun opName(type: String): String = stringResource(
    when (type) {
        OpType.COMPLETE -> R.string.op_name_complete
        OpType.PAID -> R.string.op_name_paid
        OpType.REPORT -> R.string.op_name_report
        OpType.RATE -> R.string.op_name_rate
        else -> R.string.op_name_apply
    },
)

@Composable
private fun WhenAndWhere(a: AgreementEntity, now: Instant) {
    if (isLargeText()) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            StartsAt(a.startsAt, now)
            Place(a.locationText)
        }
    } else {
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            StartsAt(a.startsAt, now, Modifier.weight(1f))
            Place(a.locationText, Modifier.weight(1f))
        }
    }
}

@Composable
private fun StartsAt(iso: String, now: Instant, modifier: Modifier = Modifier) {
    val at = instantOrNull(iso)
    val day = if (at != null) dayText(at, now) else iso
    LabeledColumn(stringResource(R.string.job_when), day, modifier, detail = at?.let { formatClock(it) })
}

@Composable
private fun Place(place: String?, modifier: Modifier = Modifier) {
    if (place != null) LabeledColumn(stringResource(R.string.job_where), place, modifier)
}

/** The next step in ink, anything else outlined, and reporting a problem as plain text. */
@Composable
private fun CardActions(
    card: AgreementCard,
    isPoster: Boolean,
    actions: MyWorkActions,
    onRate: () -> Unit,
    onReport: () -> Unit,
) {
    val steps = card.steps(isPoster)
    val main = steps.main
    if (main == null && steps.others.isEmpty() && !card.canReport) return
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (main != null) StepButtons(main, isMain = true, card.agreement.id, isPoster, actions, onRate)
        for (step in steps.others) StepButtons(step, isMain = false, card.agreement.id, isPoster, actions, onRate)
        if (card.canReport) {
            TextButton(
                onClick = onReport,
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                colors = ButtonDefaults.textButtonColors(contentColor = WerkColors.danger),
            ) {
                Text(stringResource(R.string.report_problem), textAlign = TextAlign.Center)
            }
        }
    }
}

@Composable
private fun StepButtons(
    step: NextAction,
    isMain: Boolean,
    agreementId: String,
    isPoster: Boolean,
    actions: MyWorkActions,
    onRate: () -> Unit,
) {
    when (step) {
        NextAction.ConfirmDone -> StepButton(stringResource(R.string.confirm_done), isMain) { actions.onConfirmDone(agreementId) }
        // WERK only records what each side says about the payment (AGENTS.md rule 6).
        NextAction.RecordPayment -> if (isPoster) {
            StepButton(stringResource(R.string.mark_paid), isMain) { actions.onRecordPaid(agreementId, "marked_paid") }
        } else {
            StepButton(stringResource(R.string.got_paid), isMain) { actions.onRecordPaid(agreementId, "confirmed_received") }
            StepButton(stringResource(R.string.not_paid), isMain = false) { actions.onRecordPaid(agreementId, "not_received") }
        }
        NextAction.Rate -> StepButton(stringResource(R.string.rate), isMain, onRate)
    }
}

@Composable
private fun StepButton(text: String, isMain: Boolean, onClick: () -> Unit) {
    if (isMain) {
        WerkPrimaryButton(text, onClick = onClick)
    } else {
        WerkOutlinedButton(onClick = onClick, modifier = Modifier.fillMaxWidth()) { Text(text, textAlign = TextAlign.Center) }
    }
}

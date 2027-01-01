package com.werk.core.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Warning
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.ui.theme.WerkColors
import com.werk.core.money.Money
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** "Last updated 10:42 · Offline". Shown on every screen while offline. */
@Composable
fun OfflineBanner(lastUpdatedMillis: Long?, modifier: Modifier = Modifier) {
    val text = if (lastUpdatedMillis == null) {
        stringResource(R.string.offline_banner_never)
    } else {
        stringResource(R.string.offline_banner, formatClock(lastUpdatedMillis))
    }
    Row(
        modifier
            .fillMaxWidth()
            .background(WerkColors.pendingSoft)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Filled.Warning, contentDescription = null, tint = WerkColors.pending, modifier = Modifier.size(18.dp))
        Text(text, color = WerkColors.pending, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
fun CenteredMessage(text: String, actionLabel: String? = null, onAction: (() -> Unit)? = null) {
    Column(
        Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(text, textAlign = TextAlign.Center, style = MaterialTheme.typography.bodyLarge)
        if (actionLabel != null && onAction != null) {
            WerkPrimaryButton(actionLabel, onAction, Modifier.padding(top = 16.dp), fullWidth = false)
        }
    }
}

@Composable
fun Loading() {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        val label = stringResource(R.string.loading)
        CircularProgressIndicator(Modifier.semantics { contentDescription = label })
    }
}

@Composable
fun SectionHeading(text: String, modifier: Modifier = Modifier) {
    Text(
        text,
        style = MaterialTheme.typography.titleSmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = modifier.semantics { heading() },
    )
}

/** Verified badge: icon + word, never colour alone. */
@Composable
fun VerifiedBadge() {
    val cd = stringResource(R.string.verified_cd)
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.clearAndSetSemantics { contentDescription = cd },
    ) {
        Icon(Icons.Filled.CheckCircle, contentDescription = null, tint = WerkColors.ok, modifier = Modifier.size(16.dp))
        Text(
            stringResource(R.string.verified),
            style = MaterialTheme.typography.labelMedium,
            color = WerkColors.ok,
            modifier = Modifier.padding(start = 4.dp),
        )
    }
}

/** "GHS 80.00 / shift". */
@Composable
fun payText(pesewas: Long, unit: String): String {
    val amount = Money.format(pesewas)
    return when (unit) {
        "hour" -> stringResource(R.string.pay_per_hour, amount)
        "task" -> stringResource(R.string.pay_per_task, amount)
        else -> stringResource(R.string.pay_per_shift, amount)
    }
}

/** "80 Ghana cedis per shift" for TalkBack. */
@Composable
fun paySpoken(pesewas: Long, unit: String): String {
    val (cedis, p) = Money.parts(pesewas)
    val c = cedis.toInt()
    val ps = p.toInt()
    return if (ps == 0) {
        when (unit) {
            "hour" -> stringResource(R.string.pay_spoken_hour_whole, c)
            "task" -> stringResource(R.string.pay_spoken_task_whole, c)
            else -> stringResource(R.string.pay_spoken_shift_whole, c)
        }
    } else {
        when (unit) {
            "hour" -> stringResource(R.string.pay_spoken_hour, c, ps)
            "task" -> stringResource(R.string.pay_spoken_task, c, ps)
            else -> stringResource(R.string.pay_spoken_shift, c, ps)
        }
    }
}

private val clockFmt = DateTimeFormatter.ofPattern("HH:mm", Locale.UK)
private val dayFmt = DateTimeFormatter.ofPattern("d MMM", Locale.UK)
private val weekdayFmt = DateTimeFormatter.ofPattern("EEE d MMM", Locale.UK)
private val whenFmt = DateTimeFormatter.ofPattern("EEE d MMM, HH:mm", Locale.UK)

fun formatClock(millis: Long): String =
    clockFmt.format(Instant.ofEpochMilli(millis).atZone(ZoneId.systemDefault()))

/** ISO-8601 instant → "Sat 12 Dec, 08:00" in the phone's zone (Ghana is UTC). */
fun formatWhen(iso: String): String =
    runCatching { whenFmt.format(Instant.parse(iso).atZone(ZoneId.systemDefault())) }.getOrDefault(iso)

/** "08:00" in the phone's zone. */
fun formatClock(at: Instant): String = clockFmt.format(at.atZone(ZoneId.systemDefault()))

/** "12 Dec" in the phone's zone. */
fun formatShortDay(at: Instant): String = dayFmt.format(at.atZone(ZoneId.systemDefault()))

/** "Today", "Tomorrow" or "Sat 12 Dec". [now] is the clock the screen was drawn with. */
@Composable
fun dayText(at: Instant, now: Instant): String {
    val zone = ZoneId.systemDefault()
    val day = at.atZone(zone).toLocalDate()
    val today = now.atZone(zone).toLocalDate()
    return when (day) {
        today -> stringResource(R.string.post_today)
        today.plusDays(1) -> stringResource(R.string.post_tomorrow)
        else -> weekdayFmt.format(at.atZone(zone))
    }
}

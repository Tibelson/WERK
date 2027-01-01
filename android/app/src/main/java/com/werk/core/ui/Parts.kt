package com.werk.core.ui

import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.money.Money
import com.werk.core.ui.theme.CardGrey
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Line
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.OnInk
import com.werk.core.ui.theme.Page
import com.werk.core.ui.theme.Tint
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.WerkPillButton
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.ui.theme.WerkTheme
import com.werk.core.ui.theme.isLargeText

/*
 * The shared parts every screen is built from. The tracker, the timeline and the segment pills are in
 * Progress.kt; the rules behind them are in JobProgress.kt.
 */

// Status

/** Text and icon colour of a tone, readable on [soft], the page and a card. */
val StatusTone.color: Color
    get() = when (this) {
        StatusTone.Neutral -> Muted
        StatusTone.Info -> WerkColors.info
        StatusTone.Ok -> WerkColors.ok
        StatusTone.Pending -> WerkColors.pending
        StatusTone.Danger -> WerkColors.danger
    }

/** The fill behind it. */
val StatusTone.soft: Color
    get() = when (this) {
        StatusTone.Neutral -> Line
        StatusTone.Info -> WerkColors.infoSoft
        StatusTone.Ok -> WerkColors.okSoft
        StatusTone.Pending -> WerkColors.pendingSoft
        StatusTone.Danger -> WerkColors.dangerSoft
    }

@Composable
fun statusIcon(icon: StatusIcon): ImageVector = when (icon) {
    StatusIcon.Hold, StatusIcon.Failed -> Icons.Filled.Warning
    StatusIcon.Sending -> Icons.Filled.Refresh
    StatusIcon.Done, StatusIcon.Sent -> Icons.Filled.CheckCircle
    StatusIcon.Cash -> ImageVector.vectorResource(R.drawable.ic_cash)
    StatusIcon.Waiting -> ImageVector.vectorResource(R.drawable.ic_hourglass)
    StatusIcon.Attention -> Icons.Filled.Info
    StatusIcon.Upcoming -> Icons.Filled.DateRange
    StatusIcon.InProgress -> ImageVector.vectorResource(R.drawable.ic_briefcase)
    StatusIcon.Ended -> Icons.Filled.Close
}

/** Soft fill, icon and words. */
@Composable
fun StatusChip(status: JobStatus, modifier: Modifier = Modifier): Unit =
    StatusChip(stringResource(status.text), statusIcon(status.icon), status.tone, modifier)

@Composable
fun StatusChip(text: String, icon: ImageVector, tone: StatusTone, modifier: Modifier = Modifier) {
    Row(
        modifier
            .background(tone.soft, RoundedCornerShape(16.dp))
            .padding(horizontal = 12.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Icon(icon, contentDescription = null, tint = tone.color, modifier = Modifier.size(16.dp))
        Text(text, color = tone.color, style = MaterialTheme.typography.labelLarge)
    }
}

// Cards

/** The soft grey card. With [onClick] the whole card is one button and reads as one. */
@Composable
fun WerkCard(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val shape = MaterialTheme.shapes.medium
    Column(
        modifier
            .fillMaxWidth()
            .clip(shape)
            .background(CardGrey)
            .border(1.dp, Line, shape)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        content = content,
    )
}

/** The one ink card on a page. Text inside is white unless told otherwise. */
@Composable
fun HeroCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    CompositionLocalProvider(LocalContentColor provides OnInk) {
        Column(
            modifier
                .fillMaxWidth()
                .background(Ink, MaterialTheme.shapes.large)
                .padding(20.dp),
            content = content,
        )
    }
}

/** Details: a pale blue frame with a quiet heading, and a white card of rows inside it. */
@Composable
fun TintCard(
    title: String,
    icon: ImageVector,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier
            .fillMaxWidth()
            .background(Tint, MaterialTheme.shapes.large)
            .padding(8.dp),
    ) {
        Row(
            Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(icon, contentDescription = null, tint = Muted, modifier = Modifier.size(20.dp))
            Text(
                title,
                style = MaterialTheme.typography.titleSmall,
                color = Muted,
                modifier = Modifier.semantics { heading() },
            )
        }
        Column(
            Modifier
                .fillMaxWidth()
                .background(Page, RoundedCornerShape(16.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
            content = content,
        )
    }
}

/** One line of a details card. [spoken] replaces the value for TalkBack (pay). */
@Composable
fun DetailRow(label: String, value: String, modifier: Modifier = Modifier, spoken: String? = null) {
    DetailRow(label, modifier) {
        Text(
            value,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.SemiBold,
            color = Ink,
            textAlign = if (isLargeText()) TextAlign.Start else TextAlign.End,
            modifier = if (spoken != null) Modifier.semantics { contentDescription = spoken } else Modifier,
        )
    }
}

/** Label on the left, anything on the right; stacked at large text sizes. */
@Composable
fun DetailRow(label: String, modifier: Modifier = Modifier, value: @Composable () -> Unit) {
    val merged = modifier.fillMaxWidth().semantics(mergeDescendants = true) {}
    if (isLargeText()) {
        Column(merged, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(label, style = MaterialTheme.typography.bodyMedium, color = Muted)
            value()
        }
    } else {
        Row(merged, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(label, style = MaterialTheme.typography.bodyMedium, color = Muted)
            Box(Modifier.weight(1f), contentAlignment = Alignment.TopEnd) { value() }
        }
    }
}

/**
 * The person on the other side, with a round call button. [name] is null when they haven't given one:
 * [fallback] ("Worker") is said instead. [onCall] is null until the server releases the number.
 */
@Composable
fun ContactCard(name: String?, fallback: String, role: String, onCall: (() -> Unit)?, modifier: Modifier = Modifier) {
    val given = name?.takeIf { it.isNotBlank() }
    val shown = given ?: fallback
    Row(
        modifier
            .fillMaxWidth()
            .background(Tint, MaterialTheme.shapes.large)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Avatar(given, size = 48.dp)
        Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}) {
            Text(shown, style = MaterialTheme.typography.titleMedium, color = Ink)
            if (given != null) Text(role, style = MaterialTheme.typography.bodyMedium, color = Muted)
        }
        if (onCall != null) {
            IconButton(
                onClick = onCall,
                modifier = Modifier.size(48.dp),
                colors = IconButtonDefaults.iconButtonColors(containerColor = Ink, contentColor = OnInk),
            ) {
                Icon(Icons.Filled.Call, contentDescription = stringResource(R.string.call_cd, shown), modifier = Modifier.size(22.dp))
            }
        }
    }
}

/** An empty section: what will be here, and maybe the one thing to do about it. Only when it's true. */
@Composable
fun EmptyCard(
    icon: ImageVector,
    title: String,
    message: String,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    WerkCard(modifier) {
        Column(
            Modifier.fillMaxWidth().padding(vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            IconDisc(icon, size = 52.dp)
            Text(title, style = MaterialTheme.typography.titleMedium, color = Ink, textAlign = TextAlign.Center)
            Text(message, style = MaterialTheme.typography.bodyMedium, color = Muted, textAlign = TextAlign.Center)
            if (actionLabel != null && onAction != null) {
                WerkPrimaryButton(actionLabel, onAction, Modifier.padding(top = 8.dp), fullWidth = false)
            }
        }
    }
}

// Discs

/** A round icon. Decorative: the words beside it carry the meaning. */
@Composable
fun IconDisc(icon: ImageVector, modifier: Modifier = Modifier, size: Dp = 46.dp, fill: Color = Tint, tint: Color = Ink) {
    Box(modifier.size(size).background(fill, CircleShape), contentAlignment = Alignment.Center) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(size * 0.45f))
    }
}

@Composable
fun categoryIcon(category: String): ImageVector = ImageVector.vectorResource(
    when (category) {
        "hospitality" -> R.drawable.ic_cat_hospitality
        "events" -> R.drawable.ic_cat_events
        "retail" -> R.drawable.ic_cat_retail
        "cleaning" -> R.drawable.ic_cat_cleaning
        "moving" -> R.drawable.ic_cat_moving
        "errands" -> R.drawable.ic_cat_errands
        "stocktaking" -> R.drawable.ic_cat_stocktaking
        else -> R.drawable.ic_briefcase
    },
)

/** The kind of work. Pass [Page] as [fill] on a grey card. */
@Composable
fun CategoryDisc(category: String, modifier: Modifier = Modifier, size: Dp = 46.dp, fill: Color = Tint) =
    IconDisc(categoryIcon(category), modifier, size, fill)

/** "Kwesi Boateng" → "KB". Empty when there is no real word to take a letter from. */
fun initials(name: String?): String {
    val words = name.orEmpty().split(' ').filter { it.firstOrNull()?.isLetter() == true }
    return listOfNotNull(words.firstOrNull(), words.lastOrNull().takeIf { words.size > 1 })
        .joinToString("") { it.take(1) }.uppercase()
}

/** Initials, or a person when there is no name. WERK has no profile photos. */
@Composable
fun Avatar(name: String?, modifier: Modifier = Modifier, size: Dp = 44.dp) {
    val letters = initials(name)
    if (letters.isEmpty()) {
        IconDisc(ImageVector.vectorResource(R.drawable.ic_person), modifier, size, fill = Ink, tint = OnInk)
    } else {
        Box(modifier.size(size).background(Ink, CircleShape).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
            // Sized with the disc, not with the user's text: it repeats the name beside it.
            val textSize = with(LocalDensity.current) { (size * 0.36f).toSp() }
            Text(letters, color = OnInk, fontSize = textSize, lineHeight = textSize, fontWeight = FontWeight.Bold)
        }
    }
}

// Text blocks

/** "Current job" with an optional "See all". */
@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier, onSeeAll: (() -> Unit)? = null) {
    Row(modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(
            text,
            style = MaterialTheme.typography.titleLarge,
            color = Ink,
            modifier = Modifier.weight(1f).semantics { heading() },
        )
        if (onSeeAll != null) {
            val spoken = stringResource(R.string.see_all_cd, text)
            TextButton(onClick = onSeeAll, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(stringResource(R.string.see_all), color = Muted, modifier = Modifier.semantics { contentDescription = spoken })
            }
        }
    }
}

/** A small grey caption over a bold value, with an optional small line under it. */
@Composable
fun LabeledColumn(label: String, value: String, modifier: Modifier = Modifier, detail: String? = null) {
    Column(modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = Muted)
        Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = Ink)
        if (detail != null) Text(detail, style = MaterialTheme.typography.bodySmall, color = Muted)
    }
}

/** [start] takes the room that [end] leaves; one under the other at large text sizes. */
@Composable
fun SideBySide(
    start: @Composable () -> Unit,
    end: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    verticalAlignment: Alignment.Vertical = Alignment.Top,
) {
    if (isLargeText()) {
        Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            start()
            end()
        }
    } else {
        Row(modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp), verticalAlignment) {
            Box(Modifier.weight(1f)) { start() }
            end()
        }
    }
}

/** "GHS 80.00" in bold ink with " / shift" in muted regular. One text, so it wraps as one. */
@Composable
fun PayLine(pesewas: Long, unit: String, modifier: Modifier = Modifier) {
    val amount = Money.format(pesewas)
    val rest = payText(pesewas, unit).substringAfter(amount)
    val spoken = paySpoken(pesewas, unit)
    Text(
        buildAnnotatedString {
            withStyle(SpanStyle(color = Ink, fontWeight = FontWeight.Bold)) { append(amount) }
            withStyle(SpanStyle(color = Muted)) { append(rest) }
        },
        style = MaterialTheme.typography.bodyLarge,
        modifier = modifier.semantics { contentDescription = spoken },
    )
}

/** Holds a detail page's main step at the bottom, clear of the system bar. What went wrong is said right above it. */
@Composable
fun WerkBottomBar(modifier: Modifier = Modifier, @StringRes error: Int? = null, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.fillMaxWidth().background(Page)) {
        HorizontalDivider(color = Line)
        Column(
            Modifier.navigationBarsPadding().padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (error != null) {
                StatusLine(
                    Icons.Filled.Warning, stringResource(error), WerkColors.danger,
                    Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
            content()
        }
    }
}

// Previews

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun ChipsPreview() = WerkTheme {
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        StatusChip(JobStatus(R.string.chip_on_hold, StatusIcon.Hold, StatusTone.Pending))
        StatusChip(JobStatus(R.string.chip_completed, StatusIcon.Done, StatusTone.Ok))
        StatusChip(JobStatus(R.string.step_waiting_poster, StatusIcon.Waiting, StatusTone.Info))
        StatusChip(JobStatus(R.string.status_failed, StatusIcon.Failed, StatusTone.Danger))
        StatusChip(JobStatus(R.string.status_withdrawn, StatusIcon.Ended, StatusTone.Neutral))
    }
}

@Composable
private fun CardsSample() = WerkTheme {
    Column(Modifier.background(Page).padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        HeroCard {
            Text("Earned so far")
            WerkPillButton("Find work", onClick = {})
        }
        SectionTitle("Current job", onSeeAll = {})
        WerkCard(onClick = {}) {
            SideBySide(
                start = { LabeledColumn("Job code", "J4821") },
                end = { StatusChip(JobStatus(R.string.chip_upcoming, StatusIcon.Upcoming, StatusTone.Info)) },
            )
            SideBySide(
                start = { PayLine(8000, "shift") },
                end = { CategoryDisc("hospitality", fill = Page) },
            )
        }
        TintCard("Job details", Icons.AutoMirrored.Filled.List) {
            DetailRow("When", "Sat 12 Dec, 08:00")
            DetailRow("Where", "Adum, behind the post office")
        }
        ContactCard("Kwesi Boateng", "Worker", "Your worker", onCall = {})
        ContactCard(null, "Poster", "Your poster", onCall = null)
        EmptyCard(categoryIcon("other"), "No current job", "Jobs you're accepted for show up here.", actionLabel = "Find work", onAction = {})
        WerkBottomBar(error = R.string.error_network_action) { WerkPrimaryButton("Apply", onClick = {}) }
    }
}

@Preview(widthDp = 360)
@Composable
private fun CardsPreview() = CardsSample()

@Preview(widthDp = 360, fontScale = 2f)
@Composable
private fun CardsLargeTextPreview() = CardsSample()

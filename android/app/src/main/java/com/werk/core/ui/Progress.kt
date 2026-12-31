package com.werk.core.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.ui.theme.CardGrey
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Line
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.OnInk
import com.werk.core.ui.theme.Page
import com.werk.core.ui.theme.Track
import com.werk.core.ui.theme.WerkTheme
import com.werk.core.ui.theme.isLargeText
import java.time.Instant

// Tracker

/**
 * Ink up to where the job is, half a line towards the next stop, grey for the rest. One under the other
 * at large text sizes, where three labels no longer fit side by side. Nothing at all for no steps.
 */
@Composable
fun StepTracker(steps: List<TrackStep>, modifier: Modifier = Modifier) {
    if (steps.isEmpty()) return
    val spoken = stringResource(R.string.tracker_cd, spokenSteps(steps))
    val whole = modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = spoken }
    if (isLargeText()) {
        Column(whole, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            steps.forEach { step ->
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    StepDot(step.state)
                    StepCaption(step, Alignment.Start, TextAlign.Start)
                }
            }
        }
    } else {
        Column(whole, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                steps.forEachIndexed { i, step ->
                    StepDot(step.state)
                    if (i < steps.lastIndex) StepLine(JobProgress.fill(step.state, steps[i + 1].state), Modifier.weight(1f))
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                steps.forEachIndexed { i, step ->
                    val (side, text) = when (i) {
                        0 -> Alignment.Start to TextAlign.Start
                        steps.lastIndex -> Alignment.End to TextAlign.End
                        else -> Alignment.CenterHorizontally to TextAlign.Center
                    }
                    StepCaption(step, side, text, Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun StepDot(state: StepState) {
    val dot = Modifier.size(24.dp)
    when (state) {
        StepState.Done -> Box(dot.background(Ink, CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.Check, contentDescription = null, tint = OnInk, modifier = Modifier.size(16.dp))
        }
        StepState.Current -> Box(
            dot.background(Page, CircleShape).border(2.5.dp, Ink, CircleShape),
            contentAlignment = Alignment.Center,
        ) { Box(Modifier.size(8.dp).background(Ink, CircleShape)) }
        StepState.Todo -> Box(dot.background(Track, CircleShape))
    }
}

@Composable
private fun StepLine(fill: Float, modifier: Modifier) {
    val shown by animateFloatAsState(fill, tween(300), label = "step line")
    Box(
        modifier.height(3.dp).background(Track).drawBehind {
            drawRect(Ink, size = size.copy(width = size.width * shown))
        },
    )
}

@Composable
private fun StepCaption(step: TrackStep, side: Alignment.Horizontal, align: TextAlign, modifier: Modifier = Modifier) {
    val done = step.state == StepState.Done
    Column(modifier, horizontalAlignment = side) {
        Text(
            stringResource(step.title),
            style = MaterialTheme.typography.bodySmall,
            fontWeight = if (done) FontWeight.Bold else FontWeight.Normal,
            color = if (done) Ink else Muted,
            textAlign = align,
        )
        lineUnder(step)?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = Muted, textAlign = align) }
    }
}

@Composable
private fun lineUnder(step: TrackStep): String? =
    step.detail?.let { stringResource(it) } ?: step.at?.let { "${formatShortDay(it)}, ${formatClock(it)}" }

/** "Accepted, done, 8 Dec, 16:42. Work done, next. Paid, not yet" */
@Composable
private fun spokenSteps(steps: List<TrackStep>): String = steps.map { step ->
    val state = stringResource(
        when (step.state) {
            StepState.Done -> R.string.tracker_done
            StepState.Current -> R.string.tracker_current
            StepState.Todo -> R.string.tracker_todo
        },
    )
    listOfNotNull(stringResource(step.title), state, lineUnder(step)).joinToString(", ")
}.joinToString(". ")

// Timeline

/** What happened and when, newest last, joined by a dotted line. */
@Composable
fun TimelineCard(events: List<TimelineEvent>, modifier: Modifier = Modifier) {
    WerkCard(modifier) {
        Column {
            events.forEachIndexed { i, event -> TimelineRow(event, isLast = i == events.lastIndex) }
        }
    }
}

@Composable
private fun TimelineRow(event: TimelineEvent, isLast: Boolean) {
    val large = isLargeText()
    Row(
        // As tall as its text, so the dotted line can reach the next tick.
        Modifier.fillMaxWidth().height(IntrinsicSize.Min).semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (!large) EventTime(event.at, Modifier.width(56.dp))
        Column(Modifier.fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.size(20.dp).background(Ink, CircleShape), contentAlignment = Alignment.Center) {
                Icon(Icons.Filled.Check, contentDescription = null, tint = OnInk, modifier = Modifier.size(14.dp))
            }
            if (!isLast) {
                Box(
                    Modifier.weight(1f).width(1.dp).drawBehind {
                        drawLine(
                            color = Muted,
                            start = Offset(size.width / 2, 0f),
                            end = Offset(size.width / 2, size.height),
                            strokeWidth = size.width,
                            pathEffect = PathEffect.dashPathEffect(floatArrayOf(2.dp.toPx(), 3.dp.toPx())),
                        )
                    },
                )
            }
        }
        Column(Modifier.weight(1f).padding(bottom = if (isLast) 0.dp else 20.dp)) {
            if (large) EventTime(event.at)
            Text(stringResource(event.text), style = MaterialTheme.typography.bodyMedium, color = Ink)
        }
    }
}

@Composable
private fun EventTime(at: Instant, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(formatClock(at), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = Ink)
        Text(formatShortDay(at), style = MaterialTheme.typography.bodySmall, color = Muted)
    }
}

// Segments

/** A grey pill with the chosen part in ink (Applied, Upcoming, Completed). Stacked at large text sizes. */
@Composable
fun SegmentPills(options: List<String>, selectedIndex: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    val shape = RoundedCornerShape(28.dp)
    val frame = modifier
        .fillMaxWidth()
        .background(CardGrey, shape)
        .border(1.dp, Line, shape)
        .padding(4.dp)
        .selectableGroup()
    if (isLargeText()) {
        Column(frame, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            options.forEachIndexed { i, text -> Segment(text, i == selectedIndex, { onSelect(i) }, Modifier.fillMaxWidth()) }
        }
    } else {
        Row(frame, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            options.forEachIndexed { i, text -> Segment(text, i == selectedIndex, { onSelect(i) }, Modifier.weight(1f)) }
        }
    }
}

@Composable
private fun Segment(text: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier) {
    val fill by animateColorAsState(if (selected) Ink else CardGrey, tween(200), label = "segment fill")
    val content by animateColorAsState(if (selected) OnInk else Muted, tween(200), label = "segment text")
    Box(
        modifier
            .heightIn(min = 48.dp)
            .clip(CircleShape)
            .background(fill)
            .selectable(selected = selected, role = Role.Tab, onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = MaterialTheme.typography.labelLarge, color = content, textAlign = TextAlign.Center)
    }
}

// Previews

@Composable
private fun ProgressSample() = WerkTheme {
    val at = Instant.parse("2026-12-08T16:42:00Z")
    Column(Modifier.background(Page).padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        SegmentPills(listOf("Applied", "Upcoming", "Completed"), selectedIndex = 1, onSelect = {})
        StepTracker(
            listOf(
                TrackStep(R.string.step_accepted, StepState.Done, at = at),
                TrackStep(R.string.step_work_done, StepState.Current, detail = R.string.step_you_confirmed),
                TrackStep(R.string.step_paid, StepState.Todo),
            ),
        )
        TimelineCard(
            listOf(
                TimelineEvent(at, R.string.event_accepted_you),
                TimelineEvent(at.plusSeconds(3600), R.string.event_you_confirmed),
            ),
        )
    }
}

@Preview(widthDp = 360)
@Composable
private fun ProgressPreview() = ProgressSample()

@Preview(widthDp = 360, fontScale = 2f)
@Composable
private fun ProgressLargeTextPreview() = ProgressSample()

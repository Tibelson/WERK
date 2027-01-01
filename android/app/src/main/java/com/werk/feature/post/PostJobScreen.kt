package com.werk.feature.post

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.werk.R
import com.werk.core.data.JobDraft
import com.werk.core.database.CATEGORIES
import com.werk.core.money.Money
import com.werk.core.ui.DetailRow
import com.werk.core.ui.LabeledColumn
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.PayLine
import com.werk.core.ui.SectionHeading
import com.werk.core.ui.SegmentPills
import com.werk.core.ui.SideBySide
import com.werk.core.ui.StatusLine
import com.werk.core.ui.WerkBottomBar
import com.werk.core.ui.categoryIcon
import com.werk.core.ui.categoryLabel
import com.werk.core.ui.formatShortDay
import com.werk.core.ui.formatWhen
import com.werk.core.ui.theme.CardGrey
import com.werk.core.ui.theme.Ink
import com.werk.core.ui.theme.Line
import com.werk.core.ui.theme.Muted
import com.werk.core.ui.theme.Page
import com.werk.core.ui.theme.Track
import com.werk.core.ui.theme.WerkColors
import com.werk.core.ui.theme.WerkOutlinedButton
import com.werk.core.ui.theme.WerkPrimaryButton
import com.werk.core.ui.theme.WerkTheme
import com.werk.core.ui.theme.isLargeText
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset

data class PostJobActions(
    val onUpdate: (JobDraft) -> Unit = {},
    val onNext: () -> Unit = {},
    /** Returns false when already on the first step. */
    val onBack: () -> Boolean = { false },
    val onGoTo: (Int) -> Unit = {},
    val onPost: () -> Unit = {},
    val onClose: () -> Unit = {},
    val onPosted: (String) -> Unit = {},
)

private val stepTitles = listOf(R.string.post_step_what, R.string.post_step_where, R.string.post_step_when, R.string.post_step_review)
private val PAY_UNITS = listOf("shift", "hour", "task")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PostJobScreen(state: PostJobUiState, actions: PostJobActions) {
    val d = state.draft
    BackHandler { if (!actions.onBack()) actions.onClose() }
    LaunchedEffect(state.postedJobId) { state.postedJobId?.let(actions.onPosted) }
    // The keyboard pushes the bar up with it, so Next stays in reach.
    Column(Modifier.fillMaxSize().background(CardGrey).imePadding()) {
        TopAppBar(
            title = { Text(stringResource(R.string.post_title)) },
            navigationIcon = {
                IconButton(onClick = { if (!actions.onBack()) actions.onClose() }) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back))
                }
            },
            colors = TopAppBarDefaults.topAppBarColors(containerColor = CardGrey),
        )
        if (state.isOffline) OfflineBanner(null)
        // Each step starts at its top.
        val scroll = key(d.step) { rememberScrollState() }
        Column(
            Modifier.weight(1f).fillMaxWidth().verticalScroll(scroll).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(
                stringResource(R.string.post_step_of, d.step + 1, 4, stringResource(stepTitles[d.step])),
                style = MaterialTheme.typography.titleMedium,
                color = Ink,
                modifier = Modifier.semantics { heading() },
            )
            LinearProgressIndicator(
                progress = { (d.step + 1) / 4f },
                modifier = Modifier.fillMaxWidth(),
                color = Ink,
                trackColor = Track,
            )
            when (d.step) {
                STEP_WHAT -> WhatStep(d, state.errors, actions.onUpdate)
                STEP_WHERE -> WhereStep(d, state.errors, actions.onUpdate)
                STEP_WHEN -> WhenStep(d, state.errors, actions.onUpdate)
                else -> ReviewStep(d, actions.onGoTo)
            }
            Text(
                stringResource(R.string.post_draft_saved),
                style = MaterialTheme.typography.bodySmall,
                color = Muted,
            )
        }
        WerkBottomBar {
            // A field in error can be scrolled out of sight, so the bar says there is one.
            val problem = state.error ?: if (state.errors.isNotEmpty()) R.string.post_invalid else null
            if (problem != null) {
                StatusLine(
                    Icons.Filled.Warning, stringResource(problem), WerkColors.danger,
                    Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
            if (d.step < STEP_REVIEW) {
                WerkPrimaryButton(stringResource(R.string.post_next), onClick = actions.onNext)
            } else {
                WerkPrimaryButton(stringResource(if (state.isPosting) R.string.post_posting else R.string.post_submit), onClick = actions.onPost, enabled = !state.isPosting)
            }
        }
    }
}

/** White on the grey page: the fields that belong together. */
@Composable
private fun FormCard(content: @Composable ColumnScope.() -> Unit) {
    val shape = MaterialTheme.shapes.medium
    Column(
        Modifier.fillMaxWidth().background(Page, shape).border(1.dp, Line, shape).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        content = content,
    )
}

/** One of a few to pick from. */
@Composable
private fun Choice(text: String, selected: Boolean, onClick: () -> Unit, icon: ImageVector? = null) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        label = { Text(text) },
        modifier = Modifier.heightIn(min = 48.dp),
        leadingIcon = icon?.let { { Icon(it, contentDescription = null, modifier = Modifier.size(18.dp)) } },
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Choices(content: @Composable () -> Unit) {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) { content() }
}

@Composable
private fun ErrorText(field: Field, errors: Set<Field>) {
    if (field in errors) StatusLine(Icons.Filled.Warning, stringResource(field.message), WerkColors.danger)
}

@Composable
private fun Input(
    value: String,
    label: Int,
    onChange: (String) -> Unit,
    error: Boolean = false,
    keyboard: KeyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
    singleLine: Boolean = true,
    placeholder: Int? = null,
    modifier: Modifier = Modifier.fillMaxWidth(),
) = OutlinedTextField(
    value = value,
    onValueChange = onChange,
    label = { Text(stringResource(label)) },
    placeholder = placeholder?.let { { Text(stringResource(it)) } },
    isError = error,
    singleLine = singleLine,
    minLines = if (singleLine) 1 else 3,
    keyboardOptions = keyboard,
    modifier = modifier,
)

@Composable
private fun WhatStep(d: JobDraft, errors: Set<Field>, onUpdate: (JobDraft) -> Unit) {
    FormCard {
        Input(d.title, R.string.post_job_title, { onUpdate(d.copy(title = it.take(120))) }, Field.TITLE in errors, placeholder = R.string.post_job_title_hint)
        ErrorText(Field.TITLE, errors)
    }
    FormCard {
        SectionHeading(stringResource(R.string.post_category))
        Choices {
            CATEGORIES.forEach { c ->
                Choice(categoryLabel(c), d.category == c, { onUpdate(d.copy(category = c)) }, categoryIcon(c))
            }
        }
        ErrorText(Field.CATEGORY, errors)
    }
    FormCard {
        Input(d.description, R.string.post_description, { onUpdate(d.copy(description = it.take(2000))) }, singleLine = false)
        Input(d.requirements, R.string.post_requirements, { onUpdate(d.copy(requirements = it.take(500))) }, singleLine = false)
    }
}

@Composable
private fun WhereStep(d: JobDraft, errors: Set<Field>, onUpdate: (JobDraft) -> Unit) {
    FormCard {
        Input(d.area, R.string.profile_area, { onUpdate(d.copy(area = it.take(80))) }, Field.AREA in errors, placeholder = R.string.profile_area_hint)
        ErrorText(Field.AREA, errors)
        Input(d.landmark, R.string.post_landmark, { onUpdate(d.copy(landmark = it.take(200))) }, placeholder = R.string.post_landmark_hint)
        Input(
            d.gpsAddress, R.string.post_gps, { onUpdate(d.copy(gpsAddress = it.take(20))) },
            keyboard = KeyboardOptions(capitalization = KeyboardCapitalization.Characters), placeholder = R.string.post_gps_hint,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun WhenStep(d: JobDraft, errors: Set<Field>, onUpdate: (JobDraft) -> Unit) {
    val today = LocalDate.now()
    var picking by rememberSaveable { mutableStateOf(false) }
    FormCard {
        SectionHeading(stringResource(R.string.post_date))
        Choices {
            val tmr = today.plusDays(1).toString()
            val other = d.date.isNotEmpty() && d.date != today.toString() && d.date != tmr
            Choice(stringResource(R.string.post_today), d.date == today.toString(), { onUpdate(d.copy(date = today.toString())) })
            Choice(stringResource(R.string.post_tomorrow), d.date == tmr, { onUpdate(d.copy(date = tmr)) })
            Choice(if (other) shortDate(d.date) else stringResource(R.string.post_other_date), other, { picking = true }, Icons.Filled.DateRange)
        }
        ErrorText(Field.DATE, errors)
        val time: @Composable (Modifier) -> Unit = { modifier ->
            Input(
                d.time, R.string.post_time, { onUpdate(d.copy(time = it.take(5))) }, Field.TIME in errors,
                KeyboardOptions(keyboardType = KeyboardType.Number), modifier = modifier,
            )
        }
        val hours: @Composable (Modifier) -> Unit = { modifier ->
            Input(
                d.hours, R.string.post_hours, { onUpdate(d.copy(hours = it.filter(Char::isDigit).take(2))) }, Field.HOURS in errors,
                KeyboardOptions(keyboardType = KeyboardType.Number), modifier = modifier,
            )
        }
        if (isLargeText()) {
            time(Modifier.fillMaxWidth())
            hours(Modifier.fillMaxWidth())
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                time(Modifier.weight(1f))
                hours(Modifier.weight(1f))
            }
        }
        ErrorText(Field.TIME, errors)
        ErrorText(Field.HOURS, errors)
    }
    FormCard {
        Input(
            d.pay, R.string.post_pay, { onUpdate(d.copy(pay = it.take(12))) }, Field.PAY in errors,
            KeyboardOptions(keyboardType = KeyboardType.Decimal), placeholder = R.string.post_pay_hint,
        )
        ErrorText(Field.PAY, errors)
        SegmentPills(
            listOf(stringResource(R.string.unit_shift), stringResource(R.string.unit_hour), stringResource(R.string.unit_task)),
            selectedIndex = PAY_UNITS.indexOf(d.payUnit),
            onSelect = { onUpdate(d.copy(payUnit = PAY_UNITS[it])) },
        )
    }
    FormCard {
        Input(
            d.slots, R.string.post_slots, { onUpdate(d.copy(slots = it.filter(Char::isDigit).take(2))) }, Field.SLOTS in errors,
            KeyboardOptions(keyboardType = KeyboardType.Number),
        )
        ErrorText(Field.SLOTS, errors)
    }
    if (picking) {
        val picker = rememberDatePickerState(
            initialSelectedDateMillis = runCatching { LocalDate.parse(d.date) }.getOrDefault(today)
                .atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(),
        )
        DatePickerDialog(
            onDismissRequest = { picking = false },
            confirmButton = {
                TextButton(onClick = {
                    picker.selectedDateMillis?.let {
                        onUpdate(d.copy(date = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString()))
                    }
                    picking = false
                }) { Text(stringResource(R.string.ok)) }
            },
            dismissButton = { TextButton(onClick = { picking = false }) { Text(stringResource(R.string.cancel)) } },
        ) { DatePicker(picker) }
    }
}

/** "12 Dec" for the draft's yyyy-MM-dd, or the text as it is if that can't be read. */
private fun shortDate(date: String): String = runCatching {
    formatShortDay(LocalDate.parse(date).atStartOfDay(ZoneId.systemDefault()).toInstant())
}.getOrDefault(date)

@Composable
private fun ReviewStep(d: JobDraft, onGoTo: (Int) -> Unit) {
    val starts = runCatching {
        d.toCreate(ZoneId.systemDefault()).startsAt
    }.getOrNull()
    ReviewBlock(R.string.post_step_what, { onGoTo(STEP_WHAT) }) {
        Text(d.title, style = MaterialTheme.typography.titleMedium, color = Ink)
        if (d.category.isNotEmpty()) DetailRow(stringResource(R.string.post_category), categoryLabel(d.category))
        if (d.description.isNotBlank()) Text(d.description, style = MaterialTheme.typography.bodyMedium, color = Ink)
        if (d.requirements.isNotBlank()) LabeledColumn(stringResource(R.string.poster_requirements), d.requirements)
    }
    ReviewBlock(R.string.post_step_where, { onGoTo(STEP_WHERE) }) {
        DetailRow(stringResource(R.string.profile_area), d.area)
        if (d.landmark.isNotBlank()) DetailRow(stringResource(R.string.poster_landmark), d.landmark)
        if (d.gpsAddress.isNotBlank()) DetailRow(stringResource(R.string.poster_gps), d.gpsAddress.uppercase())
    }
    ReviewBlock(R.string.post_step_when, { onGoTo(STEP_WHEN) }) {
        starts?.let { DetailRow(stringResource(R.string.job_when), formatWhen(it)) }
        val hours = d.hours.toIntOrNull() ?: 0
        DetailRow(stringResource(R.string.poster_how_long), pluralStringResource(R.plurals.poster_hours, hours, hours))
        Money.parse(d.pay)?.let { pesewas ->
            DetailRow(stringResource(R.string.poster_pay)) { PayLine(pesewas, d.payUnit) }
        }
        DetailRow(stringResource(R.string.post_slots), (d.slots.toIntOrNull() ?: 1).toString())
    }
}

@Composable
private fun ReviewBlock(title: Int, onEdit: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    val name = stringResource(title)
    val spoken = stringResource(R.string.poster_change_cd, name)
    FormCard {
        SideBySide(
            start = { SectionHeading(name) },
            end = {
                WerkOutlinedButton(onClick = onEdit, modifier = Modifier.semantics { contentDescription = spoken }) {
                    Text(stringResource(R.string.post_change))
                }
            },
            verticalAlignment = Alignment.CenterVertically,
        )
        content()
    }
}

// Previews

private val previewDraft = JobDraft(
    title = "Weekend waiter", category = "hospitality", area = "Adum", landmark = "Behind Adum post office",
    date = LocalDate.now().plusDays(2).toString(), time = "08:00", hours = "8", pay = "80.50", slots = "2",
)

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun PostWhatPreview() = WerkTheme { PostJobScreen(PostJobUiState(draft = previewDraft.copy(title = "", step = 0), errors = setOf(Field.TITLE)), PostJobActions()) }

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun PostWhenPreview() = WerkTheme { PostJobScreen(PostJobUiState(draft = previewDraft.copy(step = 2)), PostJobActions()) }

@Preview(showBackground = true, widthDp = 360)
@Composable
private fun PostReviewPreview() = WerkTheme { PostJobScreen(PostJobUiState(draft = previewDraft.copy(step = 3), isOffline = true, error = R.string.post_offline), PostJobActions()) }

@Preview(showBackground = true, widthDp = 360, fontScale = 2f)
@Composable
private fun PostWhenLargeTextPreview() = WerkTheme { PostJobScreen(PostJobUiState(draft = previewDraft.copy(step = 2)), PostJobActions()) }

@Preview(showBackground = true, widthDp = 360, fontScale = 2f)
@Composable
private fun PostReviewLargeTextPreview() = WerkTheme { PostJobScreen(PostJobUiState(draft = previewDraft.copy(step = 3)), PostJobActions()) }

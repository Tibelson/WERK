package com.werk.feature.post

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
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
import com.werk.core.ui.OfflineBanner
import com.werk.core.ui.SectionHeading
import com.werk.core.ui.categoryLabel
import com.werk.core.ui.formatWhen
import com.werk.core.ui.payText
import com.werk.core.ui.theme.Danger700
import com.werk.core.ui.theme.WerkTheme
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PostJobScreen(state: PostJobUiState, actions: PostJobActions) {
    val d = state.draft
    BackHandler { if (!actions.onBack()) actions.onClose() }
    LaunchedEffect(state.postedJobId) { state.postedJobId?.let(actions.onPosted) }
    Column(Modifier.fillMaxSize()) {
        TopAppBar(
            title = { Text(stringResource(R.string.post_title)) },
            navigationIcon = {
                IconButton(onClick = { if (!actions.onBack()) actions.onClose() }) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back))
                }
            },
        )
        if (state.isOffline) OfflineBanner(null)
        LinearProgressIndicator(progress = { (d.step + 1) / 4f }, modifier = Modifier.fillMaxWidth())
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                stringResource(R.string.post_step_of, d.step + 1, 4, stringResource(stepTitles[d.step])),
                style = MaterialTheme.typography.titleMedium,
            )
            when (d.step) {
                STEP_WHAT -> WhatStep(d, state.errors, actions.onUpdate)
                STEP_WHERE -> WhereStep(d, state.errors, actions.onUpdate)
                STEP_WHEN -> WhenStep(d, state.errors, actions.onUpdate)
                else -> ReviewStep(d, actions.onGoTo)
            }
            state.error?.let {
                Text(stringResource(it), color = Danger700, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            }
            if (d.step < STEP_REVIEW) {
                Button(onClick = actions.onNext, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                    Text(stringResource(R.string.post_next))
                }
            } else {
                Button(
                    onClick = actions.onPost,
                    enabled = !state.isPosting,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                ) { Text(stringResource(if (state.isPosting) R.string.post_posting else R.string.post_submit)) }
            }
            Text(
                stringResource(R.string.post_draft_saved),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun ErrorText(field: Field, errors: Set<Field>) {
    if (field in errors) Text(stringResource(field.message), color = Danger700, style = MaterialTheme.typography.bodySmall)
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

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WhatStep(d: JobDraft, errors: Set<Field>, onUpdate: (JobDraft) -> Unit) {
    Input(d.title, R.string.post_job_title, { onUpdate(d.copy(title = it.take(120))) }, Field.TITLE in errors, placeholder = R.string.post_job_title_hint)
    ErrorText(Field.TITLE, errors)
    SectionHeading(stringResource(R.string.post_category))
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        CATEGORIES.forEach { c ->
            FilterChip(
                selected = d.category == c,
                onClick = { onUpdate(d.copy(category = c)) },
                label = { Text(categoryLabel(c)) },
                modifier = Modifier.heightIn(min = 48.dp),
            )
        }
    }
    ErrorText(Field.CATEGORY, errors)
    Input(d.description, R.string.post_description, { onUpdate(d.copy(description = it.take(2000))) }, singleLine = false)
    Input(d.requirements, R.string.post_requirements, { onUpdate(d.copy(requirements = it.take(500))) }, singleLine = false)
}

@Composable
private fun WhereStep(d: JobDraft, errors: Set<Field>, onUpdate: (JobDraft) -> Unit) {
    Input(d.area, R.string.profile_area, { onUpdate(d.copy(area = it.take(80))) }, Field.AREA in errors, placeholder = R.string.profile_area_hint)
    ErrorText(Field.AREA, errors)
    Input(d.landmark, R.string.post_landmark, { onUpdate(d.copy(landmark = it.take(200))) }, placeholder = R.string.post_landmark_hint)
    Input(
        d.gpsAddress, R.string.post_gps, { onUpdate(d.copy(gpsAddress = it.take(20))) },
        keyboard = KeyboardOptions(capitalization = KeyboardCapitalization.Characters), placeholder = R.string.post_gps_hint,
    )
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun WhenStep(d: JobDraft, errors: Set<Field>, onUpdate: (JobDraft) -> Unit) {
    val today = LocalDate.now()
    var picking by rememberSaveable { mutableStateOf(false) }
    SectionHeading(stringResource(R.string.post_date))
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        FilterChip(d.date == today.toString(), { onUpdate(d.copy(date = today.toString())) }, { Text(stringResource(R.string.post_today)) }, Modifier.heightIn(min = 48.dp))
        val tmr = today.plusDays(1).toString()
        FilterChip(d.date == tmr, { onUpdate(d.copy(date = tmr)) }, { Text(stringResource(R.string.post_tomorrow)) }, Modifier.heightIn(min = 48.dp))
        val other = d.date.isNotEmpty() && d.date != today.toString() && d.date != tmr
        FilterChip(
            other, { picking = true },
            { Text(if (other) d.date else stringResource(R.string.post_other_date)) }, Modifier.heightIn(min = 48.dp),
        )
    }
    ErrorText(Field.DATE, errors)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Input(
            d.time, R.string.post_time, { onUpdate(d.copy(time = it.take(5))) }, Field.TIME in errors,
            KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.weight(1f),
        )
        Input(
            d.hours, R.string.post_hours, { onUpdate(d.copy(hours = it.filter(Char::isDigit).take(2))) }, Field.HOURS in errors,
            KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.weight(1f),
        )
    }
    ErrorText(Field.TIME, errors)
    ErrorText(Field.HOURS, errors)
    Input(
        d.pay, R.string.post_pay, { onUpdate(d.copy(pay = it.take(12))) }, Field.PAY in errors,
        KeyboardOptions(keyboardType = KeyboardType.Decimal), placeholder = R.string.post_pay_hint,
    )
    ErrorText(Field.PAY, errors)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf("shift" to R.string.unit_shift, "hour" to R.string.unit_hour, "task" to R.string.unit_task).forEach { (u, l) ->
            FilterChip(d.payUnit == u, { onUpdate(d.copy(payUnit = u)) }, { Text(stringResource(l)) }, Modifier.heightIn(min = 48.dp))
        }
    }
    Input(
        d.slots, R.string.post_slots, { onUpdate(d.copy(slots = it.filter(Char::isDigit).take(2))) }, Field.SLOTS in errors,
        KeyboardOptions(keyboardType = KeyboardType.Number),
    )
    ErrorText(Field.SLOTS, errors)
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

@Composable
private fun ReviewStep(d: JobDraft, onGoTo: (Int) -> Unit) {
    val starts = runCatching {
        d.toCreate(ZoneId.systemDefault()).startsAt
    }.getOrNull()
    ReviewBlock(R.string.post_step_what, { onGoTo(STEP_WHAT) }) {
        Text(d.title, style = MaterialTheme.typography.titleMedium)
        if (d.category.isNotEmpty()) Text(categoryLabel(d.category))
        if (d.description.isNotBlank()) Text(d.description)
    }
    ReviewBlock(R.string.post_step_where, { onGoTo(STEP_WHERE) }) {
        Text(listOf(d.area, d.landmark).filter { it.isNotBlank() }.joinToString(" — "))
        if (d.gpsAddress.isNotBlank()) Text(d.gpsAddress.uppercase())
    }
    ReviewBlock(R.string.post_step_when, { onGoTo(STEP_WHEN) }) {
        starts?.let { Text(formatWhen(it)) }
        Text(stringResource(R.string.post_hours_value, d.hours.toIntOrNull() ?: 0))
        Money.parse(d.pay)?.let { Text(payText(it, d.payUnit), color = MaterialTheme.colorScheme.primary) }
        Text(stringResource(R.string.post_slots_value, d.slots.toIntOrNull() ?: 1))
    }
}

@Composable
private fun ReviewBlock(title: Int, onEdit: () -> Unit, content: @Composable () -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        SectionHeading(stringResource(title), Modifier.padding(top = 12.dp))
        OutlinedButton(onClick = onEdit, modifier = Modifier.heightIn(min = 48.dp)) { Text(stringResource(R.string.post_change)) }
    }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) { content() }
}

private val previewDraft = JobDraft(
    title = "Weekend waiter", category = "hospitality", area = "Adum", landmark = "Behind Adum post office",
    date = LocalDate.now().plusDays(2).toString(), time = "08:00", hours = "8", pay = "80.50", slots = "2",
)

@Preview(showBackground = true)
@Composable
private fun PostWhatPreview() = WerkTheme { PostJobScreen(PostJobUiState(draft = previewDraft.copy(title = "", step = 0), errors = setOf(Field.TITLE)), PostJobActions()) }

@Preview(showBackground = true)
@Composable
private fun PostWhenPreview() = WerkTheme { PostJobScreen(PostJobUiState(draft = previewDraft.copy(step = 2)), PostJobActions()) }

@Preview(showBackground = true)
@Composable
private fun PostReviewPreview() = WerkTheme { PostJobScreen(PostJobUiState(draft = previewDraft.copy(step = 3), isOffline = true, error = R.string.post_offline), PostJobActions()) }

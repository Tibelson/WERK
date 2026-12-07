package com.werk.feature.post

import androidx.annotation.StringRes
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.R
import com.werk.core.data.DraftStore
import com.werk.core.data.JobDraft
import com.werk.core.data.PosterRepository
import com.werk.core.money.Money
import com.werk.core.network.ApiException
import com.werk.core.network.JobCreateDto
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.IOException
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId

enum class Field(@StringRes val message: Int) {
    TITLE(R.string.post_err_title),
    CATEGORY(R.string.post_err_category),
    AREA(R.string.post_err_area),
    DATE(R.string.post_err_date),
    TIME(R.string.post_err_time),
    HOURS(R.string.post_err_hours),
    PAY(R.string.post_err_pay),
    SLOTS(R.string.post_err_slots),
}

const val STEP_WHAT = 0
const val STEP_WHERE = 1
const val STEP_WHEN = 2
const val STEP_REVIEW = 3

/** What is wrong with [step] of the draft. Pure: the same rules run before posting. */
fun draftErrors(d: JobDraft, step: Int, now: LocalDateTime): Set<Field> = buildSet {
    when (step) {
        STEP_WHAT -> {
            if (d.title.trim().length !in 3..120) add(Field.TITLE)
            if (d.category.isBlank()) add(Field.CATEGORY)
        }
        STEP_WHERE -> if (d.area.isBlank()) add(Field.AREA)
        STEP_WHEN -> {
            val date = runCatching { LocalDate.parse(d.date) }.getOrNull()
            val time = parseTime(d.time)
            if (date == null || date.isBefore(now.toLocalDate())) add(Field.DATE)
            if (time == null) add(Field.TIME)
            if (date != null && time != null && !LocalDateTime.of(date, time).isAfter(now)) add(Field.TIME)
            if (d.hours.toIntOrNull() !in 1..24) add(Field.HOURS)
            if ((Money.parse(d.pay) ?: 0L) <= 0L) add(Field.PAY)
            if (d.slots.toIntOrNull() !in 1..50) add(Field.SLOTS)
        }
        STEP_REVIEW -> for (s in STEP_WHAT..STEP_WHEN) addAll(draftErrors(d, s, now))
    }
}

fun parseTime(t: String): LocalTime? {
    val m = Regex("""^(\d{1,2})[:.]?(\d{2})$""").matchEntire(t.trim()) ?: return null
    val h = m.groupValues[1].toInt(); val min = m.groupValues[2].toInt()
    return if (h in 0..23 && min in 0..59) LocalTime.of(h, min) else null
}

/** Draft → contract body. Money stays integer pesewas; time becomes an instant in the phone's zone (Ghana: UTC). */
fun JobDraft.toCreate(zone: ZoneId): JobCreateDto = JobCreateDto(
    title = title.trim(),
    category = category,
    description = description.trim().ifEmpty { null },
    payAmountPesewas = Money.parse(pay) ?: 0,
    payUnit = payUnit,
    area = area.trim(),
    landmark = landmark.trim().ifEmpty { null },
    gpsAddress = gpsAddress.trim().uppercase().ifEmpty { null },
    startsAt = LocalDateTime.of(LocalDate.parse(date), parseTime(time)).atZone(zone).toInstant().toString(),
    durationMinutes = (hours.toIntOrNull() ?: 1) * 60,
    slots = slots.toIntOrNull() ?: 1,
    requirements = requirements.trim().ifEmpty { null },
)

data class PostJobUiState(
    val draft: JobDraft = JobDraft(),
    val errors: Set<Field> = emptySet(),
    val isOffline: Boolean = false,
    val isPosting: Boolean = false,
    /** Set once posted; the screen navigates to the job's applicants. */
    val postedJobId: String? = null,
    @StringRes val error: Int? = null,
)

class PostJobViewModel(
    private val repo: PosterRepository,
    private val drafts: DraftStore,
    online: Flow<Boolean>,
    private val zone: ZoneId = ZoneId.systemDefault(),
    private val now: () -> LocalDateTime = { LocalDateTime.now(zone) },
) : ViewModel() {
    private val local = MutableStateFlow(
        PostJobUiState(draft = drafts.load() ?: JobDraft(date = now().toLocalDate().plusDays(1).toString())),
    )
    private var isOnline = true

    val state: StateFlow<PostJobUiState> = combine(local, online) { s, on -> isOnline = on; s.copy(isOffline = !on) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), local.value)

    fun update(d: JobDraft) {
        // Only clear errors the user has just fixed; keep the rest visible.
        local.update { it.copy(draft = d, errors = it.errors intersect draftErrors(d, d.step, now()), error = null) }
        drafts.save(d)
    }

    fun next() {
        val d = local.value.draft
        val errs = draftErrors(d, d.step, now())
        if (errs.isNotEmpty()) return local.update { it.copy(errors = errs) }
        val nd = d.copy(step = (d.step + 1).coerceAtMost(STEP_REVIEW))
        drafts.save(nd)
        local.update { it.copy(draft = nd, errors = emptySet()) }
    }

    /** True if it moved back a step; false means leave the wizard (the draft is kept). */
    fun back(): Boolean {
        val d = local.value.draft
        if (d.step == STEP_WHAT) return false
        val nd = d.copy(step = d.step - 1)
        drafts.save(nd)
        local.update { it.copy(draft = nd, errors = emptySet(), error = null) }
        return true
    }

    fun goTo(step: Int) {
        val nd = local.value.draft.copy(step = step)
        drafts.save(nd)
        local.update { it.copy(draft = nd, errors = emptySet()) }
    }

    fun post() {
        val s = local.value
        if (s.isPosting) return
        val errs = draftErrors(s.draft, STEP_REVIEW, now())
        if (errs.isNotEmpty()) {
            val first = (STEP_WHAT..STEP_WHEN).first { draftErrors(s.draft, it, now()).isNotEmpty() }
            return local.update { it.copy(draft = it.draft.copy(step = first), errors = draftErrors(s.draft, first, now())) }
        }
        if (!isOnline) return local.update { it.copy(error = R.string.post_offline) }
        local.update { it.copy(isPosting = true, error = null) }
        viewModelScope.launch {
            try {
                val id = repo.createJob(s.draft.toCreate(zone))
                drafts.clear()
                local.update { it.copy(isPosting = false, postedJobId = id) }
            } catch (e: IOException) {
                local.update { it.copy(isPosting = false, error = R.string.post_offline) }
            } catch (e: ApiException) {
                val msg = when (e.code) {
                    "NOT_ALLOWED" -> R.string.post_not_poster
                    "VALIDATION_FAILED" -> R.string.post_invalid
                    else -> R.string.error_generic
                }
                local.update { it.copy(isPosting = false, error = msg) }
            }
        }
    }
}

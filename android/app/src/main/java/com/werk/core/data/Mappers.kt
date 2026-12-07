package com.werk.core.data

import com.werk.core.database.AgreementEntity
import com.werk.core.database.ApplicationEntity
import com.werk.core.database.JobEntity
import com.werk.core.network.AgreementDto
import com.werk.core.network.ApplicationDto
import com.werk.core.network.CompletionDto
import com.werk.core.network.JobCompactDto
import com.werk.core.network.JobDto

/** A compact list row never wipes detail fields already stored. */
fun JobCompactDto.toEntity(existing: JobEntity?): JobEntity =
    existing?.copy(
        title = title, category = category, payAmountPesewas = payAmountPesewas, payUnit = payUnit,
        area = area, startsAt = startsAt, slotsRemaining = slotsRemaining,
        posterVerified = posterVerified, shortCode = shortCode ?: existing.shortCode,
    ) ?: JobEntity(
        id = id, title = title, category = category, payAmountPesewas = payAmountPesewas, payUnit = payUnit,
        area = area, startsAt = startsAt, slotsRemaining = slotsRemaining,
        posterVerified = posterVerified, shortCode = shortCode,
    )

fun JobDto.toEntity(existing: JobEntity?): JobEntity = JobEntity(
    id = id, title = title, category = category, payAmountPesewas = payAmountPesewas, payUnit = payUnit,
    area = area, startsAt = startsAt,
    slotsRemaining = slotsRemaining ?: existing?.slotsRemaining ?: slots,
    posterVerified = poster?.verified ?: existing?.posterVerified ?: false,
    shortCode = shortCode ?: existing?.shortCode,
    status = status, description = description, landmark = landmark,
    durationMinutes = durationMinutes, requirements = requirements,
    posterName = poster?.displayName ?: existing?.posterName,
    hasDetail = true,
    posterId = poster?.id ?: existing?.posterId,
    slots = slots,
)

fun ApplicationDto.toEntity(): ApplicationEntity = ApplicationEntity(
    id = id, jobId = jobId, workerId = workerId, status = status,
    agreementId = agreementId, createdAt = createdAt, syncError = null,
)

fun AgreementDto.toEntity(): AgreementEntity = AgreementEntity(
    id = id, jobId = jobId, workerId = workerId, posterId = posterId, jobTitle = jobTitle,
    shortCode = shortCode, payAmountPesewas = payAmountPesewas, payUnit = payUnit, startsAt = startsAt,
    durationMinutes = durationMinutes, locationText = locationText, contactPhone = contactPhone,
    acceptedAt = acceptedAt, canRate = canRate,
).withCompletion(completion)

fun AgreementEntity.withCompletion(c: CompletionDto?): AgreementEntity = if (c == null) this else copy(
    workerConfirmedAt = c.workerConfirmedAt,
    posterConfirmedAt = c.posterConfirmedAt,
    posterMarkedPaidAt = c.posterMarkedPaidAt,
    workerConfirmedPaidAt = c.workerConfirmedPaidAt,
    isComplete = c.isComplete,
    hasOpenReport = c.hasOpenReport,
)

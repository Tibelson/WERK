package com.werk.core.network

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

// Wire types for openapi.yaml. Field names stay snake_case on the wire.

@Serializable
data class OtpRequestResponse(
    @SerialName("retry_after_seconds") val retryAfterSeconds: Int? = null,
    @SerialName("dev_code") val devCode: String? = null,
)

@Serializable
data class MeDto(
    val id: String,
    val phone: String,
    val role: String,
    @SerialName("verification_tier") val verificationTier: String,
    val name: String? = null,
    val area: String? = null,
    val categories: List<String>? = null,
    val bio: String? = null,
    @SerialName("rating_avg") val ratingAvg: Double? = null,
    @SerialName("jobs_completed") val jobsCompleted: Int = 0,
)

/** PATCH /v1/me. Null fields are omitted (explicitNulls = false), so only what changed is sent. */
@Serializable
data class MeUpdateDto(
    val name: String? = null,
    val area: String? = null,
    val categories: List<String>? = null,
    val bio: String? = null,
)

@Serializable
data class DeviceTokenDto(val platform: String, val token: String)

@Serializable
data class VerificationDto(
    val id: String,
    @SerialName("id_type") val idType: String,
    val status: String,
)

@Serializable
data class JobCreateDto(
    val title: String,
    val category: String,
    val description: String? = null,
    @SerialName("pay_amount_pesewas") val payAmountPesewas: Long,
    @SerialName("pay_unit") val payUnit: String,
    val area: String,
    val landmark: String? = null,
    @SerialName("gps_address") val gpsAddress: String? = null,
    @SerialName("starts_at") val startsAt: String,
    @SerialName("duration_minutes") val durationMinutes: Int? = null,
    val slots: Int,
    val requirements: String? = null,
)

@Serializable
data class ApplicantDto(
    @SerialName("application_id") val applicationId: String,
    @SerialName("worker_id") val workerId: String,
    val name: String? = null,
    val status: String,
    @SerialName("verification_tier") val verificationTier: String = "phone",
    @SerialName("rating_avg") val ratingAvg: Double? = null,
    @SerialName("jobs_completed") val jobsCompleted: Int = 0,
    val message: String? = null,
    @SerialName("applied_at") val appliedAt: String? = null,
)

@Serializable
data class ApplicantPage(val items: List<ApplicantDto>, @SerialName("next_cursor") val nextCursor: String? = null)

@Serializable
data class RegisteredWorkerDto(
    val id: String,
    val name: String,
    @SerialName("phone_masked") val phoneMasked: String,
    val area: String,
    val categories: List<String> = emptyList(),
    val status: String,
    @SerialName("created_at") val createdAt: String,
)

@Serializable
data class RegisteredWorkerPage(
    val items: List<RegisteredWorkerDto>,
    @SerialName("next_cursor") val nextCursor: String? = null,
)

@Serializable
data class TokenPair(
    @SerialName("access_token") val accessToken: String,
    @SerialName("refresh_token") val refreshToken: String,
    @SerialName("expires_in") val expiresIn: Int,
    val user: MeDto? = null,
)

@Serializable
data class JobCompactDto(
    val id: String,
    val title: String,
    val category: String,
    @SerialName("pay_amount_pesewas") val payAmountPesewas: Long,
    @SerialName("pay_unit") val payUnit: String,
    val area: String,
    @SerialName("starts_at") val startsAt: String,
    @SerialName("slots_remaining") val slotsRemaining: Int = 0,
    @SerialName("poster_verified") val posterVerified: Boolean = false,
    @SerialName("short_code") val shortCode: String? = null,
)

@Serializable
data class PosterDto(
    val id: String? = null,
    @SerialName("display_name") val displayName: String? = null,
    val verified: Boolean = false,
)

@Serializable
data class JobDto(
    val id: String,
    val title: String,
    val category: String,
    val description: String? = null,
    @SerialName("pay_amount_pesewas") val payAmountPesewas: Long,
    @SerialName("pay_unit") val payUnit: String,
    val area: String,
    val landmark: String? = null,
    @SerialName("gps_address") val gpsAddress: String? = null,
    @SerialName("starts_at") val startsAt: String,
    @SerialName("duration_minutes") val durationMinutes: Int? = null,
    val slots: Int = 1,
    @SerialName("slots_remaining") val slotsRemaining: Int? = null,
    val requirements: String? = null,
    val status: String = "open",
    @SerialName("short_code") val shortCode: String? = null,
    val poster: PosterDto? = null,
)

@Serializable
data class JobPage(
    val items: List<JobCompactDto>,
    @SerialName("next_cursor") val nextCursor: String? = null,
)

@Serializable
data class ApplicationDto(
    val id: String,
    @SerialName("job_id") val jobId: String,
    @SerialName("worker_id") val workerId: String,
    val status: String,
    @SerialName("agreement_id") val agreementId: String? = null,
    @SerialName("created_at") val createdAt: String,
    val job: JobCompactDto? = null,
)

@Serializable
data class CompletionDto(
    @SerialName("worker_confirmed_at") val workerConfirmedAt: String? = null,
    @SerialName("poster_confirmed_at") val posterConfirmedAt: String? = null,
    @SerialName("poster_marked_paid_at") val posterMarkedPaidAt: String? = null,
    @SerialName("worker_confirmed_paid_at") val workerConfirmedPaidAt: String? = null,
    @SerialName("is_complete") val isComplete: Boolean = false,
    @SerialName("has_open_report") val hasOpenReport: Boolean = false,
)

@Serializable
data class AgreementDto(
    val id: String,
    @SerialName("job_id") val jobId: String,
    @SerialName("worker_id") val workerId: String,
    @SerialName("poster_id") val posterId: String? = null,
    @SerialName("job_title") val jobTitle: String? = null,
    @SerialName("short_code") val shortCode: String? = null,
    @SerialName("pay_amount_pesewas") val payAmountPesewas: Long,
    @SerialName("pay_unit") val payUnit: String,
    @SerialName("starts_at") val startsAt: String,
    @SerialName("duration_minutes") val durationMinutes: Int? = null,
    @SerialName("location_text") val locationText: String? = null,
    @SerialName("contact_phone") val contactPhone: String? = null,
    @SerialName("accepted_at") val acceptedAt: String,
    val completion: CompletionDto? = null,
    @SerialName("can_rate") val canRate: Boolean = false,
)

@Serializable
data class SyncOpDto(
    val id: String,
    val type: String,
    @SerialName("created_at") val createdAt: String? = null,
    val payload: JsonObject,
)

@Serializable
data class SyncPushRequest(val ops: List<SyncOpDto>)

@Serializable
data class SyncResultDto(
    val id: String,
    val status: String,
    val reason: String? = null,
    @SerialName("entity_type") val entityType: String? = null,
    val entity: JsonObject? = null,
)

@Serializable
data class SyncPushResponse(val results: List<SyncResultDto>)

@Serializable
data class ChangesDto(
    val jobs: List<JobDto> = emptyList(),
    val applications: List<ApplicationDto> = emptyList(),
    val agreements: List<AgreementDto> = emptyList(),
    @SerialName("next_cursor") val nextCursor: String,
    @SerialName("has_more") val hasMore: Boolean = false,
)

@Serializable
data class ErrorBody(val error: ErrorDetail)

@Serializable
data class ErrorDetail(val code: String, val message: String = "")

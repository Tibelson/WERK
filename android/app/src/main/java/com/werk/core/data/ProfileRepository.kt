package com.werk.core.data

import com.werk.core.auth.SessionStore
import com.werk.core.database.MeEntity
import com.werk.core.database.WerkDatabase
import com.werk.core.network.MeDto
import com.werk.core.network.MeUpdateDto
import com.werk.core.network.WerkApi
import kotlinx.coroutines.flow.Flow

/** What the profile screen edits. Mirrors MeUpdate in openapi.yaml. */
data class ProfileEdit(
    val name: String,
    val area: String,
    val categories: List<String>,
    val bio: String?,
)

/**
 * The signed-in user. Reads come from Room; edits are online-only (PATCH /v1/me
 * is not a sync op), and the server's answer is written back to Room.
 */
interface ProfileRepository {
    fun me(): Flow<MeEntity?>
    /** GET /v1/me → Room. Throws IOException offline. */
    suspend fun refreshMe()
    /** PATCH /v1/me with only the changed fields → Room. */
    suspend fun updateProfile(before: MeEntity?, edit: ProfileEdit)
    /** POST /v1/verifications, then refresh the tier. The ID number is not kept anywhere. */
    suspend fun submitVerification(idType: String, idNumber: String, jpeg: ByteArray)
    /**
     * DELETE /v1/me, then wipe this phone (Room, outbox, drafts, session). Push tokens are
     * deleted by the server, so nothing is unregistered here. Throws IOException offline and
     * ApiException (409 ACCOUNT_HAS_ACTIVE_WORK) when the server refuses; nothing is wiped then.
     */
    suspend fun deleteAccount()
}

class DefaultProfileRepository(
    private val db: WerkDatabase,
    private val api: WerkApi,
    private val session: SessionStore,
    /** Clears everything local; runs only after the server said 204. */
    private val wipeLocal: suspend () -> Unit = {},
) : ProfileRepository {
    override fun me() = db.me().observe()

    override suspend fun refreshMe() = save(api.getMe())

    override suspend fun updateProfile(before: MeEntity?, edit: ProfileEdit) {
        val diff = profileDiff(before, edit) ?: return
        save(api.updateMe(diff))
    }

    override suspend fun submitVerification(idType: String, idNumber: String, jpeg: ByteArray) {
        api.submitVerification(idType, idNumber, jpeg, consent = true)
        runCatching { refreshMe() }
    }

    override suspend fun deleteAccount() {
        api.deleteMe()
        wipeLocal()
    }

    private suspend fun save(dto: MeDto) {
        db.me().upsert(dto.toEntity())
        // Role is set on first sign-up only, but trust the server over the cached token claim.
        session.current?.let { if (it.role != dto.role) session.save(it.copy(role = dto.role)) }
    }
}

fun MeDto.toEntity() = MeEntity(
    id = id, phone = phone, role = role, verificationTier = verificationTier, name = name, area = area,
    categories = categories.orEmpty().joinToString(","), bio = bio, ratingAvg = ratingAvg, jobsCompleted = jobsCompleted,
)

/** Only the fields that changed (MeUpdate has minProperties: 1); null when nothing changed. */
fun profileDiff(before: MeEntity?, edit: ProfileEdit): MeUpdateDto? {
    val name = edit.name.trim().takeIf { it.isNotEmpty() && it != before?.name }
    val area = edit.area.trim().takeIf { it.isNotEmpty() && it != before?.area }
    val cats = edit.categories.distinct().take(5).takeIf { it.toSet() != before?.categoryList.orEmpty().toSet() }
    val bio = edit.bio?.trim()?.take(280)?.takeIf { it != (before?.bio ?: "") }
    if (name == null && area == null && cats == null && bio == null) return null
    return MeUpdateDto(name = name, area = area, categories = cats, bio = bio)
}

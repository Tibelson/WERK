package com.werk.feature

import com.werk.R
import com.werk.core.data.ProfileEdit
import com.werk.core.data.ProfileRepository
import com.werk.core.data.profileDiff
import com.werk.core.database.MeEntity
import com.werk.core.network.ApiException
import com.werk.feature.profile.ProfileContext
import com.werk.feature.profile.ProfileViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.IOException

@OptIn(ExperimentalCoroutinesApi::class)
class ProfileViewModelTest {
    private val ama = MeEntity("u", "+233241234567", "worker", "phone", name = "Ama", area = "Adum", categories = "events")

    class FakeProfile : ProfileRepository {
        val me = MutableStateFlow<MeEntity?>(null)
        var refreshError: Exception? = null
        var updateError: Exception? = null
        val updates = mutableListOf<ProfileEdit>()
        val verifications = mutableListOf<Pair<String, Int>>()
        override fun me() = me
        override suspend fun refreshMe() { refreshError?.let { throw it } }
        override suspend fun updateProfile(before: MeEntity?, edit: ProfileEdit) {
            updateError?.let { throw it }
            updates += edit
            me.value = before!!.copy(name = edit.name, area = edit.area, categories = edit.categories.joinToString(","), bio = edit.bio)
        }
        override suspend fun submitVerification(idType: String, idNumber: String, jpeg: ByteArray) {
            verifications += idType to jpeg.size
            me.value = me.value?.copy(verificationTier = "id_submitted")
        }
    }

    private val ctx = MutableStateFlow(ProfileContext("+233241234567", "worker", 0, true, null))

    @Before fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())
    @After fun tearDown() = Dispatchers.resetMain()

    @Test fun `loading then data then offline`() = runTest {
        val repo = FakeProfile()
        val vm = ProfileViewModel(repo, ctx, "srv")
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        assertNull(vm.state.value.me)
        repo.me.value = ama
        assertEquals("Ama", vm.state.value.me?.name)
        ctx.value = ctx.value.copy(online = false)
        assertTrue(vm.state.value.isOffline)
    }

    @Test fun `edit and save writes the profile and leaves edit mode`() = runTest {
        val repo = FakeProfile().apply { me.value = ama }
        val vm = ProfileViewModel(repo, ctx, "srv")
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        vm.startEdit()
        vm.onEdit(vm.state.value.edit!!.copy(area = "Kejetia"))
        vm.toggleCategory("cleaning")
        vm.save()
        assertEquals("Kejetia", repo.me.value?.area)
        assertEquals(listOf("events", "cleaning"), repo.me.value?.categoryList)
        assertNull(vm.state.value.edit)
        assertEquals(R.string.profile_saved, vm.state.value.message)
    }

    @Test fun `no more than five categories, a name is required, offline keeps the edit`() = runTest {
        val repo = FakeProfile().apply { me.value = ama }
        val vm = ProfileViewModel(repo, ctx, "srv")
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        vm.startEdit()
        listOf("retail", "cleaning", "moving", "errands", "other").forEach(vm::toggleCategory)
        assertEquals(5, vm.state.value.edit!!.categories.size)

        vm.onEdit(vm.state.value.edit!!.copy(name = " "))
        vm.save()
        assertEquals(R.string.profile_name_required, vm.state.value.error)

        vm.onEdit(vm.state.value.edit!!.copy(name = "Ama O."))
        ctx.value = ctx.value.copy(online = false)
        vm.save()
        assertEquals(R.string.profile_edit_offline, vm.state.value.error)
        assertTrue(repo.updates.isEmpty())

        ctx.value = ctx.value.copy(online = true)
        repo.updateError = ApiException(400, "VALIDATION_FAILED", "")
        vm.save()
        assertEquals(R.string.error_generic, vm.state.value.error)
        assertEquals("Ama O.", vm.state.value.edit?.name)
    }

    @Test fun `refresh offline is quiet`() = runTest {
        val repo = FakeProfile().apply { refreshError = IOException() }
        val vm = ProfileViewModel(repo, ctx, "srv")
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        assertNull(vm.state.value.error)
    }

    @Test fun `diff sends only changed fields`() {
        assertNull(profileDiff(ama, ProfileEdit("Ama", "Adum", listOf("events"), null)))
        val d = profileDiff(ama, ProfileEdit("Ama", "Kejetia", listOf("events"), "Hi"))!!
        assertNull(d.name); assertNull(d.categories)
        assertEquals("Kejetia", d.area); assertEquals("Hi", d.bio)
    }
}

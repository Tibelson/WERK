package com.werk.feature

import com.werk.R
import com.werk.core.image.fitJpeg
import com.werk.core.network.ApiException
import com.werk.feature.verify.VerifyViewModel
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
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.IOException

@OptIn(ExperimentalCoroutinesApi::class)
class VerifyViewModelTest {
    @Before fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())
    @After fun tearDown() = Dispatchers.resetMain()

    private fun vm(repo: ProfileViewModelTest.FakeProfile, online: MutableStateFlow<Boolean> = MutableStateFlow(true)) =
        VerifyViewModel(repo, online) { ByteArray(120_000) }

    @Test fun `needs number, photo and consent, then sends and forgets the number`() = runTest {
        val repo = ProfileViewModelTest.FakeProfile()
        val vm = vm(repo)
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        vm.onNumber("GHA-123456789-0")
        assertFalse(vm.state.value.canSubmit)
        vm.onPhoto("content://x")
        assertEquals(120_000, vm.state.value.photoBytes)
        assertFalse(vm.state.value.canSubmit)
        vm.submit()
        assertEquals(R.string.verify_consent_required, vm.state.value.error)
        assertTrue(repo.verifications.isEmpty())

        vm.onConsent(true)
        assertTrue(vm.state.value.canSubmit)
        vm.submit()
        assertEquals(listOf("ghana_card" to 120_000), repo.verifications)
        assertTrue(vm.state.value.done)
        assertEquals("", vm.state.value.idNumber)
    }

    @Test fun `offline cannot submit and server errors are explained`() = runTest {
        val online = MutableStateFlow(false)
        val repo = object : com.werk.core.data.ProfileRepository by ProfileViewModelTest.FakeProfile() {
            var error: Exception = ApiException(413, "IMAGE_TOO_LARGE", "")
            override suspend fun submitVerification(idType: String, idNumber: String, jpeg: ByteArray) { throw error }
        }
        val vm = VerifyViewModel(repo, online) { ByteArray(10) }
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        vm.onNumber("V1234567"); vm.onPhoto("p"); vm.onConsent(true)
        assertFalse(vm.state.value.canSubmit)
        online.value = true
        vm.submit()
        assertEquals(R.string.verify_too_large, vm.state.value.error)
        repo.error = IOException()
        vm.submit()
        assertEquals(R.string.error_network_action, vm.state.value.error)
        assertFalse(vm.state.value.done)
    }

    @Test fun `jpeg budget lowers quality before size and stays under 150 KB`() {
        val calls = mutableListOf<Pair<Int, Float>>()
        // Pretend bytes ≈ quality × scale² × 4 KB.
        val out = fitJpeg { q, s -> calls += q to s; ByteArray((q * s * s * 4096).toInt()) }
        assertTrue(out.size <= 150 * 1024)
        assertEquals(85 to 1f, calls.first())
        assertTrue(calls.takeWhile { it.second == 1f }.size == 5)
    }
}

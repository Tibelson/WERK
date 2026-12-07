package com.werk.feature

import com.werk.R
import com.werk.core.data.AgentRepository
import com.werk.core.data.WorkerRegistration
import com.werk.core.database.RegisteredWorkerEntity
import com.werk.core.database.WorkerStatus
import com.werk.core.network.ApiException
import com.werk.feature.agent.AgentViewModel
import com.werk.feature.agent.RegField
import com.werk.feature.agent.RegisterWorkerViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.IOException

@OptIn(ExperimentalCoroutinesApi::class)
class AgentViewModelsTest {
    class FakeAgent : AgentRepository {
        val rows = MutableStateFlow<List<RegisteredWorkerEntity>>(emptyList())
        val registered = mutableListOf<WorkerRegistration>()
        var refreshError: Exception? = null
        override fun workers() = rows
        override fun pendingCount() = rows.map { l -> l.count { it.status == WorkerStatus.PENDING_SYNC } }
        override suspend fun register(r: WorkerRegistration): String {
            registered += r
            rows.value = listOf(RegisteredWorkerEntity("id${registered.size}", r.name, "+23324****567", r.area, "", WorkerStatus.PENDING_SYNC, createdAt = "")) + rows.value
            return "id${registered.size}"
        }
        override suspend fun refresh() { refreshError?.let { throw it } }
        override suspend fun dismiss(id: String) { rows.value = rows.value.filterNot { it.id == id } }
        override fun syncNow() {}
    }

    @Before fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())
    @After fun tearDown() = Dispatchers.resetMain()

    @Test fun `register offline needs every field and consent, then queues once`() = runTest {
        val repo = FakeAgent()
        val vm = RegisterWorkerViewModel(repo, MutableStateFlow(false))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        vm.save()
        assertEquals(RegField.entries.toSet(), vm.state.value.errors)

        vm.onName("Akosua Boateng"); vm.onPhone("024 123 4567"); vm.onArea("Kejetia"); vm.toggleCategory("cleaning")
        assertEquals(setOf(RegField.CONSENT), vm.state.value.errors)
        vm.save()
        assertTrue(repo.registered.isEmpty())

        vm.onConsent(true)
        vm.save()
        val r = repo.registered.single()
        assertEquals("+233241234567", r.phone)
        assertEquals(listOf("cleaning"), r.categories)
        assertTrue(r.consent)
        assertEquals(true, vm.state.value.savedOffline)
    }

    @Test fun `list shows the waiting count, and an offline refresh keeps what is saved`() = runTest {
        val repo = FakeAgent().apply {
            rows.value = listOf(
                RegisteredWorkerEntity("a", "A", "m", "Adum", "", WorkerStatus.PENDING_SYNC, createdAt = ""),
                RegisteredWorkerEntity("b", "B", "m", "Adum", "", WorkerStatus.PENDING_CONFIRMATION, createdAt = ""),
                RegisteredWorkerEntity("c", "C", "m", "Adum", "", WorkerStatus.FAILED, "PHONE_TAKEN", ""),
            )
            refreshError = IOException()
        }
        val vm = AgentViewModel(repo, MutableStateFlow(false), MutableStateFlow(null))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { vm.state.collect {} }
        assertEquals(1, vm.state.value.waiting)
        assertEquals(3, vm.state.value.workers.size)
        assertEquals(R.string.error_network, vm.state.value.error)
        vm.dismiss("c")
        assertEquals(2, vm.state.value.workers.size)

        repo.refreshError = ApiException(403, "NOT_ALLOWED", "")
        vm.refresh()
        assertEquals(R.string.agent_not_agent, vm.state.value.error)
    }
}

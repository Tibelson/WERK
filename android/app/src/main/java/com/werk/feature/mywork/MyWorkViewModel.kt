package com.werk.feature.mywork

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.core.data.WerkRepository
import com.werk.core.database.AgreementEntity
import com.werk.core.database.ApplicationWithJob
import com.werk.core.database.OpStatus
import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class AgreementCard(
    val agreement: AgreementEntity,
    /** Queued, not yet answered by the server. */
    val pending: List<OutboxOp> = emptyList(),
    /** Answered "rejected"; shown until dismissed. */
    val rejected: List<OutboxOp> = emptyList(),
) {
    fun isPending(type: String) = pending.any { it.type == type }

    /** canRate comes from the server (both confirmed, not yet rated); hide it while a rating is queued. */
    val showRate: Boolean get() = agreement.canRate && !isPending(OpType.RATE) && rejected.none { it.type == OpType.RATE }
}

data class MyWorkUiState(
    val applications: List<ApplicationWithJob> = emptyList(),
    val upcoming: List<AgreementCard> = emptyList(),
    val completed: List<AgreementCard> = emptyList(),
    val isOffline: Boolean = false,
    val lastUpdated: Long? = null,
    val isLoading: Boolean = true,
    /** The same cards, seen from the poster's side (different labels and actions). */
    val isPoster: Boolean = false,
)

class MyWorkViewModel(
    private val repo: WerkRepository,
    online: Flow<Boolean>,
    private val isPoster: Boolean = false,
) : ViewModel() {

    val state: StateFlow<MyWorkUiState> = combine(
        repo.myApplications(),
        repo.myAgreements(),
        repo.outbox(),
        online,
        repo.lastUpdated(),
    ) { apps, agreements, outbox, isOnline, last ->
        val byTarget = outbox.groupBy { it.targetId }
        val cards = agreements.map { a ->
            val ops = byTarget[a.id].orEmpty()
            AgreementCard(a, ops.filter { it.status == OpStatus.PENDING }, ops.filter { it.status == OpStatus.REJECTED })
        }
        MyWorkUiState(
            applications = apps,
            upcoming = cards.filterNot { it.agreement.isComplete },
            completed = cards.filter { it.agreement.isComplete },
            isOffline = !isOnline,
            lastUpdated = last,
            isLoading = false,
            isPoster = isPoster,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), MyWorkUiState(isPoster = isPoster))

    init { repo.syncNow() }

    fun refresh() = repo.syncNow()
    fun confirmDone(agreementId: String) = viewModelScope.launch { repo.confirmDone(agreementId) }
    fun recordPaid(agreementId: String, declaration: String) =
        viewModelScope.launch { repo.recordPaid(agreementId, declaration) }
    fun report(agreementId: String, type: String, details: String?) =
        viewModelScope.launch { repo.report(agreementId, type, details) }
    fun rate(agreementId: String, stars: Int, comment: String?) =
        viewModelScope.launch { repo.rate(agreementId, stars, comment) }
    fun dismiss(opId: String) = viewModelScope.launch { repo.dismissOp(opId) }
}

package com.werk.feature.mywork

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.werk.core.data.WerkRepository
import com.werk.core.data.nowTicker
import com.werk.core.database.AgreementEntity
import com.werk.core.database.ApplicationWithJob
import com.werk.core.database.OpStatus
import com.werk.core.database.OpType
import com.werk.core.database.OutboxOp
import com.werk.core.ui.JobProgress
import com.werk.core.ui.NextAction
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.Instant

/** What a card offers: [main] is the next step and gets the ink button, [others] are outlined. */
data class CardSteps(val main: NextAction? = null, val others: List<NextAction> = emptyList())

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

    val pendingTypes: Set<String> get() = pending.map { it.type }.toSet()

    /** An open report, sent or still queued, is enough: there is nothing more to report. */
    val canReport: Boolean get() = !agreement.hasOpenReport && !isPending(OpType.REPORT)

    /**
     * The shared next steps. A poster may also say they paid before confirming the work, or while a report is
     * open; that is never the next step, so it is never the main one.
     */
    fun steps(isPoster: Boolean): CardSteps {
        val next = JobProgress.nextActions(agreement, !isPoster, pendingTypes, rejected.map { it.type }.toSet())
        val paidEarly = isPoster && NextAction.RecordPayment !in next &&
            agreement.posterMarkedPaidAt == null && !isPending(OpType.PAID)
        return CardSteps(next.firstOrNull(), next.drop(1) + if (paidEarly) listOf(NextAction.RecordPayment) else emptyList())
    }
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
    val now: Instant = Instant.EPOCH,
    /** False until this phone has loaded once: an empty list then says nothing about the user's work. */
    val hasSynced: Boolean = false,
)

class MyWorkViewModel(
    private val repo: WerkRepository,
    online: Flow<Boolean>,
    private val isPoster: Boolean = false,
    now: Flow<Long> = nowTicker(System::currentTimeMillis),
    synced: Flow<Boolean> = repo.lastUpdated().map { it != null },
) : ViewModel() {

    private val work: Flow<MyWorkUiState> = combine(
        repo.myApplications(),
        repo.myAgreements(),
        repo.outbox(),
        now,
    ) { apps, agreements, outbox, millis ->
        val byTarget = outbox.groupBy { it.targetId }
        val cards = agreements.map { a ->
            val ops = byTarget[a.id].orEmpty()
            AgreementCard(a, ops.filter { it.status == OpStatus.PENDING }, ops.filter { it.status == OpStatus.REJECTED })
        }
        MyWorkUiState(
            applications = apps,
            upcoming = cards.filterNot { it.agreement.isComplete },
            completed = cards.filter { it.agreement.isComplete },
            isLoading = false,
            isPoster = isPoster,
            now = Instant.ofEpochMilli(millis),
        )
    }

    val state: StateFlow<MyWorkUiState> = combine(work, online, repo.lastUpdated(), synced) { w, isOnline, last, done ->
        w.copy(isOffline = !isOnline, lastUpdated = last, hasSynced = done)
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

package com.werk.core.sync

import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

/** What the Snackbar says after a sync ("Application sent ✓"). */
sealed interface SyncEvent {
    data class Sent(val type: String) : SyncEvent
    data class Rejected(val type: String, val reason: String) : SyncEvent
}

class SyncEvents {
    private val flow = MutableSharedFlow<SyncEvent>(extraBufferCapacity = 16)
    val events: SharedFlow<SyncEvent> = flow.asSharedFlow()

    fun publish(report: SyncReport) {
        for ((op, r) in report.results) {
            flow.tryEmit(if (r.status == "ok") SyncEvent.Sent(op.type) else SyncEvent.Rejected(op.type, r.reason ?: ""))
        }
    }

}

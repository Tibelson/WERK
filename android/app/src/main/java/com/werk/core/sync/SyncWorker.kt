package com.werk.core.sync

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.werk.WerkApp
import com.werk.core.network.ApiException
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Push the outbox and pull changes whenever there is a network. Survives process death. */
class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val container = (applicationContext as WerkApp).container
        if (container.session.current == null) return Result.success()
        return try {
            val report = container.syncEngine.syncOnce()
            container.syncEvents.publish(report)
            Result.success()
        } catch (e: IOException) {
            Result.retry()
        } catch (e: ApiException) {
            // 401 after a failed refresh signs the user out; nothing to retry. 5xx: try later.
            if (e.httpStatus >= 500) Result.retry() else Result.success()
        }
    }
}

interface SyncScheduler {
    /** Run a sync as soon as there is a network. */
    fun syncNow()
}

class WorkSyncScheduler(private val context: Context) : SyncScheduler {
    private val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    override fun syncNow() {
        val request = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 10, TimeUnit.SECONDS)
            .build()
        // APPEND_OR_REPLACE rather than KEEP: an op queued while a sync is already
        // running must still get a run after it, or it would wait for the periodic pull.
        WorkManager.getInstance(context).enqueueUniqueWork(UNIQUE, ExistingWorkPolicy.APPEND_OR_REPLACE, request)
    }

    fun schedulePeriodic() {
        val request = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    fun cancelAll() {
        WorkManager.getInstance(context).cancelUniqueWork(UNIQUE)
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC)
    }

    private companion object {
        const val UNIQUE = "werk-sync"
        const val PERIODIC = "werk-sync-periodic"
    }
}

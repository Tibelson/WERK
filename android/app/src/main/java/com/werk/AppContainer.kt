package com.werk

import android.content.Context
import com.werk.core.auth.SessionStore
import com.werk.core.data.DefaultProfileRepository
import com.werk.core.data.DefaultWerkRepository
import com.werk.core.data.ProfileRepository
import com.werk.core.data.WerkRepository
import com.werk.core.database.WerkDatabase
import com.werk.core.network.NetworkMonitor
import com.werk.core.network.WerkApi
import com.werk.core.sync.RoomSyncStore
import com.werk.core.sync.SyncEngine
import com.werk.core.sync.SyncEvents
import com.werk.core.sync.WorkSyncScheduler
import okhttp3.Cache
import okhttp3.OkHttpClient
import java.io.File
import java.util.concurrent.TimeUnit

/** Manual DI: one graph, built once in [WerkApp]. Fewer dependencies than Hilt (docs/android.md §1). */
class AppContainer(context: Context) {
    private val app = context.applicationContext

    val session = SessionStore(app)
    val network = NetworkMonitor(app)
    val syncEvents = SyncEvents()
    val scheduler = WorkSyncScheduler(app)

    private val http = OkHttpClient.Builder()
        .cache(Cache(File(app.cacheDir, "http"), 2L * 1024 * 1024))
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()

    val api = WerkApi(BuildConfig.API_BASE_URL, http, session)
    val db = WerkDatabase.build(app)
    val syncEngine = SyncEngine(api, RoomSyncStore(db, WerkApi.defaultJson), WerkApi.defaultJson)

    val repository: WerkRepository =
        DefaultWerkRepository(db, api, session, scheduler, onSignedOut = { scheduler.cancelAll() })

    val photos = com.werk.core.image.PhotoLoader(app)

    val profile: ProfileRepository = DefaultProfileRepository(db, api, session)
}

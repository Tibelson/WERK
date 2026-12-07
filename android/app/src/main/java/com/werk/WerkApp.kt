package com.werk

import android.app.Application
import kotlinx.coroutines.launch

class WerkApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
        if (container.session.current != null) {
            container.scheduler.schedulePeriodic()
            container.scheduler.syncNow()
            // Tokens rotate; re-registering on start is safe (the server upserts by token).
            kotlinx.coroutines.MainScope().launch { container.push.register() }
        }
    }
}

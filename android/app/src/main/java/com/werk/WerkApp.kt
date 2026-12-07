package com.werk

import android.app.Application

class WerkApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
        if (container.session.current != null) {
            container.scheduler.schedulePeriodic()
            container.scheduler.syncNow()
        }
    }
}

package com.hyperlocalise.ota.sample

import android.app.Application
import android.content.Context
import com.hyperlocalise.ota.Hyperlocalise
import com.hyperlocalise.ota.OtaConfig

class SampleApplication : Application() {
    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(Hyperlocalise.wrap(base))
    }

    override fun onCreate() {
        super.onCreate()
        // Put your distribution's hash here to try the sample on a device.
        Hyperlocalise.init(this, OtaConfig(hash = "00000000000000000000000000000000"))
    }
}

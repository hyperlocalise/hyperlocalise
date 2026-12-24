package com.hyperlocalise.ota

import android.content.Context
import android.content.ContextWrapper
import android.content.res.Configuration
import android.content.res.Resources
import android.view.Display
import android.view.LayoutInflater
import java.util.Locale

/** Gives a component the released strings, in code, in Compose and in layouts. */
internal class OtaContextWrapper(
    base: Context,
    private val stringsFor: (Locale) -> AndroidStrings,
) : ContextWrapper(base) {
    private var otaResources: OtaResources? = null
    private var inflater: LayoutInflater? = null

    @Synchronized
    override fun getResources(): Resources {
        val base = super.getResources()
        val current = otaResources?.takeIf { it.isFor(base) } ?: OtaResources(base, stringsFor).also { otaResources = it }
        current.syncConfiguration()
        return current
    }

    override fun getSystemService(name: String): Any? {
        if (name != Context.LAYOUT_INFLATER_SERVICE) return super.getSystemService(name)
        return inflater ?: OtaLayoutInflater(LayoutInflater.from(baseContext), this).also { inflater = it }
    }

    // AppCompat makes a context of its own for night mode and per-app languages.
    override fun createConfigurationContext(overrideConfiguration: Configuration): Context =
        OtaContextWrapper(super.createConfigurationContext(overrideConfiguration), stringsFor)

    override fun createDisplayContext(display: Display): Context =
        OtaContextWrapper(super.createDisplayContext(display), stringsFor)
}

package com.hyperlocalise.ota

import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/** The released strings that lie over the bundled ones, for each locale the app has used. */
internal class StringOverlay(
    private val client: OtaClient,
    private val report: (OtaException) -> Unit,
    /** Called once for each locale the app starts to use. */
    private val onNewLocale: (Locale) -> Unit,
) {
    private val byLocale = ConcurrentHashMap<Locale, AndroidStrings>()

    /** The strings in use. The first call for a locale reads the saved release from the disk. */
    fun get(locale: Locale): AndroidStrings {
        byLocale[locale]?.let { return it }
        var isNew = false
        val strings = byLocale.computeIfAbsent(locale) {
            isNew = true
            client.savedStrings(it.otaTag()) ?: AndroidStrings.EMPTY
        }
        if (isNew) onNewLocale(locale)
        return strings
    }

    /** Downloads what is new for a locale. Runs on the background thread. */
    fun load(locale: Locale) {
        try {
            byLocale[locale] = client.loadStrings(locale.otaTag())
        } catch (error: OtaException) {
            when (error.code) {
                // Normal: the app's own strings are used for a language that is not released.
                OtaErrorCode.UNKNOWN_LOCALE -> byLocale[locale] = AndroidStrings.EMPTY
                OtaErrorCode.NOT_FOUND, OtaErrorCode.UNSUPPORTED_FORMAT -> {
                    byLocale[locale] = AndroidStrings.EMPTY
                    report(error)
                }
                else -> report(error)
            }
        }
    }

    fun loadAll() = byLocale.keys.forEach(::load)

    /** Goes back to what is saved, for a new visitor without a connection. */
    fun restoreAll() = byLocale.keys.forEach { locale ->
        byLocale[locale] = client.savedStrings(locale.otaTag()) ?: AndroidStrings.EMPTY
    }

    /** Shows the bundled strings again, after a distribution was revoked. */
    fun clear() = byLocale.keys.forEach { byLocale[it] = AndroidStrings.EMPTY }
}

package com.hyperlocalise.ota

import android.content.res.Resources
import android.icu.text.PluralRules
import android.icu.util.ULocale
import java.util.IllegalFormatException
import java.util.Locale

/** The app's resources with the released strings over the bundled ones. */
@Suppress("DEPRECATION") // The only public constructor. The assets and the configuration are the app's own.
internal class OtaResources(
    private val base: Resources,
    private val stringsFor: (Locale) -> AndroidStrings,
) : Resources(base.assets, base.displayMetrics, base.configuration) {

    /** False when the system replaced the assets, so this object can't be used any more. */
    fun isFor(resources: Resources): Boolean = resources === base && resources.assets === assets

    /** Follows changes that an activity handles itself, such as a rotation. */
    fun syncConfiguration() {
        if (configuration != base.configuration || displayMetrics != base.displayMetrics) {
            updateConfiguration(base.configuration, base.displayMetrics)
        }
    }

    /** The released text of a string, or null when the bundled one must be used. */
    fun releasedText(id: Int): CharSequence? {
        val released = strings().strings[nameOf(id, "string") ?: return null] ?: return null
        return released.toCharSequence().takeIf { fitsPlaceholders(released.text, super.getText(id).toString()) }
    }

    private fun releasedQuantityText(id: Int, quantity: Int): CharSequence? {
        val strings = strings()
        val forms = strings.plurals[nameOf(id, "plurals") ?: return null] ?: return null
        val rules = PluralRules.forLocale(ULocale.forLanguageTag(strings.locale))
        val released = forms[rules.select(quantity.toDouble())] ?: forms["other"] ?: return null
        val bundled = super.getQuantityText(id, quantity).toString()
        return released.toCharSequence().takeIf { fitsPlaceholders(released.text, bundled) }
    }

    override fun getText(id: Int): CharSequence = releasedText(id) ?: super.getText(id)

    override fun getText(id: Int, def: CharSequence?): CharSequence? =
        (if (id != 0) releasedText(id) else null) ?: super.getText(id, def)

    override fun getString(id: Int): String = getText(id).toString()

    override fun getString(id: Int, vararg formatArgs: Any?): String =
        format(releasedText(id), formatArgs) ?: super.getText(id).toString().format(locale(), *formatArgs)

    override fun getQuantityText(id: Int, quantity: Int): CharSequence =
        releasedQuantityText(id, quantity) ?: super.getQuantityText(id, quantity)

    override fun getQuantityString(id: Int, quantity: Int): String = getQuantityText(id, quantity).toString()

    override fun getQuantityString(id: Int, quantity: Int, vararg formatArgs: Any?): String =
        format(releasedQuantityText(id, quantity), formatArgs)
            ?: super.getQuantityText(id, quantity).toString().format(locale(), *formatArgs)

    override fun getTextArray(id: Int): Array<CharSequence> {
        val items = super.getTextArray(id)
        eachReleasedItem(id, items.size) { index, text -> items[index] = text.toCharSequence() }
        return items
    }

    override fun getStringArray(id: Int): Array<String> {
        val items = super.getStringArray(id)
        eachReleasedItem(id, items.size) { index, text -> items[index] = text.text }
        return items
    }

    private inline fun eachReleasedItem(id: Int, size: Int, use: (Int, OtaText) -> Unit) {
        val name = nameOf(id, "array") ?: return
        val strings = strings().strings
        for (index in 0 until size) strings["$name[$index]"]?.let { use(index, it) }
    }

    private fun locale(): Locale = configuration.locales[0]

    private fun strings() = stringsFor(locale())

    /** The name in a release, or null for another type, an unknown ID or one of Android's own. */
    private fun nameOf(id: Int, type: String): String? = try {
        if (id ushr PACKAGE_SHIFT == ANDROID_PACKAGE || getResourceTypeName(id) != type) {
            null
        } else {
            resourceName(getResourceEntryName(id))
        }
    } catch (_: NotFoundException) {
        null
    }

    /** Null when the released text doesn't fit the arguments. */
    private fun format(released: CharSequence?, formatArgs: Array<out Any?>): String? = try {
        released?.toString()?.format(locale(), *formatArgs)
    } catch (_: IllegalFormatException) {
        null
    }

    private companion object {
        const val PACKAGE_SHIFT = 24
        const val ANDROID_PACKAGE = 0x01
    }
}

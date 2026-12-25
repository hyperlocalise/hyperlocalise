package com.hyperlocalise.ota

import java.util.Locale

private val TRADITIONAL_CHINESE_REGIONS = setOf("tw", "hk", "mo")
private val REGION = Regex("[a-z]{2}|[0-9]{3}")
private val SCRIPT = Regex("[a-z]{4}")

private class LocaleParts(val locale: String) {
    val tag: String = locale.replace('_', '-').lowercase(Locale.ROOT)
    private val subtags = tag.split("-")

    /** Norwegian Bokmål is written as both `nb` and `no`. */
    val language: String = subtags.first().let { if (it == "nb") "no" else it }
    val region: String = subtags.drop(1).firstOrNull(REGION::matches).orEmpty()

    /** Four letters, or empty when the tag does not say. Chinese always has one. */
    val script: String = subtags.drop(1).firstOrNull(SCRIPT::matches) ?: when {
        language != "zh" -> ""
        region in TRADITIONAL_CHINESE_REGIONS -> "hant"
        else -> "hans"
    }
}

/**
 * The release locale for an app locale: a mapping rule, then the same locale ignoring case and
 * `_` or `-`, then the same language, in the same script when there is one. The JavaScript and
 * iOS SDKs follow the same rules: see `apps/ota-js/test-vectors/locale.json`.
 */
internal fun resolveLocale(languages: List<String>, mapping: Map<String, String>, requested: String): String? {
    mapping[requested]?.let { if (it in languages) return it }

    val wanted = LocaleParts(requested)
    val candidates = languages.map(::LocaleParts)
    candidates.firstOrNull { it.tag == wanted.tag }?.let { return it.locale }

    val sameLanguage = candidates.filter { it.language == wanted.language }
    val closest = sameLanguage.filter { it.script == wanted.script }.ifEmpty { sameLanguage }
    // The same region, then the bare language or its "default" region (fr is fr-FR).
    val match = closest.firstOrNull { wanted.region.isNotEmpty() && it.region == wanted.region }
        ?: closest.firstOrNull { '-' !in it.tag }
        ?: closest.firstOrNull { it.region == it.language }
        ?: closest.firstOrNull()
    return match?.locale
}

/** Without extensions: Android 14 adds a reader's regional preferences, as in `en-US-u-mu-celsius`. */
internal fun Locale.otaTag(): String = stripExtensions().toLanguageTag()

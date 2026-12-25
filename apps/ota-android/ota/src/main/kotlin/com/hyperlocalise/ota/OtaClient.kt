package com.hyperlocalise.ota

/** A new release, or another distribution after an experiment changed the visitor's version. */
public class OtaChangeEvent internal constructor(
    /** The distribution now in use. */
    public val hash: String,
    public val previousHash: String,
    /** Unix seconds of the release. */
    public val timestamp: Long,
    public val previousTimestamp: Long,
    public val manifest: OtaManifest,
)

/**
 * Reads the releases of a distribution, or of the visitor's version in an experiment. Behaves as
 * `apps/ota-js/src/client.ts`. Everything but [savedStrings] and [savedExperiment] can use the
 * network and must run on one background thread.
 */
internal class OtaClient(
    private val hash: String,
    private val baseUrls: List<String>,
    experimentConfig: OtaExperimentConfig?,
    private val environment: OtaEnvironment,
    private val onChange: (OtaChangeEvent) -> Unit,
) {
    private class InUse(val hash: String, val timestamp: Long)

    private class Loaded(val distribution: Distribution, val manifest: OtaManifest, val changed: Boolean)

    private val main = createDistribution(null)
    private val packs = HashMap<OtaExperiment.Pack, Distribution>()
    private var inUse: InUse? = null

    private val origins = experimentConfig?.baseUrl?.let { listOf(it.trimEnd('/')) } ?: EXPERIMENT_BASE_URLS
    private val experiment = experimentConfig?.let {
        ExperimentClient(it, origins, "hlota:v1:$hash:experiment", environment) { pack ->
            val distribution = distributionOf(pack)
            if (distribution !== main) distribution.forget()
        }
    }

    /** The languages an app can offer. They do not depend on the visitor's version. */
    fun getLocales(): List<String> = main.getManifest(false).languages

    /** The visitor's version. Null when Hyperlab gave no answer. */
    fun getExperiment(): OtaExperiment? = experiment?.get(false)

    /** The next [load] asks for this visitor. */
    fun setVisitor(targetingKey: String, attributes: Map<String, Any?>) {
        experiment?.setVisitor(targetingKey, attributes)
    }

    /** Looks for a release. True when the release or the distribution in use changed. */
    fun check(force: Boolean): Boolean = load(force).changed

    /** The strings of an app's locale, downloaded when they are new. */
    fun loadStrings(locale: String): AndroidStrings {
        val loaded = load(false)
        return try {
            readStrings(loaded.distribution, loaded.manifest, locale)
        } catch (error: OtaException) {
            if (loaded.distribution === main) throw error
            environment.report(error)
            readStrings(main, main.getManifest(false), locale)
        }
    }

    /** The same from storage only. Can run on any thread, next to a download. */
    fun savedStrings(locale: String): AndroidStrings? {
        val pack = savedExperiment()?.pack?.takeIf { it.hash != hash }
        // New objects, because the ones above belong to the background thread.
        return listOfNotNull(pack?.let(::createDistribution), createDistribution(null))
            .firstNotNullOfOrNull { savedStrings(it, locale) }
    }

    fun savedExperiment(): OtaExperiment? = experiment?.savedAnswer()

    private fun savedStrings(distribution: Distribution, locale: String): AndroidStrings? {
        val manifest = distribution.saved()?.takeIf { it.format == OtaManifest.FORMAT_ANDROID_XML } ?: return null
        val resolved = resolveLocale(manifest.languages, manifest.languageMapping, locale) ?: return null
        val files = manifest.content[resolved].orEmpty().map { path ->
            OtaFile(path, distribution.savedFile(path) ?: return null)
        }
        return try {
            AndroidStrings.parse(resolved, files)
        } catch (error: OtaException) {
            environment.report(error)
            null
        }
    }

    private fun readStrings(distribution: Distribution, manifest: OtaManifest, locale: String): AndroidStrings {
        if (manifest.format != OtaManifest.FORMAT_ANDROID_XML) {
            throw OtaException(
                OtaErrorCode.UNSUPPORTED_FORMAT,
                "The Android SDK needs a distribution in the Android XML format, and this one is ${manifest.format}",
            )
        }
        val resolved = resolveLocale(manifest.languages, manifest.languageMapping, locale)
            ?: throw OtaException(OtaErrorCode.UNKNOWN_LOCALE, "Locale $locale is not in this distribution")
        val files = manifest.content[resolved].orEmpty().map { path ->
            OtaFile(path, distribution.loadFile(path, manifest.timestamp))
        }
        return AndroidStrings.parse(resolved, files)
    }

    private fun distributionOf(pack: OtaExperiment.Pack): Distribution =
        if (pack.hash == hash) main else packs.getOrPut(pack) { createDistribution(pack) }

    /** The distribution of a version, or the default one for null. */
    private fun createDistribution(pack: OtaExperiment.Pack?): Distribution {
        if (pack == null) return Distribution(hash, baseUrls, environment)
        val packBaseUrls = pack.baseUrl?.let { listOf(it.trimEnd('/')) } ?: origins.map { "$it/ota" }
        return Distribution(pack.hash, packBaseUrls, environment)
    }

    /** The distribution of the visitor's version when it can be read, else the default one. */
    private fun load(force: Boolean): Loaded {
        val chosen = experiment?.get(force)?.pack?.let(::distributionOf)
        if (chosen != null && chosen !== main) {
            try {
                return loadManifest(chosen, force)
            } catch (error: OtaException) {
                environment.report(error)
            }
        }
        try {
            return loadManifest(main, force)
        } catch (error: OtaException) {
            if (error.code == OtaErrorCode.NOT_FOUND) inUse = null
            throw error
        }
    }

    private fun loadManifest(distribution: Distribution, force: Boolean): Loaded {
        val previous = inUse ?: distribution.saved()?.let { InUse(distribution.hash, it.timestamp) }
        val manifest = distribution.getManifest(force)
        inUse = InUse(distribution.hash, manifest.timestamp)
        if (previous == null || (previous.hash == distribution.hash && previous.timestamp == manifest.timestamp)) {
            return Loaded(distribution, manifest, changed = false)
        }
        onChange(OtaChangeEvent(distribution.hash, previous.hash, manifest.timestamp, previous.timestamp, manifest))
        return Loaded(distribution, manifest, changed = true)
    }

    internal companion object {
        val EXPERIMENT_BASE_URLS: List<String> =
            listOf("https://public-api.hyperlocalise.com", "https://api.hyperlocalise.com")
    }
}

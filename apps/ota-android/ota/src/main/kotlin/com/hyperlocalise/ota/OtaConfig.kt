package com.hyperlocalise.ota

/** The connections on which the SDK may download. */
public enum class OtaNetworkType { ALL, WIFI, CELLULAR }

public fun interface OtaErrorListener {
    public fun onError(error: OtaException)
}

public class OtaConfig @JvmOverloads constructor(
    /** The distribution's 32-character public hash, from the project's CDN settings. */
    hash: String,
    /** Which connections may be used. Saved strings are used on every connection. */
    public val networkType: OtaNetworkType = OtaNetworkType.ALL,
    /** How often to look for a release. At least [MIN_POLL_INTERVAL_MS]. */
    pollIntervalMs: Long = MIN_POLL_INTERVAL_MS,
    /** Loads the distribution of the visitor's version in a Hyperlab experiment. */
    public val experiment: OtaExperimentConfig? = null,
    /** URL in front of the hash. Set it to the public URL of your own bucket. */
    public val baseUrl: String = DEFAULT_BASE_URL,
    /** Tried in order when [baseUrl] can't be reached or answers with a 5xx. */
    public val fallbackBaseUrls: List<String> =
        if (baseUrl == DEFAULT_BASE_URL) listOf("https://api.hyperlocalise.com/ota") else emptyList(),
    /** For each connection attempt, and for each wait for data. */
    public val timeoutMs: Int = DEFAULT_TIMEOUT_MS,
    /** Called on the main thread. The app keeps its saved or bundled strings. */
    public val onError: OtaErrorListener? = null,
) {
    public val hash: String = hash.trim()
    public val pollIntervalMs: Long = maxOf(pollIntervalMs, MIN_POLL_INTERVAL_MS)

    init {
        require(Regex("[A-Za-z0-9_-]+").matches(this.hash)) { "hash must be the distribution's public hash" }
    }

    public companion object {
        public const val DEFAULT_BASE_URL: String = "https://public-api.hyperlocalise.com/ota"
        public const val DEFAULT_TIMEOUT_MS: Int = 10_000

        /** 15 minutes. The CDN keeps releases for an hour, so asking more often only adds load. */
        public const val MIN_POLL_INTERVAL_MS: Long = 15 * 60 * 1000L
    }
}

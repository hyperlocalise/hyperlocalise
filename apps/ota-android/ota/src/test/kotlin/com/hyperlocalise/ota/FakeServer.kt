package com.hyperlocalise.ota

import org.json.JSONObject
import java.io.IOException
import java.net.URI

internal const val HASH = "00000000000000000000000000000000"
internal const val PACK = "11111111111111111111111111111111"
internal const val CDN = "https://cdn.test"
internal const val MINUTE = 60_000L

internal class MemoryStorage : OtaStorage {
    val values = HashMap<String, String>()

    override fun read(key: String): String? = values[key]

    override fun write(key: String, value: String) {
        values[key] = value
    }

    override fun remove(key: String) {
        values.remove(key)
    }
}

/** The CDN and Hyperlab, with a clock the test moves. */
internal class FakeServer : OtaTransport {
    class Release(val timestamp: Long, val format: String, val texts: Map<String, String>)

    val requests = ArrayList<OtaRequest>()
    val releases = HashMap<String, Release>()
    val storage = MemoryStorage()
    val errors = ArrayList<OtaException>()
    val changes = ArrayList<OtaChangeEvent>()
    var now = 1_800_000_000_000L
    var isOnline = true
    val brokenHosts = HashSet<String>()

    /** Hyperlab's status and body, for the asked targeting key. */
    var evaluate: (String) -> Pair<Int, String> = { 404 to "" }

    fun publish(hash: String, timestamp: Long, vararg texts: Pair<String, String>, format: String = "android-xml") {
        releases[hash] = Release(timestamp, format, texts.toMap())
    }

    /** A new client is a new start of the app. */
    fun startClient(experiment: OtaExperimentConfig? = null) = OtaClient(
        HASH, listOf(CDN, "https://fallback.test"), experiment,
        OtaEnvironment(this, storage, 15 * MINUTE, { now }, { errors += it }),
    ) { changes += it }

    override fun send(request: OtaRequest): OtaResponse {
        requests += request
        val uri = URI(request.url)
        if (!isOnline) throw IOException("offline")
        if (uri.host in brokenHosts) return OtaResponse(503, "")
        if (request.body != null) {
            val visitor = JSONObject(request.body).getJSONObject("context").getString("targetingKey")
            return evaluate(visitor).let { OtaResponse(it.first, it.second) }
        }
        val path = uri.path.removePrefix("/ota").removePrefix("/")
        val release = releases[path.substringBefore('/')] ?: return OtaResponse(404, "")
        return OtaResponse(200, if (path.endsWith("/manifest.json")) manifest(release) else content(release, path))
    }

    private fun manifest(release: Release) = JSONObject()
        .put("schema_version", 1).put("format", release.format).put("timestamp", release.timestamp)
        .put("files", listOf("/strings.xml")).put("languages", release.texts.keys.toList())
        .put("language_mapping", JSONObject())
        .put("content", JSONObject(release.texts.keys.associateWith { listOf("/content/$it/strings.xml") }))
        .toString()

    private fun content(release: Release, path: String): String {
        val locale = path.split('/')[2]
        return "<resources><string name=\"title\">${release.texts.getValue(locale)}</string></resources>"
    }
}

internal fun AndroidStrings?.title(): String? = this?.strings?.get("title")?.text

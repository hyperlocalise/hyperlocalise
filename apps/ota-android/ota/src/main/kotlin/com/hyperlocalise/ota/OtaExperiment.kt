package com.hyperlocalise.ota

import java.net.URLEncoder
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** Loads the distribution of the visitor's version in a Hyperlab experiment. */
public class OtaExperimentConfig @JvmOverloads constructor(
    /** A Hyperlab API key (`hlk_...`). It can only read flags, so it can ship in an app. */
    public val apiKey: String,
    /** The flag the experiment's versions turn on. */
    public val flagKey: String,
    /** A stable visitor or user ID. The same ID always gets the same version. */
    public val targetingKey: String,
    /** What the experiment's audience rules read, such as `country` or `plan`. */
    public val attributes: Map<String, Any?> = emptyMap(),
    /** Origin that evaluates flags. Defaults to the Hyperlocalise API. */
    public val baseUrl: String? = null,
)

/** What Hyperlab answered for the visitor. */
public class OtaExperiment internal constructor(
    public val flagKey: String,
    /** Null when the visitor is not in the experiment. */
    public val variant: String?,
    /** The flag's value: a Boolean, Number, String, Map, List or null. */
    public val value: Any?,
    public val reason: String?,
    /** The version's distribution. Null when the version uses the default one. */
    internal val pack: Pack?,
) {
    internal data class Pack(val hash: String, val baseUrl: String?)

    internal companion object {
        private val HASH = Regex("[A-Za-z0-9_-]+")

        fun parse(flagKey: String, body: String): OtaExperiment {
            val json = try {
                JSONObject(body)
            } catch (error: JSONException) {
                throw OtaException(OtaErrorCode.INVALID_CONTENT, "Hyperlab's answer is not valid JSON", cause = error)
            }
            if (!json.has("value")) {
                throw OtaException(OtaErrorCode.INVALID_CONTENT, "Hyperlab's answer has no flag value")
            }
            val ota = json.optJSONObject("metadata")?.optJSONObject("ota")
            val hash = (ota?.opt("hash") as? String)?.takeIf(HASH::matches)
            return OtaExperiment(
                flagKey = flagKey,
                variant = json.opt("variant") as? String,
                value = plainValue(json.opt("value")),
                reason = json.opt("reason") as? String,
                pack = hash?.let { Pack(it, (ota?.opt("baseUrl") as? String)?.takeIf(String::isNotEmpty)) },
            )
        }

        private fun plainValue(value: Any?): Any? = when (value) {
            JSONObject.NULL -> null
            is JSONObject -> value.keys().asSequence().associateWith { plainValue(value.opt(it)) }
            is JSONArray -> (0 until value.length()).map { plainValue(value.opt(it)) }
            else -> value
        }
    }
}

internal fun evaluationPath(flagKey: String): String =
    "/ofrep/v1/evaluate/flags/" + URLEncoder.encode(flagKey, "UTF-8").replace("+", "%20")

/** The request body, with sorted attributes so equal visitors give equal text. */
internal fun evaluationBody(targetingKey: String, attributes: Map<String, Any?>): String {
    val context = attributes.toSortedMap().apply { put("targetingKey", targetingKey) }
    return """{"context":${jsonText(context)}}"""
}

private fun jsonText(value: Any?): String = when (value) {
    null -> "null"
    is Boolean -> value.toString()
    is Number -> JSONObject.numberToString(value)
    is Map<*, *> -> value.entries.sortedBy { it.key.toString() }
        .joinToString(",", "{", "}") { (key, item) -> JSONObject.quote(key.toString()) + ":" + jsonText(item) }
    is Iterable<*> -> value.joinToString(",", "[", "]", transform = ::jsonText)
    is Array<*> -> jsonText(value.asList())
    else -> JSONObject.quote(value.toString())
}

/**
 * Asks Hyperlab which version the visitor gets, and keeps the answer. The rules are in
 * `apps/ota-js/test-vectors/README.md`. Not thread-safe, except [setVisitor].
 */
internal class ExperimentClient(
    private val config: OtaExperimentConfig,
    private val origins: List<String>,
    private val storageKey: String,
    private val environment: OtaEnvironment,
    /** Called when the visitor stops using a version's distribution. */
    private val onPackLeft: (OtaExperiment.Pack) -> Unit,
) {
    private class Visitor(val targetingKey: String, attributes: Map<String, Any?>) {
        val body = evaluationBody(targetingKey, attributes)
    }

    private class Saved(
        val answer: OtaExperiment,
        val response: String,
        val visitor: String,
        val body: String,
        val answeredAt: Long,
    )

    private val storage = environment.storage

    @Volatile
    private var visitor = Visitor(config.targetingKey, config.attributes)

    private var saved: Saved? = null
    private var refused: Pair<String, Long>? = null
    private var isRestored = false

    fun setVisitor(targetingKey: String, attributes: Map<String, Any?>) {
        visitor = Visitor(targetingKey, attributes)
    }

    /** The stored answer for this visitor, whatever its age. Can run next to [get]. */
    fun savedAnswer(): OtaExperiment? = readSaved()?.takeIf { it.visitor == visitor.targetingKey }?.answer

    /** The visitor's answer, or null when Hyperlab gave none. */
    fun get(force: Boolean): OtaExperiment? {
        restore()
        val asked = visitor
        val now = environment.now()
        fun isFresh(at: Long) = !force && now - at in 0 until environment.pollIntervalMs
        saved?.let { if (it.body == asked.body && isFresh(it.answeredAt)) return it.answer }
        refused?.let { (body, at) -> if (body == asked.body && isFresh(at)) return null }
        try {
            val response = ask(asked.body)
            val answer = OtaExperiment.parse(config.flagKey, response)
            // Someone else may have signed in while Hyperlab answered.
            if (visitor === asked) {
                refused = null
                replace(Saved(answer, response, asked.targetingKey, asked.body, environment.now()))
            }
            return answer
        } catch (error: OtaException) {
            environment.report(error)
            if (isRefusal(error)) {
                if (visitor === asked) {
                    refused = asked.body to environment.now()
                    replace(null)
                }
                return null
            }
            return saved?.takeIf { it.visitor == asked.targetingKey }?.answer
        }
    }

    private fun ask(body: String): String = environment.transport.requestFirst(
        origins.map { OtaRequest(it + evaluationPath(config.flagKey), body, mapOf("X-API-Key" to config.apiKey)) },
    )

    /** Hyperlab said no, so asking again soon or keeping an old answer would be wrong. */
    private fun isRefusal(error: OtaException): Boolean =
        error.code == OtaErrorCode.HTTP_ERROR && error.status in 400..499 && error.status != 408 && error.status != 429

    private fun replace(next: Saved?) {
        val left = saved?.answer?.pack
        saved = next
        if (next == null) {
            storage.remove(storageKey)
        } else {
            val json = JSONObject()
                .put("flagKey", config.flagKey)
                .put("response", next.response)
                .put("visitor", next.visitor)
                .put("body", next.body)
                .put("answeredAt", next.answeredAt)
            storage.write(storageKey, json.toString())
        }
        if (left != null && left.hash != next?.answer?.pack?.hash) onPackLeft(left)
    }

    private fun restore() {
        if (isRestored) return
        isRestored = true
        saved = readSaved()
    }

    private fun readSaved(): Saved? {
        try {
            val json = JSONObject(storage.read(storageKey) ?: return null)
            if (json.getString("flagKey") != config.flagKey) return null
            val response = json.getString("response")
            return Saved(
                OtaExperiment.parse(config.flagKey, response),
                response,
                json.getString("visitor"),
                json.getString("body"),
                json.getLong("answeredAt"),
            )
        } catch (_: JSONException) {
            return null
        } catch (_: OtaException) {
            return null
        }
    }
}

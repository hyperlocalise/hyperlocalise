package com.hyperlocalise.ota

import java.net.HttpURLConnection
import java.net.URI
import org.json.JSONException
import org.json.JSONObject

internal class OtaEnvironment(
    val transport: OtaTransport,
    val storage: OtaStorage,
    val pollIntervalMs: Long,
    val now: () -> Long,
    val report: (OtaException) -> Unit,
)

/** One distribution's manifest and files, kept in storage under its hash. Not thread-safe. */
internal class Distribution(
    val hash: String,
    private val baseUrls: List<String>,
    private val environment: OtaEnvironment,
) {
    private class Saved(val manifest: OtaManifest, val fetchedAt: Long)

    private val storage = environment.storage
    private val manifestKey = "hlota:v1:$hash:manifest"
    private var current: Saved? = null
    private var isRestored = false

    /** The release kept from an earlier request or app start. */
    fun saved(): OtaManifest? {
        restore()
        return current?.manifest
    }

    fun getManifest(force: Boolean): OtaManifest {
        restore()
        val before = current
        val now = environment.now()
        if (!force && before != null && now - before.fetchedAt in 0 until environment.pollIntervalMs) {
            return before.manifest
        }
        return try {
            fetchManifest()
        } catch (error: OtaException) {
            if (error.code == OtaErrorCode.NOT_FOUND) {
                forget()
                throw error
            }
            if (before == null) throw error
            environment.report(error)
            before.manifest
        }
    }

    fun loadFile(path: String, timestamp: Long): String {
        val stored = storedFile(path)
        if (stored?.first == timestamp) return stored.second
        val body = try {
            request(path, "t=$timestamp")
        } catch (error: OtaException) {
            // An older release beats no strings at all.
            if (stored == null || error.code == OtaErrorCode.NOT_FOUND) throw error
            environment.report(error)
            return stored.second
        }
        storage.write(contentKey(path), JSONObject().put("timestamp", timestamp).put("body", body).toString())
        return body
    }

    /** A file kept from this release or an older one. */
    fun savedFile(path: String): String? = storedFile(path)?.second

    fun forget() {
        restore()
        val paths = current?.manifest?.content?.values?.flatten().orEmpty()
        current = null
        storage.remove(manifestKey)
        paths.forEach { storage.remove(contentKey(it)) }
    }

    private fun fetchManifest(): OtaManifest {
        // Rounded, so apps share the CDN's copy and still see a release within one interval.
        val body = request("/manifest.json", "t=${environment.now() / environment.pollIntervalMs}")
        val fetched = Saved(OtaManifest.parse(body), environment.now())
        current = fetched
        val stored = JSONObject().put("fetchedAt", fetched.fetchedAt).put("manifest", body)
        storage.write(manifestKey, stored.toString())
        return fetched.manifest
    }

    private fun restore() {
        if (isRestored) return
        isRestored = true
        val stored = storage.read(manifestKey) ?: return
        try {
            val json = JSONObject(stored)
            current = Saved(OtaManifest.parse(json.getString("manifest")), json.getLong("fetchedAt"))
        } catch (_: JSONException) {
            // Damaged, so the next request replaces it.
        } catch (_: OtaException) {
        }
    }

    private fun storedFile(path: String): Pair<Long, String>? = try {
        storage.read(contentKey(path))?.let(::JSONObject)?.let { it.getLong("timestamp") to it.getString("body") }
    } catch (_: JSONException) {
        null
    }

    private fun request(path: String, query: String): String {
        val encodedPath = URI(null, null, path, null).toASCIIString()
        try {
            return environment.transport.requestFirst(baseUrls.map { OtaRequest("$it/$hash$encodedPath?$query") })
        } catch (error: OtaException) {
            if (error.status != HttpURLConnection.HTTP_NOT_FOUND) throw error
            throw OtaException(
                OtaErrorCode.NOT_FOUND,
                "OTA distribution not found or revoked",
                status = error.status,
                url = error.url,
            )
        }
    }

    private fun contentKey(path: String) = "hlota:v1:$hash:content:$path"
}

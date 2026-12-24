package com.hyperlocalise.ota

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** What a release holds. Read from `manifest.json`. */
public class OtaManifest internal constructor(
    /** `android-xml`, `json` or `ios-strings`. */
    public val format: String,
    public val files: List<String>,
    /** The locales apps may load. */
    public val languages: List<String>,
    /** App locale to release locale. */
    public val languageMapping: Map<String, String>,
    /** Unix seconds of the release. Changes on every release. */
    public val timestamp: Long,
    /** Release locale to file paths. */
    public val content: Map<String, List<String>>,
) {
    internal companion object {
        const val FORMAT_ANDROID_XML: String = "android-xml"
        private const val SCHEMA_VERSION = 1
        private val FORMATS = setOf(FORMAT_ANDROID_XML, "json", "ios-strings")

        fun parse(body: String, url: String? = null): OtaManifest {
            fun fail(reason: String, cause: Throwable? = null): Nothing =
                throw OtaException(OtaErrorCode.INVALID_MANIFEST, "Invalid OTA manifest: $reason", url = url, cause = cause)

            val json = try {
                JSONObject(body)
            } catch (error: JSONException) {
                fail("not a JSON object", error)
            }
            val version = json.opt("schema_version")
            if ((version as? Number)?.toInt() != SCHEMA_VERSION) fail("unsupported schema_version $version")
            val format = json.opt("format") as? String
            if (format !in FORMATS) fail("unknown format $format")
            val timestamp = json.opt("timestamp") as? Number ?: fail("timestamp must be a number")
            val languages = json.optJSONArray("languages")?.strings() ?: fail("languages must be a list of locales")
            val content = json.optJSONObject("content") ?: fail("content must map locales to paths")
            val mapping = json.optJSONObject("language_mapping")
            return OtaManifest(
                format = format!!,
                files = json.optJSONArray("files")?.strings().orEmpty(),
                languages = languages,
                languageMapping = mapping?.keys()?.asSequence()?.toList().orEmpty()
                    .mapNotNull { key -> (mapping?.opt(key) as? String)?.let { key to it } }
                    .toMap(),
                timestamp = timestamp.toLong(),
                content = content.keys().asSequence().associateWith { locale ->
                    content.optJSONArray(locale)?.strings() ?: fail("content.$locale must be a list of paths")
                },
            )
        }

        private fun JSONArray.strings(): List<String>? =
            (0 until length()).map { opt(it) as? String ?: return null }
    }
}

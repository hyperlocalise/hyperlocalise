package com.hyperlocalise.ota

import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** The cases that the JavaScript, iOS and Android SDKs share. */
internal fun readVectors(name: String): String = File(System.getProperty("vectors"), name).readText()

internal fun JSONArray.objects(): List<JSONObject> = (0 until length()).map(::getJSONObject)

internal fun JSONObject.textOrNull(key: String): String? = if (isNull(key)) null else getString(key)

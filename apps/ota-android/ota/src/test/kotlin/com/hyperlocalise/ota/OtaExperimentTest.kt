package com.hyperlocalise.ota

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OtaExperimentTest {
    private val vectors = JSONObject(readVectors("experiments.json"))
    private val config = OtaExperimentConfig("hlk_test", "headline", "ann")
    private val treatment =
        """{"value":true,"variant":"treatment","reason":"SPLIT","metadata":{"ota":{"hash":"$PACK"}}}"""
    private val control = """{"value":true,"variant":"control","reason":"SPLIT"}"""
    private val server = FakeServer().apply {
        publish(HASH, 100, "fr" to "Bonjour", "en" to "Hello")
        publish(PACK, 50, "fr" to "Coucou")
        evaluate = { visitor -> 200 to if (visitor == "ann") treatment else control }
    }

    @Test
    fun `asks as the other SDKs do`() {
        for (case in vectors.getJSONArray("requests").objects()) {
            val name = case.getString("name")
            assertEquals(name, case.getString("path"), evaluationPath(case.getString("flagKey")))
            val body = evaluationBody(case.getString("targetingKey"), case.getJSONObject("attributes").plain())
            assertEquals(name, case.getJSONObject("body").plain(), JSONObject(body).plain())
        }
    }

    @Test
    fun `reads answers as the other SDKs do`() {
        for (case in vectors.getJSONArray("answers").objects()) {
            val name = case.getString("name")
            val expected = case.getJSONObject("expected")
            val answer = OtaExperiment.parse("flag", case.getJSONObject("body").toString())
            assertEquals(name, expected.textOrNull("hash"), answer.pack?.hash)
            assertEquals(name, expected.textOrNull("baseUrl"), answer.pack?.baseUrl)
            assertEquals(name, expected.textOrNull("variant"), answer.variant)
            assertEquals(name, expected.textOrNull("reason"), answer.reason)
            assertEquals(name, expected.plain()["value"], answer.value)
        }
    }

    @Test
    fun `keeps or drops the saved answer as the other SDKs do`() {
        for (case in vectors.getJSONArray("failures").objects()) {
            val name = case.getString("name")
            val server = FakeServer().apply {
                publish(HASH, 100, "fr" to "Bonjour")
                publish(PACK, 50, "fr" to "Coucou")
                evaluate = { 200 to treatment }
            }
            server.startClient(config).loadStrings("fr")
            server.now += 60 * MINUTE
            if (case.isNull("status")) server.isOnline = false else server.evaluate = { case.getInt("status") to "" }
            val usesSaved = case.getBoolean("usesSavedAnswer")
            // With no connection the default distribution isn't on the device, so only a saved answer has text.
            assertEquals(name, if (usesSaved) "Coucou" else "Bonjour", server.startClient(config).loadStrings("fr").title())
            assertEquals(name, usesSaved, server.startClient(config).savedExperiment() != null)
        }
    }

    @Test
    fun `sends the key, and reads the version's release from the same origin`() {
        val client = server.startClient(config)
        assertEquals("Coucou", client.loadStrings("fr").title())
        assertEquals("https://public-api.hyperlocalise.com/ofrep/v1/evaluate/flags/headline", server.requests[0].url)
        assertEquals("hlk_test", server.requests[0].headers["X-API-Key"])
        assertTrue(server.requests[1].url.startsWith("https://public-api.hyperlocalise.com/ota/$PACK/manifest.json"))
        assertEquals("treatment", client.getExperiment()?.variant)
        assertEquals(listOf("fr", "en"), client.getLocales().sortedDescending())
    }

    @Test
    fun `uses the default release for a language the version lacks, or a revoked version`() {
        assertEquals("Hello", server.startClient(config).loadStrings("en").title())
        server.releases.remove(PACK)
        assertEquals("Bonjour", server.startClient(config).apply { check(force = true) }.loadStrings("fr").title())
        assertTrue(server.errors.any { it.code == OtaErrorCode.NOT_FOUND })
    }

    @Test
    fun `asks again for another visitor, and forgets the version they left`() {
        val client = server.startClient(config)
        client.loadStrings("fr")
        client.setVisitor("bob", mapOf("plan" to "pro"))
        assertNull(client.savedStrings("fr"))
        assertTrue(client.check(force = false))
        assertEquals("Bonjour", client.loadStrings("fr").title())
        assertEquals("Bonjour", client.savedStrings("fr").title())
        assertEquals(listOf(PACK to HASH), server.changes.map { it.previousHash to it.hash })
        assertFalse(server.storage.values.keys.any { PACK in it })
    }

    @Test
    fun `asks once in an interval after Hyperlab refused`() {
        server.evaluate = { 401 to "" }
        val client = server.startClient(config)
        repeat(3) { client.loadStrings("fr") }
        assertEquals(1, server.requests.count { it.body != null })
        server.now += 15 * MINUTE
        client.loadStrings("fr")
        assertEquals(2, server.requests.count { it.body != null })
    }
}

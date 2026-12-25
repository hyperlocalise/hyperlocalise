package com.hyperlocalise.ota

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class OtaClientTest {
    private val server = FakeServer().apply { publish(HASH, 100, "fr" to "Bonjour", "en" to "Hello") }

    @Test
    fun `asks for a release once in an interval, and downloads its files once`() {
        val client = server.startClient()
        assertEquals("Bonjour", client.loadStrings("fr-CA").title())
        assertEquals("Bonjour", client.loadStrings("fr-CA").title())
        assertEquals(
            listOf(
                "$CDN/$HASH/manifest.json?t=${server.now / (15 * MINUTE)}",
                "$CDN/$HASH/content/fr/strings.xml?t=100",
            ),
            server.requests.map { it.url },
        )
        server.now += 15 * MINUTE
        client.loadStrings("fr")
        assertEquals(3, server.requests.size)
    }

    @Test
    fun `starts from the saved release without a connection`() {
        server.startClient().loadStrings("fr")
        server.isOnline = false
        server.now += 60 * MINUTE
        val client = server.startClient()
        assertEquals("Bonjour", client.savedStrings("fr").title())
        assertNull(client.savedStrings("en"))
        assertEquals("Bonjour", client.loadStrings("fr").title())
        assertEquals(OtaErrorCode.NETWORK_ERROR, server.errors.single().code)
    }

    @Test
    fun `tells the app about a new release`() {
        server.startClient().check(force = false)
        server.publish(HASH, 200, "fr" to "Salut")
        val client = server.startClient()
        assertFalse(client.check(force = false))
        assertTrue(client.check(force = true))
        assertFalse(client.check(force = true))
        assertEquals("Salut", client.loadStrings("fr").title())
        assertEquals(listOf(100L to 200L), server.changes.map { it.previousTimestamp to it.timestamp })
    }

    @Test
    fun `uses the next URL when the first is down`() {
        server.brokenHosts += "cdn.test"
        assertEquals("Bonjour", server.startClient().loadStrings("fr").title())
        assertTrue(server.requests.any { it.url.startsWith("https://fallback.test/") })
    }

    @Test
    fun `forgets a revoked distribution`() {
        val client = server.startClient()
        client.loadStrings("fr")
        server.releases.clear()
        val error = assertThrows(OtaException::class.java) { client.check(force = true) }
        assertEquals(OtaErrorCode.NOT_FOUND, error.code)
        assertTrue(server.storage.values.isEmpty())
        assertNull(client.savedStrings("fr"))
    }

    @Test
    fun `explains a language or a format it can't show`() {
        val unknown = assertThrows(OtaException::class.java) { server.startClient().loadStrings("ja") }
        assertEquals(OtaErrorCode.UNKNOWN_LOCALE, unknown.code)
        server.publish(HASH, 200, "fr" to "Salut", format = "json")
        val format = assertThrows(OtaException::class.java) {
            server.startClient().apply { check(force = true) }.loadStrings("fr")
        }
        assertEquals(OtaErrorCode.UNSUPPORTED_FORMAT, format.code)
    }

    @Test
    fun `refuses a manifest it can't read`() {
        for (body in listOf("[]", "{}", """{"schema_version":2}""", """{"schema_version":1,"format":"yaml"}""")) {
            val error = assertThrows(OtaException::class.java) { OtaManifest.parse(body) }
            assertEquals(OtaErrorCode.INVALID_MANIFEST, error.code)
        }
    }

    @Test
    fun `the interval is at least 15 minutes, and the hash is checked`() {
        assertEquals(15 * MINUTE, OtaConfig(HASH, pollIntervalMs = MINUTE).pollIntervalMs)
        assertEquals(emptyList<String>(), OtaConfig(HASH, baseUrl = CDN).fallbackBaseUrls)
        assertThrows(IllegalArgumentException::class.java) { OtaConfig("../other") }
    }
}

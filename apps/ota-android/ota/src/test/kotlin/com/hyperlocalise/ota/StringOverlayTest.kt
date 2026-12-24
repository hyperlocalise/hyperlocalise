package com.hyperlocalise.ota

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.Locale

class StringOverlayTest {
    private val server = FakeServer().apply { publish(HASH, 100, "fr" to "Bonjour") }
    private val started = ArrayList<Locale>()

    private fun startOverlay() = StringOverlay(server.startClient(), { server.errors += it }, { started += it })

    @Test
    fun `shows the saved release first, then the new one`() {
        startOverlay().apply { get(Locale.FRANCE) }.loadAll()
        server.publish(HASH, 200, "fr" to "Salut")
        server.now += 15 * MINUTE

        started.clear()
        val overlay = startOverlay()
        assertEquals("Bonjour", overlay.get(Locale.FRANCE).title())
        overlay.get(Locale.FRANCE)
        assertEquals(listOf(Locale.FRANCE), started)
        overlay.loadAll()
        assertEquals("Salut", overlay.get(Locale.FRANCE).title())
    }

    @Test
    fun `uses the app's strings for a language that is not released, without an error`() {
        val overlay = startOverlay()
        overlay.get(Locale.JAPAN)
        overlay.loadAll()
        assertNull(overlay.get(Locale.JAPAN).title())
        assertEquals(emptyList<OtaException>(), server.errors)
    }

    @Test
    fun `keeps its strings when a download fails, and drops them when the hash is revoked`() {
        val overlay = startOverlay().apply { get(Locale.FRANCE) }
        overlay.loadAll()
        server.now += 15 * MINUTE
        server.isOnline = false
        overlay.loadAll()
        assertEquals("Bonjour", overlay.get(Locale.FRANCE).title())
        server.isOnline = true
        server.releases.clear()
        overlay.loadAll()
        assertNull(overlay.get(Locale.FRANCE).title())
    }
}

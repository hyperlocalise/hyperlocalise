package com.hyperlocalise.ota.sample

import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.res.Configuration
import android.graphics.Typeface
import android.os.Looper
import android.text.Spanned
import android.text.style.StyleSpan
import android.widget.TextView
import android.widget.ToggleButton
import com.google.android.material.appbar.MaterialToolbar
import com.google.android.material.textfield.TextInputLayout
import com.hyperlocalise.ota.Hyperlocalise
import com.hyperlocalise.ota.OtaConfig
import com.hyperlocalise.ota.OtaException
import com.hyperlocalise.ota.OtaNetworkType
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Starts no SDK of its own, so a test can choose the options. */
class TestApplication : Application() {
    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(Hyperlocalise.wrap(base))
    }
}

private const val HASH = "0123456789abcdef0123456789abcdef"

private val ENGLISH = """
    <string name="main_label">Released label</string>
    <string name="title">Released title</string>
    <string name="body">It\'s <b>released</b></string>
    <string name="email_hint">Released hint</string>
    <string name="email_help">Released help</string>
    <string name="switch_on">Released on</string>
    <string name="switch_off">Released off</string>
    <string name="menu_share">Released share</string>
    <string name="greeting">Welcome, %1${'$'}s</string>
    <string name="planets[1]">Released Venus</string>
    <string name="ok">Not Android's own OK</string>
    <plurals name="cart_items"><item quantity="one">%d item</item><item quantity="other">%d items</item></plurals>
"""

@RunWith(RobolectricTestRunner::class)
@Config(application = TestApplication::class, sdk = [24, 28, 36])
class OverlayTest {
    private val server = MockWebServer()
    private val app: Application get() = RuntimeEnvironment.getApplication()
    private val errors = ArrayList<OtaException>()
    private var strings = mapOf("en" to ENGLISH, "pl" to POLISH)
    private var timestamp = 100

    @Before
    fun startServer() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse = answer(request.url.encodedPath)
        }
        server.start()
    }

    @After
    fun stop() {
        server.close()
        // An app starts the SDK once. Every test here is another app start.
        Hyperlocalise::class.java.getDeclaredField("session").apply { isAccessible = true }.set(null, null)
    }

    private fun answer(path: String): MockResponse {
        val body = if (path.endsWith("manifest.json")) {
            val languages = strings.keys.joinToString { "\"$it\"" }
            val content = strings.keys.joinToString { "\"$it\":[\"/content/$it/strings.xml\"]" }
            """{"schema_version":1,"format":"android-xml","files":["/strings.xml"],"languages":[$languages],
                "language_mapping":{},"timestamp":$timestamp,"content":{$content}}"""
        } else {
            "<resources>${strings.getValue(path.split('/')[3])}</resources>"
        }
        return MockResponse.Builder().body(body).build()
    }

    private fun startSdk(networkType: OtaNetworkType = OtaNetworkType.ALL) {
        val baseUrl = server.url("/").toString()
        Hyperlocalise.init(app, OtaConfig(HASH, networkType, baseUrl = baseUrl, onError = errors::add))
        refresh()
    }

    private fun refresh(): Boolean {
        val done = CountDownLatch(1)
        var changed = false
        Hyperlocalise.refresh {
            changed = it
            done.countDown()
        }
        for (attempt in 0 until 100) {
            if (done.await(50, TimeUnit.MILLISECONDS)) break
            shadowOf(Looper.getMainLooper()).idle()
        }
        assertEquals("the refresh ended", 0L, done.count)
        return changed
    }

    private inline fun <reified T : Activity> open(): T = Robolectric.buildActivity(T::class.java).setup().get()

    private fun Activity.text(id: Int): String = findViewById<TextView>(id).text.toString()

    @Test
    fun `an app without a release shows its own strings`() {
        val activity = open<MainActivity>()
        assertEquals("App body", activity.text(R.id.body))
        assertEquals("App title", activity.getString(R.string.title))
    }

    @Test
    fun `code gets released strings`() {
        startSdk()
        for (context in listOf(app, open<MainActivity>())) {
            assertEquals("Released title", context.getString(R.string.title))
            assertEquals("Welcome, Ann", context.getString(R.string.greeting, "Ann"))
            assertEquals("1 item", context.resources.getQuantityString(R.plurals.cart_items, 1, 1))
            assertEquals("5 items", context.resources.getQuantityString(R.plurals.cart_items, 5, 5))
            assertEquals(listOf("Mercury", "Released Venus"), context.resources.getStringArray(R.array.planets).toList())
            assertEquals("Only in the app", context.getString(R.string.not_released))
            assertEquals("OK", context.getString(android.R.string.ok))
        }
        val body = app.getText(R.string.body) as Spanned
        val bold = body.getSpans(0, body.length, StyleSpan::class.java).single()
        assertEquals("It's released", body.toString())
        assertEquals(Typeface.BOLD, bold.style)
        assertEquals("released", body.substring(body.getSpanStart(bold), body.getSpanEnd(bold)))
        assertEquals(emptyList<OtaException>(), errors)
    }

    @Test
    fun `AppCompat and Material layouts show released strings`() {
        startSdk()
        val activity = open<MainActivity>()
        val email = activity.findViewById<TextInputLayout>(R.id.email)
        val toolbar = activity.findViewById<MaterialToolbar>(R.id.toolbar)
        assertEquals("Released title", toolbar.title.toString())
        assertEquals("Released share", toolbar.menu.findItem(R.id.share).title.toString())
        assertEquals("Released hint", email.hint.toString())
        assertEquals("Released help", email.helperText.toString())
        assertEquals("Released label", activity.title.toString())
        assertScreen(activity)
    }

    @Test
    fun `layouts without AndroidX show released strings`() {
        startSdk()
        assertScreen(open<PlainActivity>())
    }

    private fun assertScreen(activity: Activity) {
        assertEquals("It's released", activity.text(R.id.body))
        assertEquals("Only in the app", activity.findViewById<TextView>(R.id.body).contentDescription)
        assertEquals("Released title", activity.text(R.id.label))
        val toggle = activity.findViewById<ToggleButton>(R.id.toggle)
        assertEquals("Released off", toggle.text.toString())
        toggle.isChecked = true
        assertEquals("Released on", toggle.text.toString())
    }

    @Test
    fun `a new release shows on the next screen`() {
        startSdk()
        val before = open<MainActivity>()
        strings = mapOf("en" to """<string name="body">Newer</string>""")
        timestamp = 200
        assertTrue(refresh())
        assertFalse(refresh())
        assertEquals("It's released", before.text(R.id.body))
        assertEquals("Newer", open<MainActivity>().text(R.id.body))
    }

    @Test
    fun `follows the language, with its plural forms`() {
        startSdk()
        val polish = Configuration(app.resources.configuration).apply { setLocale(Locale.forLanguageTag("pl-PL")) }
        val context = app.createConfigurationContext(polish)
        assertEquals("App title", context.getString(R.string.title))
        refresh()
        assertEquals("Tytuł", context.getString(R.string.title))
        assertEquals("3 rzeczy", context.resources.getQuantityString(R.plurals.cart_items, 3, 3))
        assertEquals("5 rzeczy (wiele)", context.resources.getQuantityString(R.plurals.cart_items, 5, 5))
        assertEquals("Released title", app.getString(R.string.title))
    }

    @Test
    fun `keeps the app's string when the released one needs other values`() {
        strings = mapOf("en" to """<string name="greeting">Hi %1${'$'}s %2${'$'}s</string>""")
        startSdk()
        assertEquals("Hello Ann", app.getString(R.string.greeting, "Ann"))
    }

    @Test
    fun `downloads only on the chosen connection`() {
        // Robolectric's phone is on a cellular network.
        startSdk(OtaNetworkType.WIFI)
        assertEquals(0, server.requestCount)
        assertEquals("App title", app.getString(R.string.title))
        assertNull(Hyperlocalise.experiment)
    }

    private companion object {
        const val POLISH = """
            <string name="title">Tytuł</string>
            <plurals name="cart_items">
                <item quantity="few">%d rzeczy</item>
                <item quantity="many">%d rzeczy (wiele)</item>
                <item quantity="other">%d rzeczy (inne)</item>
            </plurals>
        """
    }
}

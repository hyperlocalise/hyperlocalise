package com.hyperlocalise.ota

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class AndroidStringsTest {
    private fun parse(vararg bodies: String) =
        AndroidStrings.parse("en", bodies.map { OtaFile("/strings.xml", "<?xml version=\"1.0\"?><resources>$it</resources>") })

    private fun text(value: String): String = parse("""<string name="a">$value</string>""").strings.getValue("a").text

    @Test
    fun `reads escapes as an Android build does`() {
        assertEquals("It's", text("""It\'s"""))
        assertEquals("say \"hi\"", text("""say \"hi\""""))
        assertEquals("one\ntwo\tthree", text("""one\ntwo\tthree"""))
        assertEquals("a\\b", text("""a\\b"""))
        assertEquals("@home ?", text("""\@home \?"""))
        assertEquals("café", text("""caf\u00e9"""))
        assertEquals("Tom & <Jerry>", text("Tom &amp; &lt;Jerry&gt;"))
    }

    @Test
    fun `treats spaces as an Android build does`() {
        assertEquals("one two", text("\n   one \n\t two  "))
        assertEquals("  one  two ", text("\"  one  two \""))
        assertEquals(" one ", text("""\u0020one\u0020"""))
        assertEquals("", text("   "))
    }

    @Test
    fun `keeps styles, and drops tags without one`() {
        val released = parse(
            """<string name="a">Hello <b>big <i>world</i></b>, <a href="https://example.com">read</a></string>""",
            """<string name="b" xmlns:xliff="x">Hi <xliff:g id="n">%1${'$'}s</xliff:g>!</string>""",
        ).strings
        val styled = released.getValue("a")
        assertEquals("Hello big world, read", styled.text)
        assertEquals(
            listOf("i:10-15", "b:6-15", "a:17-21"),
            styled.spans.map { "${it.tag}:${it.start}-${it.end}" },
        )
        assertEquals("https://example.com", styled.spans.last().attributes["href"])
        assertEquals("Hi %1\$s!", released.getValue("b").text)
    }

    @Test
    fun `reads plurals and array items`() {
        val released = parse(
            """<plurals name="cart.items"><item quantity="one">%d item</item><item quantity="other">%d items</item></plurals>
               <string name="planets[0]">Mercury</string>""",
        )
        assertEquals("%d item", released.plurals.getValue("cart_items").getValue("one").text)
        assertEquals("%d items", released.plurals.getValue("cart_items").getValue("other").text)
        assertEquals("Mercury", released.strings.getValue("planets[0]").text)
    }

    @Test
    fun `leaves a reference to the app`() {
        val released = parse("""<string name="a">@string/app_name</string><string name="b">\@string/app_name</string>""").strings
        assertNull(released["a"])
        assertEquals("@string/app_name", released.getValue("b").text)
    }

    @Test
    fun `merges files and reports damaged ones`() {
        assertEquals("two", parse("""<string name="a">one</string>""", """<string name="a">two</string>""").strings.getValue("a").text)
        val error = assertThrows(OtaException::class.java) { parse("<string name=\"a\">one") }
        assertEquals(OtaErrorCode.INVALID_CONTENT, error.code)
    }

    @Test
    fun `accepts only placeholders the app has arguments for`() {
        assertTrue(fitsPlaceholders("%2\$s de %1\$d", "%1\$d of %2\$s"))
        assertTrue(fitsPlaceholders("%s", "%d"))
        assertTrue(fitsPlaceholders("Alle", "%d items"))
        assertTrue(fitsPlaceholders("50 % de remise", "50% off"))
        assertTrue(!fitsPlaceholders("%1\$s %2\$s", "Hi %s"))
        assertTrue(!fitsPlaceholders("%d", "%s"))
    }
}

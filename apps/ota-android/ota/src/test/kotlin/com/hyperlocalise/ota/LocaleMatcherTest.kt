package com.hyperlocalise.ota

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Locale

class LocaleMatcherTest {
    @Test
    fun `picks the same locale as the other SDKs`() {
        val cases = JSONObject(readVectors("locale.json")).getJSONArray("cases")
        assertTrue(cases.length() > 0)
        for (case in cases.objects()) {
            val mapping = case.optJSONObject("language_mapping")
            val actual = resolveLocale(
                case.getJSONArray("languages").map { it as String },
                mapping?.keySet().orEmpty().associateWith { mapping!!.getString(it) },
                case.getString("requested"),
            )
            assertEquals(case.getString("name"), case.textOrNull("expected"), actual)
        }
    }

    @Test
    fun `leaves out a reader's regional preferences`() {
        assertEquals("en-US", Locale.forLanguageTag("en-US-u-mu-celsius").otaTag())
    }
}

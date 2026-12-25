package com.hyperlocalise.ota

import android.graphics.Color
import android.graphics.Typeface
import android.text.Annotation
import android.text.SpannableString
import android.text.Spanned
import android.text.SpannedString
import android.text.style.ForegroundColorSpan
import android.text.style.RelativeSizeSpan
import android.text.style.StrikethroughSpan
import android.text.style.StyleSpan
import android.text.style.SubscriptSpan
import android.text.style.SuperscriptSpan
import android.text.style.TypefaceSpan
import android.text.style.URLSpan
import android.text.style.UnderlineSpan

/** The text with the styles Android gives the same tags in a bundled string. */
internal fun OtaText.toCharSequence(): CharSequence {
    if (spans.isEmpty()) return text
    val styled = SpannableString(text)
    for (span in spans) {
        for (style in stylesOf(span)) styled.setSpan(style, span.start, span.end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
    }
    return SpannedString(styled)
}

private fun stylesOf(span: OtaText.Span): List<Any> = when (span.tag) {
    "b" -> listOf(StyleSpan(Typeface.BOLD))
    "i" -> listOf(StyleSpan(Typeface.ITALIC))
    "u" -> listOf(UnderlineSpan())
    "strike" -> listOf(StrikethroughSpan())
    "big" -> listOf(RelativeSizeSpan(1.25f))
    "small" -> listOf(RelativeSizeSpan(0.8f))
    "sub" -> listOf(SubscriptSpan())
    "sup" -> listOf(SuperscriptSpan())
    "tt" -> listOf(TypefaceSpan("monospace"))
    "a" -> listOfNotNull(span.attributes["href"]?.let(::URLSpan))
    "font" -> listOfNotNull(
        (span.attributes["color"] ?: span.attributes["fgcolor"])?.let(::parseColor)?.let(::ForegroundColorSpan),
        span.attributes["face"]?.let(::TypefaceSpan),
    )
    "annotation" -> span.attributes.map { (key, value) -> Annotation(key, value) }
    else -> emptyList()
}

private fun parseColor(value: String): Int? = try {
    Color.parseColor(value)
} catch (_: IllegalArgumentException) {
    null
}

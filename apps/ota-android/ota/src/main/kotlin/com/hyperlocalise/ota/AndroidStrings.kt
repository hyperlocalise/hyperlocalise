package com.hyperlocalise.ota

import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserException
import org.xmlpull.v1.XmlPullParserFactory
import java.io.IOException
import java.io.StringReader

/** A string of a release, with the tags that style parts of it. */
internal class OtaText(val text: String, val spans: List<Span>) {
    class Span(val tag: String, val attributes: Map<String, String>, val start: Int, val end: Int)
}

internal class OtaFile(val path: String, val body: String)

/** The strings of one locale, by resource name. */
internal class AndroidStrings(
    /** The release locale, whose plural rules apply. */
    val locale: String,
    /** An item of a string array is a string named `planets[0]`. */
    val strings: Map<String, OtaText>,
    /** Name, then quantity (`one`, `other`). */
    val plurals: Map<String, Map<String, OtaText>>,
) {
    companion object {
        val EMPTY = AndroidStrings("und", emptyMap(), emptyMap())

        /** Merges the files; for a name in two of them, the last one counts. */
        fun parse(locale: String, files: List<OtaFile>): AndroidStrings {
            val strings = HashMap<String, OtaText>()
            val plurals = HashMap<String, Map<String, OtaText>>()
            for (file in files) {
                try {
                    parseFile(file.body, strings, plurals)
                } catch (error: XmlPullParserException) {
                    throw invalid(file, error)
                } catch (error: IOException) {
                    throw invalid(file, error)
                }
            }
            return AndroidStrings(locale, strings, plurals)
        }

        private fun invalid(file: OtaFile, cause: Exception) =
            OtaException(OtaErrorCode.INVALID_CONTENT, "OTA file ${file.path} is not valid XML", cause = cause)

        private fun parseFile(
            body: String,
            strings: MutableMap<String, OtaText>,
            plurals: MutableMap<String, Map<String, OtaText>>,
        ) {
            val parser = XmlPullParserFactory.newInstance().newPullParser()
            parser.setInput(StringReader(body))
            var plural: MutableMap<String, OtaText>? = null
            while (parser.next() != XmlPullParser.END_DOCUMENT) {
                if (parser.eventType != XmlPullParser.START_TAG) continue
                val name = parser.getAttributeValue(null, "name")?.let(::resourceName)
                when (parser.name) {
                    "string" -> readText(parser)?.let { if (name != null) strings[name] = it }
                    "plurals" -> plural = name?.let { key -> HashMap<String, OtaText>().also { plurals[key] = it } }
                    "item" -> {
                        val quantity = parser.getAttributeValue(null, "quantity")
                        readText(parser)?.let { if (quantity != null) plural?.put(quantity, it) }
                    }
                }
            }
        }

        /** Reads up to the end tag. Null for text that only names another resource. */
        private fun readText(parser: XmlPullParser): OtaText? {
            val builder = ResourceTextBuilder()
            val open = ArrayDeque<Triple<String, Map<String, String>, Int>>()
            val spans = ArrayList<OtaText.Span>()
            var raw = ""
            while (true) {
                when (parser.next()) {
                    XmlPullParser.TEXT -> {
                        raw += parser.text
                        builder.append(parser.text)
                    }
                    XmlPullParser.START_TAG -> {
                        val attributes = (0 until parser.attributeCount)
                            .associate { parser.getAttributeName(it) to parser.getAttributeValue(it) }
                        open.addLast(Triple(parser.name, attributes, builder.length))
                    }
                    XmlPullParser.END_TAG -> {
                        val (tag, attributes, start) = open.removeLastOrNull() ?: break
                        spans += OtaText.Span(tag, attributes, start, builder.length)
                    }
                    XmlPullParser.END_DOCUMENT -> break
                }
            }
            if (spans.isEmpty() && REFERENCE.matches(raw.trim())) return null
            val text = builder.finish()
            return OtaText(
                text,
                spans.map { OtaText.Span(it.tag, it.attributes, minOf(it.start, text.length), minOf(it.end, text.length)) }
                    .filter { it.start < it.end },
            )
        }

        private val REFERENCE = Regex("""@(?:[\w.]+:)?[a-z]+/[\w.]+""")
    }
}

/** The name a key or a resource has in a release: `checkout.title` is `checkout_title`. */
internal fun resourceName(name: String): String = name.replace('.', '_').replace('/', '_')

/**
 * Reads text as an Android build does: a backslash escapes, a double quote starts or ends quoted
 * text, and outside quotes every run of spaces and line breaks is one space.
 */
private class ResourceTextBuilder {
    private val out = StringBuilder()
    private var isQuoted = false

    /** True at the start, so that leading spaces go. */
    private var afterSpace = true
    val length: Int get() = out.length

    fun append(text: String) {
        var index = 0
        while (index < text.length) {
            val char = text[index++]
            when {
                !isQuoted && char in " \t\n\r\u000B\u000C" -> {
                    if (!afterSpace) out.append(' ')
                    afterSpace = true
                    continue
                }
                char == '"' -> isQuoted = !isQuoted
                char == '\\' && index < text.length -> index = appendEscape(text, index)
                char != '\\' -> out.append(char)
            }
            afterSpace = false
        }
    }

    private fun appendEscape(text: String, index: Int): Int {
        when (val char = text[index]) {
            'n' -> out.append('\n')
            't' -> out.append('\t')
            'u' -> {
                val end = index + 5
                val code = if (end <= text.length) text.substring(index + 1, end).toIntOrNull(16) else null
                if (code != null) {
                    out.append(code.toChar())
                    return end
                }
                out.append(char)
            }
            else -> out.append(char)
        }
        return index + 1
    }

    fun finish(): String = if (afterSpace && out.isNotEmpty()) out.substring(0, out.length - 1) else out.toString()
}

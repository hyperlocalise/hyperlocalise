package com.hyperlocalise.ota

private val PLACEHOLDER = Regex("""%(?:(\d+)\$)?[-#+0,(]*\d*(?:\.\d+)?([a-zA-Z%])""")

/** Argument number to conversion: `%2$s of %d` is `{2: s, 1: d}`. */
private fun placeholders(text: String): Map<Int, Char> {
    var next = 1
    val found = HashMap<Int, Char>()
    for (match in PLACEHOLDER.findAll(text)) {
        val conversion = match.groupValues[2].single().lowercaseChar()
        if (conversion == '%' || conversion == 'n') continue
        found[match.groupValues[1].toIntOrNull() ?: next++] = conversion
    }
    return found
}

/**
 * False when the released text would crash `String.format` with the arguments of the bundled text,
 * for example after the app dropped an argument in an update. Text without placeholders in the app
 * is not formatted, so a percent sign there means nothing.
 */
internal fun fitsPlaceholders(released: String, bundled: String): Boolean {
    if ('%' !in released || '%' !in bundled) return true
    val expected = placeholders(bundled)
    if (expected.isEmpty()) return true
    return placeholders(released).all { (index, conversion) ->
        index in expected && (conversion == 's' || conversion == expected[index])
    }
}

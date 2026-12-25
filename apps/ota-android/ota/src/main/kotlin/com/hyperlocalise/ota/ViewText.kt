package com.hyperlocalise.ota

import android.content.Context
import android.os.Build
import android.util.AttributeSet
import android.view.View
import android.widget.TextView
import android.widget.ToggleButton

/**
 * Attributes of AndroidX and Material views, and the methods that set them. The SDK does not depend
 * on those libraries. `consumer-rules.pro` keeps the methods in apps that use R8.
 */
private val SETTERS = mapOf(
    "text" to "setText",
    "hint" to "setHint",
    "title" to "setTitle",
    "subtitle" to "setSubtitle",
    "textOn" to "setTextOn",
    "textOff" to "setTextOff",
    "helperText" to "setHelperText",
    "placeholderText" to "setPlaceholderText",
    "prefixText" to "setPrefixText",
    "suffixText" to "setSuffixText",
    "queryHint" to "setQueryHint",
)

private val TEXT_ATTRIBUTES = SETTERS.keys + setOf("contentDescription", "tooltipText")

internal fun hasReleasedText(context: Context, attrs: AttributeSet): Boolean {
    eachReleasedText(context, attrs) { _, _ -> return true }
    return false
}

internal fun translateView(view: View, attrs: AttributeSet) {
    eachReleasedText(view.context, attrs) { attribute, text -> view.setReleasedText(attribute, text) }
}

private inline fun eachReleasedText(context: Context, attrs: AttributeSet, use: (String, CharSequence) -> Unit) {
    val resources = context.resources as? OtaResources ?: return
    for (index in 0 until attrs.attributeCount) {
        val attribute = attrs.getAttributeName(index)
        if (attribute !in TEXT_ATTRIBUTES) continue
        val id = attrs.getAttributeResourceValue(index, 0)
        if (id != 0) resources.releasedText(id)?.let { use(attribute, it) }
    }
}

private fun View.setReleasedText(attribute: String, text: CharSequence) {
    when {
        attribute == "contentDescription" -> contentDescription = text
        attribute == "tooltipText" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) tooltipText = text
        attribute == "text" && this is TextView -> this.text = text
        attribute == "hint" && this is TextView -> hint = text
        else -> try {
            javaClass.getMethod(SETTERS.getValue(attribute), CharSequence::class.java).invoke(this, text)
            // A toggle button shows its new label only after its state is set.
            if (this is ToggleButton) isChecked = isChecked
        } catch (_: ReflectiveOperationException) {
            // A view with an attribute of the same name but another way to set it.
        }
    }
}

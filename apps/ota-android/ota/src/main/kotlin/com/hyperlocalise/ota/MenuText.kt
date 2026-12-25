package com.hyperlocalise.ota

import android.content.Context
import android.os.Build
import android.view.Menu
import org.xmlpull.v1.XmlPullParser

private const val ANDROID = "http://schemas.android.com/apk/res/android"

/** Reads the menu file again for the string each title comes from. */
internal fun translateMenuItems(context: Context, menuResource: Int, menu: Menu) {
    val resources = context.resources as? OtaResources ?: return
    resources.getXml(menuResource).use { parser ->
        while (parser.next() != XmlPullParser.END_DOCUMENT) {
            if (parser.eventType != XmlPullParser.START_TAG || parser.name != "item") continue
            val item = menu.findItem(parser.getAttributeResourceValue(ANDROID, "id", 0)) ?: continue
            fun releasedText(attribute: String): CharSequence? {
                val id = parser.getAttributeResourceValue(ANDROID, attribute, 0)
                return if (id != 0) resources.releasedText(id) else null
            }
            releasedText("title")?.let(item::setTitle)
            releasedText("titleCondensed")?.let(item::setTitleCondensed)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                releasedText("contentDescription")?.let(item::setContentDescription)
                releasedText("tooltipText")?.let(item::setTooltipText)
            }
        }
    }
}

package com.hyperlocalise.ota

import android.content.Context
import android.os.Build
import android.util.AttributeSet
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import org.xmlpull.v1.XmlPullParser

/**
 * Sets the released strings on views made from a layout. Views read `android:text` straight from
 * the compiled resources, so [OtaResources] never sees it.
 */
internal class OtaLayoutInflater(original: LayoutInflater, context: Context) : LayoutInflater(original, context) {

    override fun cloneInContext(newContext: Context): LayoutInflater = OtaLayoutInflater(this, newContext)

    override fun setFactory(factory: Factory) {
        super.setFactory2(TranslatingFactory { _, name, context, attrs -> factory.onCreateView(name, context, attrs) })
    }

    override fun setFactory2(factory: Factory2) {
        super.setFactory2(
            TranslatingFactory { parent, name, context, attrs -> factory.onCreateView(parent, name, context, attrs) },
        )
    }

    override fun inflate(parser: XmlPullParser, root: ViewGroup?, attachToRoot: Boolean): View {
        if (factory2 != null) return super.inflate(parser, root, attachToRoot)
        // Without a factory nobody sees views with a full class name. Ours goes on a copy, because
        // an inflater takes only one and AppCompat may still want to set its own on this one.
        val copy = OtaLayoutInflater(this, context)
        copy.setFactory2(NoFactory)
        return copy.inflate(parser, root, attachToRoot)
    }

    /** Views without a package in the layout, when no factory made them. */
    override fun onCreateView(name: String, attrs: AttributeSet): View {
        for (prefix in WIDGET_PREFIXES) {
            try {
                createView(name, prefix, attrs)?.let { return it.also { view -> translateView(view, attrs) } }
            } catch (_: ClassNotFoundException) {
                // In one of the other packages.
            }
        }
        return super.onCreateView(name, attrs).also { translateView(it, attrs) }
    }

    private inner class TranslatingFactory(
        private val create: (View?, String, Context, AttributeSet) -> View?,
    ) : Factory2 {
        override fun onCreateView(parent: View?, name: String, context: Context, attrs: AttributeSet): View? {
            val view = create(parent, name, context, attrs) ?: createTranslated(name, context, attrs) ?: return null
            translateView(view, attrs)
            return view
        }

        override fun onCreateView(name: String, context: Context, attrs: AttributeSet): View? =
            onCreateView(null, name, context, attrs)
    }

    /** Makes a view with a full class name when it has a released string. Otherwise Android does. */
    private fun createTranslated(name: String, context: Context, attrs: AttributeSet): View? {
        if ('.' !in name || name == FRAGMENT_CONTAINER || !hasReleasedText(context, attrs)) return null
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                createView(context, name, null, attrs)
            } else {
                // Here createView would leave out the view's own android:theme, which is in this context.
                Class.forName(name, false, context.classLoader).asSubclass(View::class.java)
                    .getConstructor(Context::class.java, AttributeSet::class.java)
                    .newInstance(context, attrs)
            }
        } catch (_: ReflectiveOperationException) {
            null // Android tries again and explains the error.
        }
    }

    private object NoFactory : Factory2 {
        override fun onCreateView(parent: View?, name: String, context: Context, attrs: AttributeSet): View? = null
        override fun onCreateView(name: String, context: Context, attrs: AttributeSet): View? = null
    }

    private companion object {
        val WIDGET_PREFIXES = listOf("android.widget.", "android.webkit.", "android.app.")

        /** The fragment manager makes this one, and it has no text. */
        const val FRAGMENT_CONTAINER = "androidx.fragment.app.FragmentContainerView"
    }
}

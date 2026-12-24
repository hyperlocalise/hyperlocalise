package com.hyperlocalise.ota.sample

import android.app.Activity
import android.content.Context
import android.os.Bundle
import android.util.AttributeSet
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.google.android.material.appbar.MaterialToolbar
import com.hyperlocalise.ota.Hyperlocalise

/** A screen with AppCompat and Material views. */
class MainActivity : AppCompatActivity() {
    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(Hyperlocalise.wrap(base))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.main)
        val toolbar = findViewById<MaterialToolbar>(R.id.toolbar)
        toolbar.inflateMenu(R.menu.main)
        Hyperlocalise.translateMenu(this, R.menu.main, toolbar.menu)
    }
}

/** A screen without AndroidX. */
class PlainActivity : Activity() {
    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(Hyperlocalise.wrap(base))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.screen)
    }
}

/** A view of the app's own, which a layout names in full. */
class LabelView(context: Context, attrs: AttributeSet?) : TextView(context, attrs)

package com.arengineering.portfoliowidget

import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.browser.customtabs.CustomTabsIntent

/** TWA-style shell: opens the hosted PWA; widget tap lands here. */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WidgetRefreshWorker.enqueue(this)
        CustomTabsIntent.Builder().build().launchUrl(
            this, Uri.parse("https://ar-engineering-dev.github.io/portfolio-tracker/"))
        finish()
    }
}

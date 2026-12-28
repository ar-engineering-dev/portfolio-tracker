package com.arengineering.portfoliowidget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.*
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.provideContent
import androidx.glance.layout.*
import androidx.glance.text.*
import androidx.glance.unit.ColorProvider

class PortfolioWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val s = SummaryStore.load(context)
        provideContent { GlanceTheme { Content(s) } }
    }

    @Composable
    private fun Content(s: WidgetSummary) {
        val gain = s.sessionGain
        val gainColor = when {
            (gain ?: s.sessionPct ?: 0.0) > 0 -> Color(0xFF1B8A4B)
            (gain ?: s.sessionPct ?: 0.0) < 0 -> Color(0xFFC0392B)
            else -> Color.Gray
        }
        Column(
            GlanceModifier.fillMaxSize().padding(12.dp)
                .clickable(actionStartActivity<MainActivity>())
        ) {
            Text("Portfolio", style = TextStyle(fontSize = 12.sp))
            if (!s.hideAmounts && s.total != null)
                Text("%,.2f".format(s.total),
                    style = TextStyle(fontSize = 24.sp, fontWeight = FontWeight.Bold))
            // Last-session gain: the large, coloured number.
            val session = when {
                !s.hideAmounts && gain != null ->
                    "%+,.2f (%+.2f%%)".format(gain, s.sessionPct ?: 0.0)
                s.sessionPct != null -> "%+.2f%%".format(s.sessionPct)
                else -> "Open app to sync"
            }
            Text(session, style = TextStyle(
                fontSize = 20.sp, fontWeight = FontWeight.Bold,
                color = ColorProvider(gainColor)))
            s.topMover?.let {
                Text("Top: $it %+.2f%%".format(s.topMoverPct ?: 0.0),
                    style = TextStyle(fontSize = 13.sp))
            }
            s.updatedAt?.let {
                Text("Updated $it", style = TextStyle(fontSize = 11.sp))
            }
        }
    }
}

class PortfolioWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = PortfolioWidget()
    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        WidgetRefreshWorker.enqueue(context)
    }
}

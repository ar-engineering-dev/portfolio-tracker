package com.arengineering.portfoliowidget

import android.content.Context
import androidx.glance.appwidget.updateAll
import androidx.work.*
import java.net.URL
import java.util.concurrent.TimeUnit

/** Low-consumption refresh: same-origin snapshot only, every 30 minutes. */
class WidgetRefreshWorker(context: Context, params: WorkerParameters) :
    CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = try {
        val body = URL(SNAPSHOT_URL).readText()
        val updatedAt = org.json.JSONObject(body).optString("generatedAt", null)
        topMoverFromQuotes(body)?.let { (symbol, pct) ->
            SummaryStore.saveTopMover(applicationContext, symbol, pct, updatedAt)
        }
        PortfolioWidget().updateAll(applicationContext)
        Result.success()
    } catch (e: Exception) {
        Result.retry() // offline: widget keeps last snapshot with its age
    }

    companion object {
        const val SNAPSHOT_URL =
            "https://ar-engineering-dev.github.io/portfolio-tracker/quotes.json"
        fun enqueue(context: Context) {
            val request = PeriodicWorkRequestBuilder<WidgetRefreshWorker>(30, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                "portfolio-widget-refresh", ExistingPeriodicWorkPolicy.KEEP, request)
        }
    }
}

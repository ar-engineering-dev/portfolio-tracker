package com.arengineering.portfoliowidget

import android.content.Context

/** Last known summary, cached locally only. Amounts may be absent (privacy). */
data class WidgetSummary(
    val total: Double? = null,
    val sessionGain: Double? = null,
    val sessionPct: Double? = null,
    val topMover: String? = null,
    val topMoverPct: Double? = null,
    val updatedAt: String? = null,
    val hideAmounts: Boolean = false,
)

object SummaryStore {
    private const val PREFS = "widget-summary"
    fun load(context: Context): WidgetSummary {
        val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        fun d(k: String) = if (p.contains(k)) p.getFloat(k, 0f).toDouble() else null
        return WidgetSummary(d("total"), d("sessionGain"), d("sessionPct"),
            p.getString("topMover", null), d("topMoverPct"),
            p.getString("updatedAt", null), p.getBoolean("hideAmounts", false))
    }
    fun saveTopMover(context: Context, symbol: String, pct: Double, updatedAt: String?) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("topMover", symbol).putFloat("topMoverPct", pct.toFloat())
            .putString("updatedAt", updatedAt).apply()
    }
}

/** Top mover by session % from a quotes.json snapshot body. Pure, unit-tested. */
fun topMoverFromQuotes(json: String): Pair<String, Double>? {
    val quotes = org.json.JSONObject(json).optJSONObject("quotes") ?: return null
    var best: Pair<String, Double>? = null
    val keys = quotes.keys()
    while (keys.hasNext()) {
        val symbol = keys.next()
        val q = quotes.optJSONObject(symbol) ?: continue
        val price = q.optDouble("price", Double.NaN)
        val prev = q.optDouble("previousClose", Double.NaN)
        if (price.isNaN() || prev.isNaN() || prev == 0.0) continue
        val pct = (price - prev) / prev * 100
        if (best == null || pct > best.second) best = symbol to pct
    }
    return best
}

// Summary consumed by the Android Glance widget (android/). Pure and local:
// built from the same computePortfolio result, never uploaded anywhere.
import { computePortfolio } from "./core.js";

export function buildWidgetSummary(portfolio, quotes = {}, now = new Date()) {
  const r = computePortfolio(portfolio, quotes);
  const top = r.movers[0] || null;
  const base = r.total - (r.sessionGain ?? 0);
  return {
    version: 1,
    currency: portfolio.baseCurrency || "EUR",
    total: r.total,
    sessionGain: r.sessionGain,
    sessionPct: r.sessionGain != null && base > 0 ? (r.sessionGain / base) * 100 : null,
    todayGain: r.todayGain,
    topMover: top ? { symbol: top.symbol, sessionGain: top.sessionGain } : null,
    estimated: r.estimated,
    updatedAt: now.toISOString(),
  };
}

// Privacy mode for home/lock screen: percentages only, no amounts.
export function redactWidgetSummary(summary) {
  return {
    ...summary,
    total: null,
    sessionGain: null,
    todayGain: null,
    topMover: summary.topMover ? { symbol: summary.topMover.symbol, sessionGain: null } : null,
  };
}

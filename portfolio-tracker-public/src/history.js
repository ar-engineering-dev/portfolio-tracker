// Historical portfolio value from the server-side daily snapshot
// (history.json, refreshed by a scheduled workflow — no per-visit cost).
// Pure functions: portfolio + daily closes in, dated totals out.
export const RANGES = [
  { id: "1D", label: "1D", days: 1 },
  { id: "1W", label: "1W", days: 7 },
  { id: "1M", label: "1M", days: 31 },
  { id: "3M", label: "3M", days: 92 },
  { id: "1Y", label: "1Y", days: 366 },
  { id: "MAX", label: "Max", days: Infinity },
];

const toMap = (points = []) => new Map(points.filter((p) => p?.[1] > 0));

// Forward-filled value of a series on/before a date (markets close on
// different days; a missing close means "last known", never zero).
function valueOn(sortedDates, map, date) {
  let lo = 0, hi = sortedDates.length - 1, found = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (sortedDates[mid] <= date) { found = map.get(sortedDates[mid]); lo = mid + 1; }
    else hi = mid - 1;
  }
  return found;
}

/** FX multiplier currency->base on a date, from daily FX closes. */
export function fxOn(history, currency, base, date) {
  if (!currency || currency === base) return 1;
  const direct = history?.series?.[`${base}${currency}=X`]; // e.g. EURUSD=X: USD per EUR
  if (direct?.length) {
    const m = toMap(direct); const v = valueOn([...m.keys()].sort(), m, date);
    if (v > 0) return 1 / v;
  }
  const inverse = history?.series?.[`${currency}${base}=X`];
  if (inverse?.length) {
    const m = toMap(inverse); const v = valueOn([...m.keys()].sort(), m, date);
    if (v > 0) return v;
  }
  return null;
}

/**
 * Dated portfolio totals. A position only counts from its first known
 * close; dates where any held position lacks data are skipped rather
 * than understated. Cash is constant (current cash; deposits/withdrawals
 * are not modelled — the note in the UI says so).
 */
export function portfolioSeries(portfolio, history) {
  const positions = (portfolio?.positions || []).filter((p) => history?.series?.[p.symbol]?.length);
  if (!positions.length) return [];
  const prepared = positions.map((p) => {
    const map = toMap(history.series[p.symbol]);
    return { p, map, dates: [...map.keys()].sort() };
  });
  const allDates = [...new Set(prepared.flatMap((x) => x.dates))].sort();
  const cash = Number(portfolio.cash || 0);
  const out = [];
  for (const date of allDates) {
    let total = cash, complete = true;
    for (const { p, map, dates } of prepared) {
      const close = valueOn(dates, map, date);
      const fx = fxOn(history, p.currency, portfolio.baseCurrency, date);
      if (close == null || fx == null) { complete = false; break; }
      total += close * Number(p.quantity) * fx;
    }
    if (complete) out.push({ date, total });
  }
  return out;
}

/** Slice a dated series to a range id; 1D = last two closes. */
export function filterRange(series = [], rangeId = "1M") {
  if (!series.length) return [];
  const range = RANGES.find((r) => r.id === rangeId) || RANGES[2];
  if (range.id === "1D") return series.slice(-2);
  if (!Number.isFinite(range.days)) return downsample(series);
  const last = new Date(`${series.at(-1).date}T00:00:00Z`).getTime();
  const from = last - range.days * 86_400_000;
  const sliced = series.filter((s) => new Date(`${s.date}T00:00:00Z`).getTime() >= from);
  // Keep one anchor point just before the window so change % is honest.
  const anchor = series[series.length - sliced.length - 1];
  return downsample(anchor ? [anchor, ...sliced] : sliced);
}

export function downsample(series = [], cap = 140) {
  if (series.length <= cap) return series;
  const step = (series.length - 1) / (cap - 1);
  return Array.from({ length: cap }, (_, i) => series[Math.round(i * step)]);
}

export function seriesChange(series = []) {
  if (series.length < 2) return null;
  const first = series[0].total, last = series.at(-1).total;
  return { absolute: last - first, percent: first ? ((last - first) / first) * 100 : null,
           from: series[0].date, to: series.at(-1).date };
}

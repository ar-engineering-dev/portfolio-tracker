// Lightweight Charts seam (TradingView, Apache-2.0; attribution link
// required by its NOTICE). Library is NOT bundled: deployer injects a
// pinned build; without it callers keep the built-in SVG chart.
export const LIGHTWEIGHT_CHARTS = {
  repo: "https://github.com/tradingview/lightweight-charts",
  licence: "Apache-2.0", attribution: "https://www.tradingview.com/",
};
export function toSeriesData(points = []) {
  const seen = new Map();
  for (const p of points) if (p?.date && isFinite(p.total))
    seen.set(String(p.date).slice(0,10), { time: String(p.date).slice(0,10), value: p.total });
  return [...seen.values()].sort((a,b)=>a.time.localeCompare(b.time));
}
export function mountLightweightChart(lib, el, points, opts = {}) {
  if (!lib?.createChart || !el) return { mode: "fallback-svg" };
  const chart = lib.createChart(el, { autoSize: true, ...(opts.chartOptions||{}) });
  const series = chart.addAreaSeries
    ? chart.addAreaSeries(opts.seriesOptions||{})
    : chart.addSeries(lib.AreaSeries, opts.seriesOptions||{});
  series.setData(toSeriesData(points));
  chart.timeScale?.().fitContent?.();
  return { mode: "lightweight-charts", chart, series,
    setPoints: pts => series.setData(toSeriesData(pts)),
    attribution: LIGHTWEIGHT_CHARTS.attribution };
}

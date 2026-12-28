// Daily history snapshot: run by the scheduled workflow (server-side,
// no CORS), writes history.json next to index.html. One request per
// symbol per day; the app filters ranges locally — low consumption.
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const config = JSON.parse(readFileSync(new URL("data/quote-symbols.json", root)));
const symbols = [...new Set([...config.symbols, ...(config.fx || [])])];
const round = (n) => Math.round(n * 10000) / 10000;

async function yahooDaily(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d`;
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${symbol} ${res.status}`);
  const r = (await res.json())?.chart?.result?.[0];
  const stamps = r?.timestamp || [];
  const closes = r?.indicators?.quote?.[0]?.close || [];
  const points = stamps
    .map((t, i) => [new Date(t * 1000).toISOString().slice(0, 10), closes[i]])
    .filter(([, c]) => c > 0)
    .map(([d, c]) => [d, round(c)]);
  if (!points.length) throw new Error(`no history ${symbol}`);
  return points;
}

const series = {}, failures = [];
for (const s of symbols) {
  try { series[s] = await yahooDaily(s); } catch (e) { failures.push(s); console.error(String(e)); }
}
if (!Object.keys(series).length) { console.error("all history failed"); process.exit(1); }
writeFileSync(new URL("history.json", root),
  JSON.stringify({ generatedAt: new Date().toISOString(), source: "yahoo-daily", series, failures }) + "\n");
console.log(`wrote history for ${Object.keys(series).length} symbols, failures: ${failures.join(",") || "none"}`);

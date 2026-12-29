// Server-side quote snapshot: run by GitHub Actions (no CORS there),
// writes quotes.json next to index.html so the app reads it same-origin.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url);
const config = JSON.parse(readFileSync(new URL("data/quote-symbols.json", root)));
// Also include any real (non-EXAMPLE) symbols from the sample portfolio.
try {
  const sample = JSON.parse(readFileSync(new URL("data/sample-portfolio.json", root)));
  for (const p of sample.positions || [])
    if (p.symbol && !p.symbol.startsWith("EXAMPLE-")) config.symbols.push(p.symbol);
} catch {}
const symbols = [...new Set([...config.symbols, ...(config.fx || [])])];

async function yahoo(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`;
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${symbol} ${res.status}`);
  const data = await res.json();
  const r = data?.chart?.result?.[0], meta = r?.meta;
  const closes = (r?.indicators?.quote?.[0]?.close || []).filter((c) => c != null);
  const price = meta?.regularMarketPrice ?? closes.at(-1);
  if (!(price > 0)) throw new Error(`no price ${symbol}`);
  return {
    price: Number(price),
    previousClose: closes.length > 1 ? closes.at(-2) : (meta?.previousClose ?? null), // chartPreviousClose is range start, not last session
    dayStartPrice: meta?.regularMarketOpen ?? null,
    currency: meta?.currency || null,
    quotedAt: meta?.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null,
    source: "yahoo-snapshot",
  };
}

const quotes = {}, failures = [];
await Promise.all(symbols.map(async (s) => {
  try { quotes[s] = await yahoo(s); } catch (e) { failures.push(s); console.error(String(e)); }
}));
if (!Object.keys(quotes).length) { console.error("all quotes failed"); process.exit(1); }
const out = new URL("quotes.json", root);
// Skip rewrite (and noisy commit) when prices/times are unchanged.
if (existsSync(out)) {
  try {
    const old = JSON.parse(readFileSync(out));
    // Heartbeat: unchanged prices still prove the schedule ran; refresh
    // generatedAt at most every 30 min so the UI does not cry stale.
    if (JSON.stringify(old.quotes) === JSON.stringify(quotes)
        && Date.now() - Date.parse(old.generatedAt || 0) < 30 * 60 * 1000) { console.log("unchanged"); process.exit(0); }
  } catch {}
}
writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), quotes, failures }, null, 1) + "\n");
console.log(`wrote ${Object.keys(quotes).length} quotes, failures: ${failures.join(",") || "none"}`);

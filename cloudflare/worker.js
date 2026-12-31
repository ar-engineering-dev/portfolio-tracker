// External scheduler + live quote proxy (Cloudflare Workers, free plan).
//
// Why: GitHub `schedule` runs are best-effort and get delayed/dropped, and
// browser CORS proxies are unreliable. This Worker fixes both:
//  - scheduled(): every 5 min on weekdays it dispatches quotes.yml via the
//    GitHub API (workflow_dispatch is not subject to schedule dropping),
//    skipping the dispatch when the published snapshot is already fresh.
//  - fetch() GET /quotes?symbols=A,B: server-side Yahoo quotes with CORS,
//    so the app gets live prices in one request, no public proxies.
// No secret needed for the live endpoint: deploy as-is and paste the
// Worker URL into the app; it then fetches live prices every refresh and
// the snapshot scheduler becomes a mere fallback. Optional secret:
// GITHUB_TOKEN (fine-grained PAT, Actions: write, this repo only) enables
// scheduled() dispatch; without it scheduled() is a no-op. Vars:
// GITHUB_REPO, SNAPSHOT_URL, ALLOWED_ORIGIN (optional; default "*").

export const MAX_SYMBOLS = 30; // free plan: 50 subrequests/invocation
export const FRESH_MS = 4 * 60 * 1000;
const SYMBOL_RE = /^[A-Z0-9.^=_-]{1,20}$/;

export function parseSymbols(raw) {
  const out = [...new Set(String(raw || "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean))];
  if (!out.length || out.length > MAX_SYMBOLS || out.some((s) => !SYMBOL_RE.test(s)))
    throw new Error(`symbols must be 1-${MAX_SYMBOLS} valid tickers`);
  return out;
}

export function parseYahooChart(data) {
  const r = data?.chart?.result?.[0], meta = r?.meta;
  const closes = (r?.indicators?.quote?.[0]?.close || []).filter((c) => c != null);
  const price = meta?.regularMarketPrice ?? closes.at(-1);
  if (!(price > 0)) throw new Error("no price");
  return {
    price: Number(price),
    previousClose: closes.length > 1 ? closes.at(-2) : (meta?.previousClose ?? null),
    dayStartPrice: meta?.regularMarketOpen ?? null,
    currency: meta?.currency || null,
    quotedAt: meta?.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null,
    source: "yahoo-worker",
  };
}

export async function fetchWorkerQuotes(symbols, fetchImpl = fetch) {
  const quotes = {}, failures = [];
  await Promise.all(symbols.map(async (s) => {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?range=5d&interval=1d`;
      const res = await fetchImpl(url, { headers: { "user-agent": "Mozilla/5.0" } });
      if (!res.ok) throw new Error(`${s} ${res.status}`);
      quotes[s] = parseYahooChart(await res.json());
    } catch { failures.push(s); }
  }));
  if (!Object.keys(quotes).length) throw new Error(`all quotes failed: ${failures.join(",")}`);
  return { generatedAt: new Date().toISOString(), quotes, failures: failures.sort() };
}

export async function snapshotAgeMs(env, fetchImpl = fetch, now = Date.now()) {
  if (!env.SNAPSHOT_URL) return null;
  try {
    const res = await fetchImpl(`${env.SNAPSHOT_URL}?t=${now}`, { headers: { "cache-control": "no-cache" } });
    if (!res.ok) return null;
    const at = Date.parse((await res.json())?.generatedAt || "");
    return Number.isFinite(at) ? Math.max(0, now - at) : null;
  } catch { return null; }
}

export async function dispatchQuotesWorkflow(env, fetchImpl = fetch, now = Date.now()) {
  const ageMs = await snapshotAgeMs(env, fetchImpl, now);
  if (ageMs != null && ageMs < FRESH_MS) return { dispatched: false, reason: "snapshot-fresh", ageMs };
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) throw new Error("GITHUB_TOKEN/GITHUB_REPO not configured");
  const url = `https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/quotes.yml/dispatches`;
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) { // one retry on transient 5xx/network
    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: {
          authorization: `Bearer ${env.GITHUB_TOKEN}`,
          accept: "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
          "user-agent": "portfolio-tracker-scheduler",
          "content-type": "application/json",
        },
        body: JSON.stringify({ ref: env.GITHUB_REF || "main" }),
      });
      if (res.status === 204) return { dispatched: true, ageMs };
      lastError = new Error(`dispatch ${res.status}`);
      if (res.status < 500) break; // 401/403/404: token problem, retrying will not help
    } catch (e) { lastError = e; }
  }
  throw lastError;
}

function json(body, status, env) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "access-control-allow-origin": env.ALLOWED_ORIGIN || "*",
      "cache-control": status === 200 ? "public, max-age=60" : "no-store",
    },
  });
}

export async function handleRequest(request, env = {}, fetchImpl = fetch) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS")
    return new Response(null, { headers: { "access-control-allow-origin": env.ALLOWED_ORIGIN || "*", "access-control-allow-methods": "GET" } });
  if (url.pathname.endsWith("/health")) return json({ ok: true, at: new Date().toISOString() }, 200, env);
  if (!url.pathname.endsWith("/quotes")) return json({ error: "not found" }, 404, env);
  try {
    return json(await fetchWorkerQuotes(parseSymbols(url.searchParams.get("symbols")), fetchImpl), 200, env);
  } catch (e) { return json({ error: String(e.message || e) }, 502, env); }
}

export default {
  fetch: (request, env) => handleRequest(request, env),
  // Live-only mode (no PAT): cron is a no-op, /quotes needs no secret.
  // With a token, throwing on failure makes the cron run visibly failed
  // in the dashboard instead of silently leaving the snapshot stale.
  scheduled: async (_event, env, ctx) => {
    if (!env.GITHUB_TOKEN) return;
    ctx.waitUntil(dispatchQuotesWorkflow(env));
  },
};

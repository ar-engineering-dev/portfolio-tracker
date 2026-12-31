// Quote loading. No API keys live in this code.
//
// Providers, in order: same-origin quotes.json snapshot refreshed
// server-side by GitHub Actions (no CORS, most reliable), then Yahoo
// Finance chart API (direct), Stooq daily CSV
// (direct), then both again through a public CORS proxy, because Yahoo
// sends no CORS headers and Stooq's CSV endpoint now bot-walls some
// clients. A position that fails everywhere is reported missing; the UI
// falls back to the last snapshot / cost basis, never an invented price.

const STOOQ_URL = "https://stooq.com/q/l/?f=sd2t2ohlcv&h&e=csv&s=";
const YAHOO_URL = "https://query1.finance.yahoo.com/v8/finance/chart/";
const PROXIES = ["https://corsproxy.site/?url=","https://corsproxy.link/?url=","https://api.allorigins.win/raw?url=", "https://corsproxy.io/?url=", "https://api.cors.lol/?url=", "https://cors.eu.org/", "https://api.codetabs.com/v1/proxy?quest=", "https://test.cors.workers.dev/?"];

async function getText(url, fetchImpl) {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout?.(6000) });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.text();
}
async function getTextAny(url, fetchImpl) {
  try { return await getText(url, fetchImpl); } catch {}
  try {
  return await Promise.any(PROXIES.map(async (proxy) => {
    try { return await getText(proxy + encodeURIComponent(url), fetchImpl); }
    catch (e) { throw e; }
  }));
  } catch (e) { throw e?.errors?.at(-1) ?? e; }
}

/** Yahoo symbol for a position: native symbol already uses Yahoo suffixes. */
export function yahooSymbol(position) {
  return String(position.symbol || "").trim().toUpperCase();
}

export async function fetchYahooQuote(symbol, fetchImpl = fetch) {
  const url = `${YAHOO_URL}${encodeURIComponent(symbol)}?range=5d&interval=1d`;
  const data = JSON.parse(await getTextAny(url, fetchImpl));
  const result = data?.chart?.result?.[0];
  const meta = result?.meta;
  const closes = (result?.indicators?.quote?.[0]?.close || []).filter((c) => c != null);
  const price = meta?.regularMarketPrice ?? closes.at(-1);
  if (!(price > 0)) throw new Error(`No Yahoo quote for ${symbol}`);
  return {
    price: Number(price),
    previousClose: closes.length > 1 ? closes.at(-2) : (meta?.previousClose ?? null), // chartPreviousClose is range start, not last session
    dayStartPrice: meta?.regularMarketOpen ?? null,
    quotedAt: meta?.regularMarketTime
      ? new Date(meta.regularMarketTime * 1000).toISOString() : null,
    source: "yahoo",
  };
}

export async function fetchStooqQuote(quoteSymbol, fetchImpl = fetch) {
  const text = await getTextAny(STOOQ_URL + encodeURIComponent(quoteSymbol), fetchImpl);
  const [, line] = text.trim().split("\n");
  const [symbol, date, time, open, , , close] = (line || "").split(",");
  if (!close || close === "N/D" || !(Number(close) > 0)) {
    throw new Error(`No Stooq quote for ${symbol || quoteSymbol}`);
  }
  return {
    price: Number(close),
    dayStartPrice: Number(open) || null,
    quotedAt: `${date}T${time}Z`,
    source: "stooq",
  };
}

async function fetchPositionQuote(position, fetchImpl) {
  const errors = [];
  if (position.symbol && !position.symbol.startsWith("EXAMPLE-")) {
    try { return await fetchYahooQuote(yahooSymbol(position), fetchImpl); }
    catch (e) { errors.push(e); }
  }
  if (position.quoteSymbol) {
    try { return await fetchStooqQuote(position.quoteSymbol, fetchImpl); }
    catch (e) { errors.push(e); }
  }
  throw errors[0] || new Error(`No quote symbol for ${position.symbol}`);
}

/** FX multiplier currency->base, e.g. USD->EUR via EURUSD=X (USD per EUR). */
export async function fetchFxToBase(currency, baseCurrency, fetchImpl = fetch) {
  if (!currency || !baseCurrency || currency === baseCurrency) return 1;
  try {
    const q = await fetchYahooQuote(`${baseCurrency}${currency}=X`, fetchImpl);
    if (q.price > 0) return 1 / q.price;
  } catch { /* fall through to Stooq pair */ }
  const pair = `${baseCurrency}${currency}`.toLowerCase();
  const q = await fetchStooqQuote(pair, fetchImpl);
  return q.price > 0 ? 1 / q.price : 1;
}

/** Same-origin snapshot written by the scheduled workflow. */
export async function fetchSnapshot(fetchImpl = fetch) {
  const res = await fetchImpl(`quotes.json?t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`quotes.json ${res.status}`);
  const data = await res.json();
  if (!data?.quotes) throw new Error("quotes.json malformed");
  return data;
}
export const SNAPSHOT_STALE_MS = 45 * 60 * 1000; // cron is */15 Mon-Fri UTC
/** Stale = older than 3 missed crons on a weekday (weekend age is expected;
 * Monday gets 1h grace for the first runs). Missing/bad timestamp = stale. */
export function snapshotStaleness(generatedAt, now = new Date()) {
  const at = Date.parse(generatedAt || "");
  if (!Number.isFinite(at)) return { stale: true, ageMs: null };
  const ageMs = Math.max(0, now.getTime() - at);
  const day = now.getUTCDay();
  const weekday = day >= 1 && day <= 5 && !(day === 1 && now.getUTCHours() < 1);
  return { stale: weekday && ageMs > SNAPSHOT_STALE_MS, ageMs };
}
/** Monotonic merge: a flaky live provider must never make the UI jump
 * back to an older quote on the next refresh (visible flicker). */
export function mergeQuotesNewest(previous = {}, next = {}) {
  const out = { ...previous };
  for (const [symbol, q] of Object.entries(next || {})) {
    if (!q?.price) continue;
    const old = out[symbol];
    const oldAt = Date.parse(old?.quotedAt || ""), newAt = Date.parse(q.quotedAt || "");
    if (!old?.price || (Number.isFinite(newAt) && (!Number.isFinite(oldAt) || newAt >= oldAt))) out[symbol] = q;
  }
  return out;
}
export function snapshotFx(snapshot, currency, baseCurrency) {
  if (!currency || currency === baseCurrency) return 1;
  const direct = snapshot?.quotes?.[`${baseCurrency}${currency}=X`]?.price;
  if (direct > 0) return 1 / direct;
  const inverse = snapshot?.quotes?.[`${currency}${baseCurrency}=X`]?.price;
  return inverse > 0 ? inverse : null;
}

export async function fetchQuotes(portfolio, fetchImpl = fetch, { liveSymbols = new Set(), now = new Date(), onSnapshot = null, liveTimeoutMs = 5000 } = {}) {
  const snapshot = await fetchSnapshot(fetchImpl).catch(() => null);
  const { stale: snapshotStale, ageMs: snapshotAgeMs } = snapshotStaleness(snapshot?.generatedAt, now);
  // Stale snapshot (e.g. Pages not redeployed): bypass it for every position
  // and try live providers first; snapshot remains the fallback per position.
  const live = snapshotStale
    ? new Set((portfolio.positions || []).map((p) => p.symbol)) : liveSymbols;
  const fxCache = new Map();
  const fxFor = async (p) => {
    if (p.fxToBase != null) return p.fxToBase;
    const key = `${p.currency}->${portfolio.baseCurrency}`;
    if (!fxCache.has(key)) {
      const snapFx = snapshotFx(snapshot, p.currency, portfolio.baseCurrency);
      fxCache.set(key, snapFx != null ? Promise.resolve(snapFx)
        : fetchFxToBase(p.currency, portfolio.baseCurrency, fetchImpl).catch(() => null));
    }
    return fxCache.get(key);
  };
  const quotes = {};
  const failures = [];
  // Paint the server snapshot first: a hanging live provider must never
  // leave the previous localStorage total on screen.
  if (snapshot && onSnapshot) {
    const first = {};
    for (const p of portfolio.positions || []) {
      const snap = snapshot.quotes?.[yahooSymbol(p)];
      if (snap?.price > 0) first[p.symbol] = { ...snap, venue: p.venue, currency: p.currency,
        fxToBase: snapshotFx(snapshot, p.currency, portfolio.baseCurrency) ?? p.fxToBase ?? (p.currency === portfolio.baseCurrency ? 1 : null),
        previousClose: snap.previousClose ?? p.previousClose ?? null };
    }
    if (Object.keys(first).length) await onSnapshot(first);
  }
  const withDeadline = (promise) => Promise.race([promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("live quote timeout")), liveTimeoutMs))]);
  await Promise.all(
    (portfolio.positions || []).map(async (p) => {
      try {
        const snap = snapshot?.quotes?.[yahooSymbol(p)];
        let q;
        if (live.has(p.symbol)) { try { q = await withDeadline(fetchPositionQuote(p, fetchImpl)); } catch { q = snap; } }
        if (!q?.price) q = snap?.price > 0 ? snap : await withDeadline(fetchPositionQuote(p, fetchImpl));
        quotes[p.symbol] = {
          ...q,
          venue: p.venue,
          currency: p.currency,
          // null FX (provider down) must not silently become 1 for JPY/USD.
          fxToBase: (await fxFor(p)) ?? p.fxToBase ?? (p.currency === portfolio.baseCurrency ? 1 : null),
          previousClose: q.previousClose ?? p.previousClose ?? null,
        };
        if (quotes[p.symbol].fxToBase == null) failures.push(p.symbol); // core falls back to cost, flagged estimated
      } catch {
        failures.push(p.symbol);
      }
    }),
  );
  return { quotes, failures, snapshotAt: snapshot?.generatedAt || null, snapshotStale, snapshotAgeMs };
}


export function normalizeLiveEndpoint(endpoint) {
  if (typeof endpoint !== "string") return "";
  const trimmed = endpoint.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    url.pathname = url.pathname.replace(/\/+$/, "").replace(/\/quotes$/, "");
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/+$/, "");
  } catch {
    return trimmed.replace(/\/+$/, "").replace(/\/quotes$/, "");
  }
}


normalizeLiveEndpoint = function (endpoint) {
  if (typeof endpoint !== "string" || !endpoint.trim()) return null;
  try {
    const url = new URL(endpoint.trim());
    if (url.protocol !== "https:") return null;
    url.pathname = url.pathname.replace(/\/+$/, "").replace(/\/quotes$/, "");
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/+$/, "");
  } catch { return null; }
};

const fetchQuotesBase = fetchQuotes;
fetchQuotes = async function (portfolio, fetchImpl = fetch, options = {}) {
  const endpoint = normalizeLiveEndpoint(options.liveEndpoint);
  const liveSymbols = options.liveSymbols;
  if (!endpoint || !liveSymbols || liveSymbols.size === 0) return fetchQuotesBase(portfolio, fetchImpl, options);
  try {
    const symbols = [...liveSymbols];
    const response = await fetchImpl(endpoint + "/quotes?symbols=" + encodeURIComponent(symbols.join(",")));
    if (!response.ok) throw new Error("worker " + response.status);
    const data = await response.json();
    const workerQuotes = data.quotes || {};
    const base = await fetchQuotesBase(portfolio, fetchImpl, { ...options, liveSymbols: new Set() });
    const quotes = { ...base.quotes };
    const succeeded = new Set();
    for (const position of portfolio.positions) {
      if (!liveSymbols.has(position.symbol)) continue;
      const quote = workerQuotes[position.symbol];
      if (!quote || !Number.isFinite(quote.price)) continue;
      quotes[position.symbol] = { ...quotes[position.symbol], symbol: position.symbol, price: quote.price, currency: quote.currency || position.currency, fxToBase: quote.fxToBase ?? quotes[position.symbol]?.fxToBase ?? 1, previousClose: quote.previousClose ?? quotes[position.symbol]?.previousClose, source: "worker" };
      succeeded.add(position.symbol);
    }
    return { ...base, quotes, failures: base.failures.filter((symbol) => !succeeded.has(symbol)) };
  } catch {
    return fetchQuotesBase(portfolio, fetchImpl, options);
  }
};


const fetchQuotesWorkerV1 = fetchQuotes;
fetchQuotes = async function (portfolio, fetchImpl = fetch, options = {}) {
  const result = await fetchQuotesWorkerV1(portfolio, fetchImpl, options);
  const endpoint = normalizeLiveEndpoint(options.liveEndpoint);
  if (!endpoint || !options.liveSymbols?.size) return result;
  try {
    const response = await fetchImpl(endpoint + "/quotes?symbols=" + encodeURIComponent([...options.liveSymbols].join(",")));
    const data = await response.json();
    const fx = data.fx || {};
    for (const position of portfolio.positions) {
      const quote = result.quotes[position.symbol];
      const workerQuote = data.quotes?.[position.symbol];
      if (!quote || quote.source !== "worker" || !workerQuote) continue;
      const currency = workerQuote.currency || workerQuote.quoteCurrency || position.currency;
      const base = portfolio.baseCurrency;
      if (currency === base) quote.fxToBase = 1;
      else if (Number.isFinite(fx[base + currency])) quote.fxToBase = 1 / fx[base + currency];
      else if (Number.isFinite(fx[currency + base])) quote.fxToBase = fx[currency + base];
      else if (Number.isFinite(workerQuote.fxToBase)) quote.fxToBase = workerQuote.fxToBase;
    }
  } catch {}
  return result;
};


fetchQuotes = async function (portfolio, fetchImpl = fetch, options = {}) {
  const endpoint = normalizeLiveEndpoint(options.liveEndpoint);
  const liveSymbols = options.liveSymbols;
  if (!endpoint || !liveSymbols || liveSymbols.size === 0) return fetchQuotesBase(portfolio, fetchImpl, options);
  const base = await fetchQuotesBase(portfolio, fetchImpl, { ...options, liveSymbols: new Set() });
  try {
    const symbols = [...liveSymbols];
    const fxSymbols = [...new Set(portfolio.positions.filter((p) => liveSymbols.has(p.symbol) && p.currency !== portfolio.baseCurrency).map((p) => portfolio.baseCurrency + p.currency + "=X"))];
    const requested = [...symbols, ...fxSymbols];
    const response = await fetchImpl(endpoint + "/quotes?symbols=" + encodeURIComponent(requested.join(",")));
    if (!response.ok) throw new Error("worker " + response.status);
    const data = await response.json();
    const workerQuotes = data.quotes || {};
    const quotes = { ...base.quotes };
    const succeeded = new Set();
    for (const position of portfolio.positions) {
      if (!liveSymbols.has(position.symbol)) continue;
      const quote = workerQuotes[position.symbol];
      if (!quote || !Number.isFinite(quote.price)) continue;
      const currency = quote.currency || quote.quoteCurrency || position.currency;
      let fxToBase = 1;
      if (currency !== portfolio.baseCurrency) {
        const pair = workerQuotes[portfolio.baseCurrency + currency + "=X"];
        const inverse = workerQuotes[currency + portfolio.baseCurrency + "=X"];
        if (Number.isFinite(pair?.price)) fxToBase = 1 / pair.price;
        else if (Number.isFinite(inverse?.price)) fxToBase = inverse.price;
        else fxToBase = quotes[position.symbol]?.fxToBase ?? 1;
      }
      quotes[position.symbol] = { ...quotes[position.symbol], symbol: position.symbol, price: quote.price, currency, fxToBase, previousClose: quote.previousClose ?? quotes[position.symbol]?.previousClose, source: "worker" };
      succeeded.add(position.symbol);
    }
    return { ...base, quotes, failures: base.failures.filter((symbol) => !succeeded.has(symbol)) };
  } catch {
    return fetchQuotesBase(portfolio, fetchImpl, options);
  }
};

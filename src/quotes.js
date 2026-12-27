// Quote loading. No API keys live in this code.
//
// Providers, in order: Yahoo Finance chart API (direct), Stooq daily CSV
// (direct), then both again through a public CORS proxy, because Yahoo
// sends no CORS headers and Stooq's CSV endpoint now bot-walls some
// clients. A position that fails everywhere is reported missing; the UI
// falls back to the last snapshot / cost basis, never an invented price.

const STOOQ_URL = "https://stooq.com/q/l/?f=sd2t2ohlcv&h&e=csv&s=";
const YAHOO_URL = "https://query1.finance.yahoo.com/v8/finance/chart/";
const PROXY_URLS = ['https://corsproxy.site/?url=', 'https://corsproxy.link/?url=', 'https://api.allorigins.win/raw?url='];
const proxied = (proxy, url) => proxy + encodeURIComponent(url);

async function getText(url, fetchImpl) {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout?.(8000) });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.text();
}
async function getTextAny(url, fetchImpl) {
  let lastError;
  for (const candidate of [url, ...PROXY_URLS.map((proxy) => proxied(proxy, url))]) {
    try { return await getText(candidate, fetchImpl); }
    catch (error) { lastError = error; }
  }
  throw lastError;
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
    previousClose: meta?.chartPreviousClose ?? (closes.length > 1 ? closes.at(-2) : null),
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

export async function fetchQuotes(portfolio, fetchImpl = fetch) {
  const fxCache = new Map();
  const fxFor = async (p) => {
    if (p.fxToBase != null) return p.fxToBase;
    const key = `${p.currency}->${portfolio.baseCurrency}`;
    if (!fxCache.has(key)) {
      fxCache.set(key, fetchFxToBase(p.currency, portfolio.baseCurrency, fetchImpl).catch(() => null));
    }
    return fxCache.get(key);
  };
  const quotes = {};
  const failures = [];
  await Promise.all(
    (portfolio.positions || []).map(async (p) => {
      try {
        const q = await fetchPositionQuote(p, fetchImpl);
        quotes[p.symbol] = {
          ...q,
          venue: p.venue,
          currency: p.currency,
          // null FX (provider down) must not silently become 1 for JPY/USD.
          fxToBase: (await fxFor(p)) ?? p.fxToBase ?? (p.currency === portfolio.baseCurrency ? 1 : null),
          previousClose: q.previousClose ?? p.previousClose ?? null,
        };
        if (quotes[p.symbol].fxToBase == null) { delete quotes[p.symbol]; failures.push(p.symbol); }
      } catch {
        failures.push(p.symbol);
      }
    }),
  );
  return { quotes, failures };
}

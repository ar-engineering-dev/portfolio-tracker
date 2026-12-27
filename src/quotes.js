// Quote loading. No API keys live in this code.
//
// Default provider: Stooq's free daily CSV endpoint (no key, delayed data,
// symbol mapping is the user's responsibility via `quoteSymbol` in their
// portfolio JSON). See docs/price-sources.md for limits and alternatives.
//
// If a position has no `quoteSymbol`, or the fetch fails, the position is
// reported as missing a quote instead of showing an invented price.

const STOOQ_URL = "https://stooq.com/q/l/?f=sd2t2ohlcv&h&e=csv&s=";

export async function fetchStooqQuote(quoteSymbol, fetchImpl = fetch) {
  const response = await fetchImpl(STOOQ_URL + encodeURIComponent(quoteSymbol));
  if (!response.ok) throw new Error(`Stooq returned ${response.status}`);
  const [, line] = (await response.text()).trim().split("\n");
  const [symbol, date, time, open, , , close] = line.split(",");
  if (!close || close === "N/D") throw new Error(`No Stooq quote for ${symbol}`);
  return {
    price: Number(close),
    dayStartPrice: Number(open) || null,
    quotedAt: `${date}T${time}Z`,
    source: "stooq",
  };
}

/** FX multiplier currency->base via Stooq pair (e.g. EURUSD = USD per EUR). */
export async function fetchFxToBase(currency, baseCurrency, fetchImpl = fetch) {
  if (!currency || !baseCurrency || currency === baseCurrency) return 1;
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
      fxCache.set(key, fetchFxToBase(p.currency, portfolio.baseCurrency, fetchImpl).catch(() => 1));
    }
    return fxCache.get(key);
  };
  const quotes = {};
  const failures = [];
  await Promise.all(
    (portfolio.positions || []).map(async (p) => {
      if (!p.quoteSymbol) { failures.push(p.symbol); return; }
      try {
        const q = await fetchStooqQuote(p.quoteSymbol, fetchImpl);
        quotes[p.symbol] = {
          ...q,
          venue: p.venue,
          currency: p.currency,
          fxToBase: await fxFor(p),
          previousClose: p.previousClose ?? null,
        };
      } catch {
        failures.push(p.symbol);
      }
    }),
  );
  return { quotes, failures };
}

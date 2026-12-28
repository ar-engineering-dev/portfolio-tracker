// Import adapters. Person-agnostic: accepts the native format and common
// hand-maintained variants (e.g. {cashEur, positions:[{shares, avgCost,
// costCurrency, purchases:[{shares,price,fees}]}]}). No data leaves the browser.

const num = (v) => (v == null || v === "" ? null : Number(String(v).replace(",", ".")));

export function inferVenue(symbol = "", currency = "") {
  const s = String(symbol).toUpperCase();
  if (s.endsWith(".DE") || s.endsWith(".F")) return "XETRA";
  if (s.endsWith(".T") || s.endsWith(".JP")) return "TSE";
  if (currency === "JPY") return "TSE";
  if (currency === "EUR") return "XETRA";
  return "NASDAQ";
}
export function inferCurrency(symbol = "", fallback = "EUR") {
  const s = String(symbol).toUpperCase();
  if (s.endsWith(".DE") || s.endsWith(".F")) return "EUR";
  if (s.endsWith(".T") || s.endsWith(".JP")) return "JPY";
  if (/^[A-Z][A-Z0-9.-]*$/.test(s) && !s.includes(".")) return "USD";
  return fallback;
}
export function inferQuoteSymbol(symbol = "") {
  const s = String(symbol).trim();
  if (!s || s.startsWith("EXAMPLE-")) return undefined;
  const up = s.toUpperCase();
  if (up.endsWith(".DE") || up.endsWith(".F")) return s.toLowerCase();
  if (up.endsWith(".T")) return `${s.slice(0, -2)}.jp`.toLowerCase();
  if (!s.includes(".")) return `${s.toLowerCase()}.us`;
  return s.toLowerCase();
}

function costBasis(p, quantity) {
  const direct = num(p.costBasis ?? p.cost ?? p.invested ?? p.totalCost);
  if (direct != null) return direct;
  if (Array.isArray(p.purchases) && p.purchases.length) {
    return p.purchases.reduce((a, b) =>
      a + (num(b.shares ?? b.quantity) || 0) * (num(b.price) || 0) + (num(b.fees) || 0), 0);
  }
  const avg = num(p.avgCost ?? p.averageCost ?? p.precioMedio ?? p.costPerShare);
  return avg != null && quantity != null ? avg * quantity : null;
}

/** Normalize any supported shape to the native portfolio format. */
export function normalizePortfolio(data) {
  if (!data || typeof data !== "object") return data;
  const rawPositions = data.positions ?? data.posiciones ?? data.holdings ?? [];
  const baseCurrency = data.baseCurrency ?? data.currency ??
    (data.cashEur != null ? "EUR" : "EUR");
  const cash = num(data.cash ?? data.cashEur ?? data.efectivo ?? data.cashBalance) ?? 0;
  const positions = (Array.isArray(rawPositions) ? rawPositions : []).map((p) => {
    const symbol = String(p.symbol ?? p.ticker ?? p.isin ?? p.id ?? "").trim();
    const quantity = num(p.quantity ?? p.shares ?? p.participaciones ?? p.units);
    const currency = p.currency ?? p.priceCurrency ??
      inferCurrency(symbol, p.costCurrency ?? baseCurrency);
    return {
      symbol,
      name: p.name ?? p.nombre ?? symbol,
      venue: p.venue ?? p.exchange ?? p.mercado ?? inferVenue(symbol, currency),
      currency,
      quantity,
      costBasis: costBasis(p, quantity),
      costCurrency: p.costCurrency ?? currency,
      // Cost already in base currency (e.g. bought via EUR broker for a
      // JPY/USD listing) must never be FX-converted again in fallback.
      ...((p.costCurrency ?? currency) === baseCurrency
        ? { costBasisBase: costBasis(p, quantity) } : {}),
      ...(p.isin ? { isin: p.isin } : {}),
      quoteSymbol: p.quoteSymbol ?? inferQuoteSymbol(symbol),
      ...(p.fxToBase != null ? { fxToBase: num(p.fxToBase) } : {}),
      ...(p.previousClose != null ? { previousClose: num(p.previousClose) } : {}),
    };
  });
  return { baseCurrency, cash, positions };
}

/** Parse pasted/file text; tolerates a BOM and surrounding whitespace. */
export function parsePortfolioText(text) {
  return normalizePortfolio(JSON.parse(String(text).replace(/^\uFEFF/, "").trim()));
}

/** ?portfolio=<url> (alias ?url=) deep link for the demo page. */
export function portfolioUrlFromSearch(search = "") {
  const params = new URLSearchParams(search);
  const url = params.get("portfolio") || params.get("url");
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : null;
  } catch { return null; }
}

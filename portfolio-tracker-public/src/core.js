// Core calculations for Portfolio Tracker. No personal data, no API keys.
// Works in the browser (ES module) and in Node for tests.
import { venueCalendar } from "./calendars.js";

export function validatePortfolio(data) {
  const errors = [];
  if (!data || typeof data !== "object") return ["Portfolio must be a JSON object."];
  if (!Array.isArray(data.positions)) errors.push("positions must be an array.");
  else {
    data.positions.forEach((p, i) => {
      for (const field of ["symbol", "name", "venue", "currency", "quantity", "costBasis"]) {
        if (p[field] === undefined || p[field] === "") errors.push(`positions[${i}].${field} is required.`);
      }
      if (!(Number(p.quantity) > 0)) errors.push(`positions[${i}].quantity must be > 0.`);
      if (!(Number(p.costBasis) >= 0)) errors.push(`positions[${i}].costBasis must be >= 0.`);
    });
  }
  if (data.cash !== undefined && !(Number(data.cash) >= 0)) errors.push("cash must be >= 0.");
  if (!data.baseCurrency) errors.push("baseCurrency is required (for example \"EUR\").");
  return errors;
}

/**
 * quotes: { SYMBOL: { price, previousClose, sessionClose, currency, venue,
 *                     quotedAt (ISO string), fxToBase (multiplier to base currency) } }
 * - previousClose: close before the current/last session (session-style day gain).
 * - sessionClose: close of the last completed session; if the market is open
 *   this is normally the previous close, if closed it is the last close.
 * - dayStartPrice: price at local midnight (Trade-Republic-style "today").
 * Any of these may be missing; the affected gain is then reported as null
 * instead of being invented.
 */
export function computePortfolio(portfolio, quotes = {}) {
  const rows = (portfolio.positions || []).map((p) => {
    const q = quotes[p.symbol] || {};
    const fxKnown = q.fxToBase ?? p.fxToBase ??
      (p.currency === portfolio.baseCurrency ? 1 : null);
    const fx = Number(fxKnown ?? 1);
    const price = q.price != null ? Number(q.price) : null;
    const cost = p.costBasisBase != null ? Number(p.costBasisBase) : Number(p.costBasis) * fx;
    // No live quote: fall back to cost basis so the total is never blank,
    // flagged estimated so the UI can say so instead of inventing a price.
    const estimated = price == null || fxKnown == null;
    const value = estimated ? (p.costBasisBase != null || fxKnown != null ? cost : null) : price * Number(p.quantity) * fx;
    const gain = (reference) =>
      price != null && reference != null
        ? (price - Number(reference)) * Number(p.quantity) * fx
        : null;
    return {
      ...p,
      price,
      estimated,
      venue: q.venue || p.venue,
      quotedAt: q.quotedAt || null,
      value,
      cost,
      totalGain: value != null ? value - cost : null,
      // Gain over the last completed trading session of that venue.
      sessionGain: gain(q.sessionReference ?? q.previousClose),
      // Gain since local midnight, the way some brokers show "today".
      todayGain: gain(q.dayStartPrice),
    };
  });
  const sum = (key) => {
    const known = rows.filter((r) => r[key] != null);
    return known.length ? known.reduce((acc, r) => acc + r[key], 0) : null;
  };
  const invested = sum("value");
  const cash = Number(portfolio.cash || 0);
  return {
    rows,
    invested,
    cash,
    total: (invested ?? 0) + cash,
    estimated: rows.some((r) => r.estimated),
    totalGain: sum("totalGain"),
    sessionGain: sum("sessionGain"),
    todayGain: sum("todayGain"),
    movers: [...rows]
      .filter((r) => r.sessionGain != null)
      .sort((a, b) => b.sessionGain - a.sessionGain),
    missingQuotes: rows.filter((r) => r.estimated).map((r) => r.symbol),
  };
}

export function freshness(quotedAt, now = new Date()) {
  if (!quotedAt) return { label: "no quote time", ageSeconds: null, stale: true };
  const ageSeconds = Math.max(0, Math.round((now - new Date(quotedAt)) / 1000));
  const label =
    ageSeconds < 60 ? `${ageSeconds}s ago`
    : ageSeconds < 3600 ? `${Math.floor(ageSeconds / 60)}m ago`
    : ageSeconds < 86400 ? `${Math.floor(ageSeconds / 3600)}h ago`
    : `${Math.floor(ageSeconds / 86400)}d ago`;
  return { label, ageSeconds, stale: ageSeconds > 15 * 60 };
}

function partsInZone(date, timeZone) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    weekday: parts.weekday, // Mon, Tue, ...
  };
}

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/**
 * Decide whether a venue is open using the external calendar file
 * (data/exchange-calendars.json). The calendar is data, not code, so
 * holidays and hours can be updated without touching this logic.
 * Returns { status: "open" | "extended" | "closed", reason, localDate }.
 */
export function marketStatus(calendar, venueId, now = new Date()) {
  const venue = calendar?.venues?.[venueId];
  if (!venue) return { status: "unknown", reason: `Unknown venue ${venueId}`, localDate: null };
  const local = partsInZone(now, venue.timeZone);
  const { holidays, earlyCloses } = venueCalendar(venue, Number(local.date.slice(0, 4)));
  if (holidays.has(local.date)) {
    return { status: "closed", reason: "Exchange holiday", localDate: local.date };
  }
  if (["Sat", "Sun"].includes(local.weekday)) {
    return { status: "closed", reason: "Weekend", localDate: local.date };
  }
  const early = earlyCloses[local.date];
  const regularEnd = early || venue.regular.close;
  const inRange = (range, endOverride) =>
    range && local.minutes >= toMinutes(range.open) &&
    local.minutes < toMinutes(endOverride || range.close);
  if (inRange(venue.regular, regularEnd)) {
    return { status: "open", reason: early ? "Open, early close today" : "Regular session", localDate: local.date };
  }
  if (inRange(venue.extended)) {
    return { status: "extended", reason: "Extended-hours trading", localDate: local.date };
  }
  return { status: "closed", reason: "Outside trading hours", localDate: local.date };
}

export function formatMoney(amount, currency = "EUR", locale = "en-GB") {
  if (amount == null || Number.isNaN(amount)) return "—";
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount);
}

export function formatSigned(amount, currency = "EUR", locale = "en-GB") {
  if (amount == null || Number.isNaN(amount)) return "—";
  const sign = amount > 0 ? "+" : amount < 0 ? "−" : "";
  return sign + formatMoney(Math.abs(amount), currency, locale);
}

/** Escape user-imported text before it reaches innerHTML. */
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/** Allocation shares (0..1) by position value, cash included as its own slice. */
export function allocation(result) {
  const total = result?.total;
  if (!total || total <= 0) return [];
  const slices = result.rows.filter((r) => r.value > 0)
    .map((r) => ({ label: r.symbol, share: r.value / total }));
  if (result.cash > 0) slices.push({ label: "Cash", share: result.cash / total });
  return slices.sort((a, b) => b.share - a.share);
}

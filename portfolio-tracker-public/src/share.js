// Anonymous sharing: weights only — no quantities, cost basis, cash or
// names leave the browser unless the user explicitly copies the link.
// Comparison is local and opt-in: a shared portfolio is never uploaded
// and never overwrites the saved one.

/** Allocation weights (0..1) from a computePortfolio result. */
export function anonymizedShare(result, baseCurrency = "EUR") {
  const total = result?.total;
  if (!total || total <= 0) return null;
  const positions = result.rows
    .filter((r) => r.value > 0)
    .map((r) => ({ symbol: r.symbol, venue: r.venue, currency: r.currency,
                   weight: Math.round((r.value / total) * 10000) / 10000 }))
    .sort((a, b) => b.weight - a.weight);
  return { v: 1, kind: "anonymized-weights", baseCurrency,
           cashWeight: Math.round(((result.cash || 0) / total) * 10000) / 10000, positions };
}

const b64urlEncode = (text) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const b64urlDecode = (code) => {
  const padded = code.replaceAll("-", "+").replaceAll("_", "/")
    .padEnd(Math.ceil(code.length / 4) * 4, "=");
  return new TextDecoder().decode(
    Uint8Array.from(atob(padded), (c) => c.charCodeAt(0)));
};

export function shareLink(share, baseUrl) {
  if (!share) return null;
  return `${baseUrl.split("#")[0]}#share=${b64urlEncode(JSON.stringify(share))}`;
}

export function parseShareHash(hash = "") {
  const match = String(hash).match(/[#&]share=([A-Za-z0-9_-]+)/);
  if (!match) return null;
  try {
    const data = JSON.parse(b64urlDecode(match[1]));
    return validateShare(data) ? data : null;
  } catch { return null; }
}

export function validateShare(data) {
  return Boolean(data && data.kind === "anonymized-weights" &&
    Array.isArray(data.positions) && data.positions.length &&
    data.positions.every((p) => p.symbol && p.weight > 0 && p.weight <= 1));
}

/** Side-by-side weights: mine vs shared, plus overlap (shared weight). */
export function compareShares(mine, theirs) {
  const mineMap = new Map((mine?.positions || []).map((p) => [p.symbol, p.weight]));
  const theirMap = new Map((theirs?.positions || []).map((p) => [p.symbol, p.weight]));
  const symbols = [...new Set([...mineMap.keys(), ...theirMap.keys()])];
  const rows = symbols.map((symbol) => ({
    symbol, mine: mineMap.get(symbol) || 0, theirs: theirMap.get(symbol) || 0,
    diff: (mineMap.get(symbol) || 0) - (theirMap.get(symbol) || 0),
  })).sort((a, b) => Math.max(b.mine, b.theirs) - Math.max(a.mine, a.theirs));
  const overlap = rows.reduce((acc, r) => acc + Math.min(r.mine, r.theirs), 0);
  return { rows, overlap,
           myCash: mine?.cashWeight || 0, theirCash: theirs?.cashWeight || 0 };
}

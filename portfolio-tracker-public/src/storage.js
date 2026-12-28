// Local-only persistence. Portfolio + last quote snapshot live in this
// browser's localStorage: the UI paints instantly and works offline with
// the last known prices (clearly timestamped); fresh prices need network.
import { normalizePortfolio } from "./import.js";

const KEY = "portfolio-tracker:portfolio";
const SNAPSHOT_KEY = "portfolio-tracker:snapshot";
const store = () => globalThis.localStorage;

export function savePortfolio(portfolio) { store().setItem(KEY, JSON.stringify(normalizePortfolio(portfolio))); }
export const isSamplePortfolio = (p) =>
  !!p?.positions?.length && p.positions.every((x) => String(x.symbol).startsWith("EXAMPLE-"));
export function loadPortfolio() {
  try {
    const raw = store().getItem(KEY);
    const parsed = raw ? normalizePortfolio(JSON.parse(raw)) : null;
    // Legacy bug: the fictional sample used to be saved over the real
    // portfolio. Purge it so it never auto-loads as if it were the user's.
    if (isSamplePortfolio(parsed)) { clearPortfolio(); return null; }
    return parsed;
  } catch { return null; }
}
export function clearPortfolio() { store().removeItem(KEY); store().removeItem(SNAPSHOT_KEY); }

/** Cache last quotes so reopening (even offline) shows data, not a blank. */
export function saveSnapshot(quotes, savedAt = new Date()) {
  try { store().setItem(SNAPSHOT_KEY, JSON.stringify({ quotes, savedAt: savedAt.toISOString() })); }
  catch { /* storage full/blocked: app still works online */ }
}
export function loadSnapshot() {
  try {
    const raw = store().getItem(SNAPSHOT_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.quotes ? parsed : null;
  } catch { return null; }
}

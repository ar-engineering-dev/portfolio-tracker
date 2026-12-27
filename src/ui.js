// Pure view helpers for the mobile-first dashboard. No DOM, no fetching:
// app.js feeds these computed rows and paints the result.
export const PALETTE = ["#6366f1","#06b6d4","#f59e0b","#10b981","#ec4899","#8b5cf6","#64748b","#f97316","#14b8a6","#eab308"];

export function sortByValue(rows = []) {
  return [...rows].sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
}

export function shareOf(value, total) {
  if (!total || value == null) return 0;
  return Math.max(0, Math.min(1, value / total));
}

// SVG polyline points for a value history; flat/empty series stay honest
// (a centred line, never an invented trend).
export function sparklinePoints(values = [], width = 320, height = 72, pad = 4) {
  const nums = values.filter((v) => Number.isFinite(v));
  if (!nums.length) return "";
  if (nums.length === 1) return `${pad},${height / 2} ${width - pad},${height / 2}`;
  const min = Math.min(...nums), max = Math.max(...nums), span = max - min || 1;
  return nums.map((v, i) => {
    const x = pad + (i / (nums.length - 1)) * (width - pad * 2);
    const y = height - pad - ((v - min) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
}

export function trendClass(values = []) {
  const nums = values.filter((v) => Number.isFinite(v));
  if (nums.length < 2) return "";
  const d = nums[nums.length - 1] - nums[0];
  return d > 0 ? "positive" : d < 0 ? "negative" : "";
}

// One entry per venue for the markets strip, worst status wins per venue.
export function marketSummary(rows = [], statusFor) {
  const rank = { open: 0, extended: 1, closed: 2, unknown: 3 };
  const byVenue = new Map();
  for (const r of rows) {
    const m = statusFor(r.venue);
    const prev = byVenue.get(r.venue);
    if (!prev || rank[m.status] < rank[prev.status]) {
      byVenue.set(r.venue, { venue: r.venue, status: m.status, reason: m.reason });
    }
  }
  return [...byVenue.values()].sort((a, b) => rank[a.status] - rank[b.status] || a.venue.localeCompare(b.venue));
}

// Append a total to the local history (deduped, capped) for the hero chart.
export function pushHistory(history = [], total, now = Date.now(), cap = 90) {
  if (!Number.isFinite(total)) return history;
  const last = history[history.length - 1];
  if (last && Math.abs(last.total - total) < 0.005 && now - last.at < 60_000) return history;
  return [...history, { at: now, total }].slice(-cap);
}

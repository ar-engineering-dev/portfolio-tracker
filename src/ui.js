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

// Interactive chart geometry (pure, testable): dated points -> SVG coords,
// axis ticks and tooltip payload. Padding leaves room for axis labels.
export function chartModel(points = [], width = 360, height = 150) {
  const pts = points.filter((p) => Number.isFinite(p?.total));
  const pad = { l: 52, r: 10, t: 10, b: 24 };
  if (!pts.length) return { coords: [], ticks: [], xLabels: [], min: 0, max: 0, pad, width, height };
  let min = Math.min(...pts.map((p) => p.total)), max = Math.max(...pts.map((p) => p.total));
  if (min === max) { min -= 1; max += 1; }
  const span = max - min; min -= span * 0.08; max += span * 0.08;
  const iw = width - pad.l - pad.r, ih = height - pad.t - pad.b;
  const coords = pts.map((p, i) => ({
    x: pad.l + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw),
    y: pad.t + (1 - (p.total - min) / (max - min)) * ih,
    date: p.date, total: p.total, index: i,
  }));
  const ticks = [0, 0.5, 1].map((f) => ({ value: min + f * (max - min), y: pad.t + (1 - f) * ih }));
  const picks = [...new Set([0, Math.floor((pts.length - 1) / 2), pts.length - 1])];
  const xLabels = picks.map((i) => ({ x: coords[i].x, date: pts[i].date, anchor: i === 0 ? "start" : i === pts.length - 1 ? "end" : "middle" }));
  return { coords, ticks, xLabels, min, max, pad, width, height };
}
export function nearestIndex(coords = [], x = 0) {
  let best = -1, dist = Infinity;
  coords.forEach((c, i) => { const d = Math.abs(c.x - x); if (d < dist) { dist = d; best = i; } });
  return best;
}
export function tooltipData(points = [], index = 0) {
  const p = points[index]; if (!p) return null;
  const first = points[0], prev = points[index - 1];
  const ch = (ref) => ref ? { absolute: p.total - ref.total, percent: ref.total ? ((p.total - ref.total) / ref.total) * 100 : null } : null;
  return { date: p.date, total: p.total, sinceStart: ch(first), sincePrev: ch(prev) };
}
export function compactAxis(value, currency = "EUR") {
  try { return new Intl.NumberFormat("en", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(value); }
  catch { return String(Math.round(value)); }
}

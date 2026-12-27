import {
  computePortfolio, validatePortfolio, marketStatus, freshness,
  formatMoney, formatSigned, escapeHtml, allocation,
} from "./core.js";
import { fetchQuotes } from "./quotes.js";
import { savePortfolio, loadPortfolio, clearPortfolio, saveSnapshot, loadSnapshot } from "./storage.js";
import { mountWidget } from "./widget.js";
import { parsePortfolioText, normalizePortfolio, portfolioUrlFromSearch } from "./import.js";
import { PALETTE, sortByValue, shareOf, sparklinePoints, trendClass, marketSummary, pushHistory } from "./ui.js";
import { RANGES, portfolioSeries, filterRange, seriesChange } from "./history.js";
import { OFFICIAL_SOURCES, officialLink, newsForPositions, fetchNews } from "./news.js";
import { anonymizedShare, shareLink, parseShareHash, compareShares } from "./share.js";

const $ = (id) => document.getElementById(id);
const signClass = (n) => (n > 0 ? "positive" : n < 0 ? "negative" : "");

let savedPortfolio = loadPortfolio(); // auto-loads before anything else
let portfolio = savedPortfolio;
let viewingSample = false;
let sampleQuotes = null;
let calendars = null;
let timer = null;
let lastResult = null;
let historyData = null, historyRange = localStorage.getItem("portfolio-tracker-range") || "1M";
let sharedPortfolio = parseShareHash(location.hash); // compare only, never overwrites saved
const HISTORY_KEY = "portfolio-tracker-history";
const loadHistory = () => { try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch { return []; } };

async function loadCalendars() {
  if (!calendars) {
    calendars = await (await fetch("data/exchange-calendars.json")).json();
  }
  return calendars;
}

function setStatus(message) { $("status").textContent = message; }
function syncSavedUI() {
  $("savedBadge").hidden = !savedPortfolio;
  $("savedBadge").textContent = viewingSample
    ? "Viewing fictional sample — your saved portfolio is untouched"
    : "Saved in this browser — auto-loads on open";
  $("clearButton").hidden = !savedPortfolio;
  $("empty").hidden = Boolean(portfolio);
  if (!portfolio) $("settings").open = true;
}

async function render(quotes) {
  const calendar = await loadCalendars();
  const result = computePortfolio(portfolio, quotes);
  const currency = portfolio.baseCurrency;
  $("app").hidden = false; $("empty").hidden = true;
  $("total").textContent = formatMoney(result.total, currency) + (result.estimated ? " *" : "");
  $("split").innerHTML = `<span>Invested <b>${formatMoney(result.invested, currency)}</b></span><span>Cash <b>${formatMoney(result.cash, currency)}</b></span>`;
  $("splitInvested").style.width = `${shareOf(result.invested, result.total) * 100}%`;
  $("splitCash").style.width = `${shareOf(result.cash, result.total) * 100}%`;
  const session = $("sessionGain");
  session.textContent = formatSigned(result.sessionGain, currency);
  session.className = `big-gain ${signClass(result.sessionGain)}`;
  const today = $("todayGain");
  today.textContent = formatSigned(result.todayGain, currency);
  today.className = `today-gain ${signClass(result.todayGain)}`;
  lastResult = result;
  // Hero chart: daily closes from the server-side history snapshot,
  // filtered locally per range. Falls back to totals observed here.
  const local = viewingSample ? [] : pushHistory(loadHistory(), result.total);
  if (!viewingSample) { try { localStorage.setItem(HISTORY_KEY, JSON.stringify(local)); } catch {} }
  renderChart(result, local);
  renderCompare();
  if ($("newsToggle").checked) renderNews();
  const movers = result.movers;
  const chips = [...movers.slice(0, 2), ...movers.slice(-2).reverse()].filter((m, i, a) => a.indexOf(m) === i);
  $("movers").innerHTML = chips.map((m) =>
    `<div class="mover"><span class="muted">${escapeHtml(m.symbol)}</span><b class="${signClass(m.sessionGain)}">${formatSigned(m.sessionGain, currency)}</b></div>`).join("");
  const rows = sortByValue(result.rows);
  $("positionsCount").textContent = `${rows.length} positions`;
  $("positions").innerHTML = rows.map((r, i) => {
    const market = marketStatus(calendar, r.venue);
    const age = freshness(r.quotedAt);
    const share = shareOf(r.value, result.total);
    return `<article class="position">
      <div class="pos-top"><div><div class="pos-name">${escapeHtml(r.name)}</div>
      <div class="pos-sub">${escapeHtml(r.symbol)} · ${escapeHtml(r.quantity)} units · ${escapeHtml(r.venue)}</div></div>
      <div class="pos-value">${formatMoney(r.value, currency)}${r.estimated ? " *" : ""}<div class="pos-share">${(share * 100).toFixed(1)}% of total</div></div></div>
      <div class="pos-bar"><span style="width:${share * 100}%;background:${PALETTE[i % PALETTE.length]}"></span></div>
      <div class="pos-meta">
        <span class="chip ${signClass(r.sessionGain)}">Session ${formatSigned(r.sessionGain, currency)}</span>
        <span class="chip ${signClass(r.todayGain)}">Today ${formatSigned(r.todayGain, currency)}</span>
        <span>${r.price != null ? formatMoney(r.price, r.currency) : "no live price"} · ${age.label}${age.stale ? " (stale)" : ""}</span>
        <span class="pill ${market.status}">${market.status}</span>
      </div></article>`;
  }).join("");
  $("missing").textContent = result.missingQuotes.length
    ? `* No live quote for: ${result.missingQuotes.join(", ")} — valued at last known price or cost basis, not invented.`
    : "";
  const slices = allocation(result);
  let acc = 0;
  $("donut").style.background = slices.length ? `conic-gradient(${slices.map((sl,i)=>{const a=acc;acc+=sl.share*100;return `${PALETTE[i%PALETTE.length]} ${a}% ${acc}%`;}).join(",")})` : "var(--line)";
  $("legend").innerHTML = slices.map((sl,i)=>`<li><span><span class="swatch" style="background:${PALETTE[i%PALETTE.length]}"></span>${escapeHtml(sl.label)}</span><strong>${(sl.share*100).toFixed(1)}%</strong></li>`).join("");
  $("markets").innerHTML = marketSummary(rows, (v) => marketStatus(calendar, v)).map((m) =>
    `<div class="market"><b>${escapeHtml(m.venue)}</b> <span class="pill ${m.status}">${m.status}</span><span class="muted">${escapeHtml(m.reason)}</span></div>`).join("");
  mountWidget($("widgetMount"), { portfolio, quotes });
}

function renderChart(result, local = loadHistory()) {
  const currency = portfolio.baseCurrency;
  $("rangeBar").innerHTML = RANGES.map((r) =>
    `<button type="button" data-range="${r.id}" aria-pressed="${r.id === historyRange}">${r.label}</button>`).join("");
  const daily = historyData && !viewingSample ? portfolioSeries(portfolio, historyData) : [];
  const sliced = filterRange(daily, historyRange);
  const values = sliced.length > 1 ? sliced.map((x) => x.total) : local.map((h) => h.total);
  const line = $("chartLine");
  line.setAttribute("points", sparklinePoints(values.length ? values : [result.total, result.total]));
  line.setAttribute("class", trendClass(values));
  const change = seriesChange(sliced);
  $("chartNote").textContent = change
    ? `${historyRange}: ${formatSigned(change.absolute, currency)} (${change.percent?.toFixed(2)}%) · ${change.from} → ${change.to} · daily closes, current cash held constant`
    : "Loading daily history… chart builds from observed totals meanwhile.";
}
async function loadHistoryData() {
  if (historyData) return historyData;
  try {
    const res = await fetch("history.json", { cache: "no-store" });
    if (res.ok) historyData = await res.json();
  } catch {}
  if (historyData && portfolio && lastResult) renderChart(lastResult);
  return historyData;
}
$("rangeBar").addEventListener("click", (e) => {
  const id = e.target.closest("[data-range]")?.dataset.range;
  if (!id) return;
  historyRange = id;
  try { localStorage.setItem("portfolio-tracker-range", id); } catch {}
  if (lastResult) renderChart(lastResult);
});

let newsData = null;
async function renderNews() {
  const list = $("newsList");
  if (!newsData) {
    list.innerHTML = '<p class="muted">Loading news snapshot…</p>';
    newsData = await fetchNews().catch(() => null);
  }
  if (!newsData) { list.innerHTML = '<p class="muted">News snapshot unavailable right now.</p>'; return; }
  const items = newsForPositions(newsData, portfolio.positions);
  list.innerHTML = items.length ? items.map((i) =>
    `<div class="news-item"><a href="${escapeHtml(i.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(i.title)}</a>
     <div class="news-meta">${escapeHtml(i.symbol)} · ${escapeHtml(i.source)} · ${i.publishedAt ? new Date(i.publishedAt).toLocaleDateString() : ""}</div></div>`).join("")
    : '<p class="muted">No headlines for your positions in the latest snapshot.</p>';
  const official = portfolio.positions.map((p) => [p.symbol, officialLink(p)]).filter(([, l]) => l);
  $("officialSources").innerHTML =
    `<p class="muted note">Official sources: ${OFFICIAL_SOURCES.map((o) =>
      `<a href="${o.url}" target="_blank" rel="noopener noreferrer">${escapeHtml(o.name)}</a>`).join(" · ")}</p>` +
    (official.length ? `<p class="muted note">Filings: ${official.map(([sym, l]) =>
      `<a href="${l.url}" target="_blank" rel="noopener noreferrer">${escapeHtml(sym)} (${escapeHtml(l.name)})</a>`).join(" · ")}</p>` : "");
}
$("newsToggle").checked = localStorage.getItem("portfolio-tracker-news") === "1";
$("newsToggle").addEventListener("change", () => {
  try { localStorage.setItem("portfolio-tracker-news", $("newsToggle").checked ? "1" : "0"); } catch {}
  if ($("newsToggle").checked) { $("newsCard").open = true; renderNews(); }
  else $("newsList").innerHTML = "";
});

function renderCompare() {
  const card = $("compareCard");
  if (!sharedPortfolio || !lastResult) { card.hidden = true; return; }
  const mine = anonymizedShare(lastResult, portfolio.baseCurrency);
  const cmp = compareShares(mine, sharedPortfolio);
  card.hidden = false;
  $("compareNote").textContent =
    `Weights only, compared locally — nothing uploaded. Overlap ${(cmp.overlap * 100).toFixed(1)}% · cash mine ${(cmp.myCash * 100).toFixed(1)}% vs shared ${(cmp.theirCash * 100).toFixed(1)}%.`;
  $("compareTable").innerHTML = `<table class="compare-table"><thead><tr><th>Symbol</th><th>Mine</th><th>Shared</th><th>Diff</th></tr></thead><tbody>${
    cmp.rows.map((r) => `<tr><td>${escapeHtml(r.symbol)}</td><td>${(r.mine * 100).toFixed(1)}%</td><td>${(r.theirs * 100).toFixed(1)}%</td><td class="${signClass(r.diff)}">${r.diff >= 0 ? "+" : "−"}${Math.abs(r.diff * 100).toFixed(1)}%</td></tr>`).join("")
  }</tbody></table>`;
}
$("compareClear").addEventListener("click", () => {
  sharedPortfolio = null; history.replaceState(null, "", location.pathname + location.search); renderCompare();
});
$("compareForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const parsed = parseShareHash(new URL($("compareInput").value.trim(), location.href).hash);
  if (!parsed) { setStatus("That link has no anonymized portfolio in it."); return; }
  sharedPortfolio = parsed; renderCompare();
  setStatus("Shared portfolio loaded for local comparison only.");
});
$("shareButton").addEventListener("click", async () => {
  if (!lastResult) { setStatus("Load a portfolio first."); return; }
  const link = shareLink(anonymizedShare(lastResult, portfolio.baseCurrency), location.href);
  try { await navigator.clipboard.writeText(link); setStatus("Anonymized link copied — weights only, no amounts."); }
  catch { prompt("Copy your anonymized share link:", link); }
});
$("shareExportButton").addEventListener("click", () => {
  if (!lastResult) { setStatus("Load a portfolio first."); return; }
  const blob = new Blob([JSON.stringify(anonymizedShare(lastResult, portfolio.baseCurrency), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "portfolio-anonymized.json"; a.click();
  URL.revokeObjectURL(a.href);
});

function setOnlineUI() {
  const online = navigator.onLine;
  $("netDot").className = `dot${online ? "" : " off"}`;
  $("netLabel").textContent = online ? "Online" : "Offline";
  $("status").classList.toggle("offline", !online);
}
async function refresh() {
  if (!portfolio) return;
  if (viewingSample && sampleQuotes) { await render(sampleQuotes); return; }
  setOnlineUI();
  if (!navigator.onLine) {
    const snap = loadSnapshot();
    if (snap) { await render(snap.quotes); setStatus(`Offline — showing last prices from ${new Date(snap.savedAt).toLocaleString()}.`); }
    else setStatus("Offline and no cached prices yet. Connect once to load quotes.");
    return;
  }
  setStatus("Refreshing quotes…");
  const { quotes, failures } = await fetchQuotes(portfolio);
  // Positions whose provider failed keep their last snapshot quote (stale,
  // timestamped) instead of blanking the total.
  const snap = loadSnapshot();
  const merged = { ...(snap?.quotes || {}), ...quotes };
  const usable = Object.fromEntries(Object.entries(merged)
    .filter(([symbol]) => portfolio.positions.some((p) => p.symbol === symbol)));
  if (Object.keys(quotes).length) saveSnapshot(usable);
  await render(usable);
  setStatus(failures.length
    ? `Updated ${new Date().toLocaleTimeString()}. No quote for ${failures.length} position(s).`
    : `Updated ${new Date().toLocaleTimeString()}.`);
}
window.addEventListener("online", refresh);
window.addEventListener("offline", refresh);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

function adoptPortfolio(rawData, sourceLabel) {
  const data = normalizePortfolio(rawData);
  const errors = validatePortfolio(data);
  if (errors.length) {
    setStatus(`Could not load ${sourceLabel}: ${errors.join(" ")}`);
    return;
  }
  portfolio = data; savedPortfolio = data; viewingSample = false; sampleQuotes = null;
  savePortfolio(portfolio); syncSavedUI();
  setStatus(`Loaded ${sourceLabel}. Saved locally in this browser only.`);
  refresh();
}

$("fileInput").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    adoptPortfolio(parsePortfolioText(await file.text()), file.name);
  } catch {
    setStatus(`${file.name} is not valid JSON.`);
  }
});

$("urlForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const url = $("urlInput").value.trim();
  if (!url) return;
  try {
    await loadFromUrl(url);
  } catch {
    setStatus("Could not fetch that URL. If it is a Google Drive link, use the direct-download form and check sharing/CORS — see docs/data-format.md.");
  }
});

async function loadFromUrl(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(String(response.status));
  adoptPortfolio(parsePortfolioText(await response.text()), "URL");
}
$("pasteButton").addEventListener("click", () => {
  const text = $("pasteInput").value.trim();
  if (!text) { setStatus("Paste your portfolio JSON first."); return; }
  try { adoptPortfolio(parsePortfolioText(text), "pasted JSON"); }
  catch { setStatus("Pasted text is not valid JSON."); }
});
for (const type of ["dragenter", "dragover"]) {
  window.addEventListener(type, (e) => { e.preventDefault(); document.body.classList.add("dragging"); });
}
for (const type of ["dragleave", "drop"]) {
  window.addEventListener(type, (e) => { e.preventDefault(); document.body.classList.remove("dragging"); });
}
window.addEventListener("drop", async (e) => {
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  try { adoptPortfolio(parsePortfolioText(await file.text()), file.name); }
  catch { setStatus(`${file.name} is not valid JSON.`); }
});
const deepLink = portfolioUrlFromSearch(location.search);
if (deepLink) {
  $("urlInput").value = deepLink;
  loadFromUrl(deepLink).catch(() =>
    setStatus("Could not fetch the ?portfolio= URL. Check sharing/CORS — see docs/data-format.md."));
}
$("sampleButton").addEventListener("click", async () => {
  const [sample, quotes] = await Promise.all([
    (await fetch("data/sample-portfolio.json")).json(),
    (await fetch("data/sample-quotes.json")).json(),
  ]);
  // Transient only: NEVER save the sample over the user's portfolio.
  portfolio = normalizePortfolio(sample);
  sampleQuotes = quotes; viewingSample = true; syncSavedUI();
  await render(sampleQuotes);
  setStatus(savedPortfolio
    ? "Fictional sample (not saved). Reload to return to your saved portfolio."
    : "Fictional sample loaded. Every symbol and amount is invented.");
});

$("exportButton").addEventListener("click", () => {
  if (!portfolio) { setStatus("Nothing to export yet."); return; }
  const blob = new Blob([JSON.stringify(portfolio, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "portfolio.json";
  link.click();
  URL.revokeObjectURL(link.href);
});

$("refreshButton").addEventListener("click", refresh);
$("clearButton").addEventListener("click", () => {
  clearPortfolio(); portfolio = null; savedPortfolio = null; viewingSample = false; syncSavedUI();
  $("app").hidden = true;
  setStatus("Saved portfolio cleared from this browser. Import JSON to load it again.");
});

function restartAutoRefresh() {
  clearInterval(timer);
  if ($("autoToggle").checked) {
    timer = setInterval(refresh, Number($("intervalSelect").value) * 1000);
  }
}
$("autoToggle").addEventListener("change", restartAutoRefresh);
$("intervalSelect").addEventListener("change", restartAutoRefresh);

setOnlineUI(); syncSavedUI();
loadHistoryData();
if (portfolio) {
  const snap = loadSnapshot();
  if (snap) render(snap.quotes).then(() => setStatus(`Cached prices from ${new Date(snap.savedAt).toLocaleString()} — refreshing…`));
  refresh();
}
else setStatus("Import your portfolio JSON, load it from a URL, or try the fictional sample.");

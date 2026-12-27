import {
  computePortfolio, validatePortfolio, marketStatus, freshness,
  formatMoney, formatSigned, escapeHtml, allocation,
} from "./core.js";
import { fetchQuotes } from "./quotes.js";
import { savePortfolio, loadPortfolio, clearPortfolio, saveSnapshot, loadSnapshot } from "./storage.js";
import { mountWidget } from "./widget.js";
import { parsePortfolioText, normalizePortfolio, portfolioUrlFromSearch } from "./import.js";

const $ = (id) => document.getElementById(id);
const signClass = (n) => (n > 0 ? "positive" : n < 0 ? "negative" : "");

let savedPortfolio = loadPortfolio(); // auto-loads before anything else
let portfolio = savedPortfolio;
let viewingSample = false;
let sampleQuotes = null;
let calendars = null;
let timer = null;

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
}

async function render(quotes) {
  const calendar = await loadCalendars();
  const result = computePortfolio(portfolio, quotes);
  const currency = portfolio.baseCurrency;
  $("app").hidden = false;
  $("total").textContent = formatMoney(result.total, currency) + (result.estimated ? " *" : "");
  $("split").textContent =
    `Invested ${formatMoney(result.invested, currency)} · Cash ${formatMoney(result.cash, currency)}`;
  const session = $("sessionGain");
  session.textContent = formatSigned(result.sessionGain, currency);
  session.className = `big-gain ${signClass(result.sessionGain)}`;
  const today = $("todayGain");
  today.textContent = formatSigned(result.todayGain, currency);
  today.className = `today-gain ${signClass(result.todayGain)}`;

  $("positions").innerHTML = result.rows.map((r) => {
    const market = marketStatus(calendar, r.venue);
    const age = freshness(r.quotedAt);
    return `<tr>
      <td><strong>${escapeHtml(r.name)}</strong><br><span class="muted">${escapeHtml(r.symbol)} · ${escapeHtml(r.quantity)} units</span></td>
      <td class="hide-sm">${escapeHtml(r.venue)}</td>
      <td><span class="pill ${market.status}">${market.status}</span><br><span class="muted">${escapeHtml(market.reason)}</span></td>
      <td class="num">${r.price != null ? formatMoney(r.price, r.currency) : "—"}</td>
      <td>${age.label}${age.stale ? " (stale)" : ""}</td>
      <td class="num">${formatMoney(r.value, currency)}</td>
      <td class="num ${signClass(r.sessionGain)}">${formatSigned(r.sessionGain, currency)}</td>
      <td class="num ${signClass(r.todayGain)}">${formatSigned(r.todayGain, currency)}</td>
    </tr>`;
  }).join("");
  $("missing").textContent = result.missingQuotes.length
    ? `* No live quote for: ${result.missingQuotes.join(", ")} — valued at last known price or cost basis, not invented.`
    : "";
  const colors = ["#4f46e5","#06b6d4","#f59e0b","#10b981","#ec4899","#8b5cf6","#64748b","#f97316"];
  const slices = allocation(result);
  let acc = 0;
  $("donut").style.background = slices.length ? `conic-gradient(${slices.map((sl,i)=>{const a=acc;acc+=sl.share*100;return `${colors[i%colors.length]} ${a}% ${acc}%`;}).join(",")})` : "var(--line)";
  $("legend").innerHTML = slices.map((sl,i)=>`<li><span><span class="swatch" style="background:${colors[i%colors.length]}"></span>${escapeHtml(sl.label)}</span><strong>${(sl.share*100).toFixed(1)}%</strong></li>`).join("");
  mountWidget($("widgetMount"), { portfolio, quotes });
}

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
if (portfolio) {
  const snap = loadSnapshot();
  if (snap) render(snap.quotes).then(() => setStatus(`Cached prices from ${new Date(snap.savedAt).toLocaleString()} — refreshing…`));
  refresh();
}
else setStatus("Import your portfolio JSON, load it from a URL, or try the fictional sample.");

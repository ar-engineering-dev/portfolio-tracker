// Reusable at-a-glance widget: total, last-session gain, today gain and
// best/worst movers, with a manual refresh button and optional auto-refresh.
// Used by index.html and standalone by widget.html.
import { computePortfolio, formatMoney, formatSigned, escapeHtml } from "./core.js";
import { fetchQuotes } from "./quotes.js";
import { loadPortfolio, loadSnapshot, saveSnapshot } from "./storage.js";
import { normalizePortfolio } from "./import.js";

const signClass = (n) => (n > 0 ? "positive" : n < 0 ? "negative" : "");

export function renderWidget(el, portfolio, quotes) {
  const result = computePortfolio(portfolio, quotes);
  const currency = portfolio.baseCurrency;
  const movers = result.movers;
  const top = movers.slice(0, 3);
  const bottom = movers.slice(-3).reverse().filter((m) => !top.includes(m));
  const row = (r) =>
    `<li><span>${escapeHtml(r.symbol)}</span><span class="${signClass(r.sessionGain)}">${formatSigned(r.sessionGain, currency)}</span></li>`;
  el.innerHTML = `
    <div class="widget card">
      <div class="label">Total</div>
      <div class="total">${formatMoney(result.total, currency)}</div>
      <div>Last session <strong class="${signClass(result.sessionGain)}">${formatSigned(result.sessionGain, currency)}</strong></div>
      <div>Today <span class="${signClass(result.todayGain)}">${formatSigned(result.todayGain, currency)}</span></div>
      <ul>${top.map(row).join("")}${bottom.map(row).join("")}</ul>
      <button type="button" data-refresh>⟳ Refresh</button>
      <label><input type="checkbox" data-auto> Auto</label>
      <span class="muted" data-updated></span>
    </div>`;
  return result;
}

export function mountWidget(el, { portfolio: rawPortfolio = loadPortfolio(), quotes = null } = {}) {
  const portfolio = rawPortfolio ? normalizePortfolio(rawPortfolio) : null;
  if (!portfolio) {
    el.innerHTML = `<div class="widget card"><p>No portfolio loaded yet. Open the main page and import your JSON first.</p></div>`;
    return;
  }
  let timer = null;
  const refresh = async () => {
    let fresh = quotes;
    if (!fresh && navigator.onLine) { fresh = (await fetchQuotes(portfolio)).quotes; if (Object.keys(fresh).length) saveSnapshot(fresh); }
    if (!fresh) fresh = loadSnapshot()?.quotes ?? {};
    renderWidget(el, portfolio, fresh);
    wire();
    const stamp = el.querySelector("[data-updated]");
    if (stamp) stamp.textContent = `Updated ${new Date().toLocaleTimeString()}`;
    el.querySelector(".widget")?.classList.add("flash");
  };
  const wire = () => {
    el.querySelector("[data-refresh]")?.addEventListener("click", refresh);
    el.querySelector("[data-auto]")?.addEventListener("change", (event) => {
      clearInterval(timer);
      if (event.target.checked) timer = setInterval(refresh, 15_000);
    });
  };
  renderWidget(el, portfolio, quotes ?? loadSnapshot()?.quotes ?? {});
  wire();
  refresh();
}

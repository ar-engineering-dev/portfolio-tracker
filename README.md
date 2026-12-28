# Portfolio Tracker v2

## At a glance

| | |
|---|---|
| **Problem** | Broker apps reset “today” at midnight while half your markets (Xetra, Nasdaq, TSE) are shut; stale prices look live and the last real session gain disappears. |
| **Solution** | Person-agnostic, offline-first dashboard: last full session gain per venue (big, coloured), broker-style today, quote age/staleness, rule-based exchange calendars for any year, history, XIRR/TTWROR — your JSON stays in your browser. |
| **Stack** | Vanilla JS modules, no build step, no dependencies, PWA/service worker, GitHub Actions quote/history snapshots |
| **Tests** | `node --test` — 54 tests: calendars beyond 2027, session vs today, FX/totals, import normalization, offline snapshot, HTML escaping |
| **Try it** | Live demo below, or `python3 -m http.server 8000` and load the fictional sample |


A small, person-agnostic portfolio dashboard that runs entirely in your
browser. It shows your total value, the gain over each venue's **last full
trading session** (big and in colour, because that is the number that still
means something after midnight), the broker-style **today** gain (change
since local midnight), and every position with its venue, market status,
price and quote age.

**Your data is not in this repository and never leaves your device.** The
app loads a portfolio JSON that you import from a file or a URL — for
example a file you keep in your own Google Drive — and stores it only in
your browser's local storage. The repository ships with clearly fictional
sample data so anyone can try it safely.

## Real-world use case

You hold a few ETFs on Xetra/Tradegate, a US stock on Nasdaq and a Japanese
stock on the TSE, and your broker's app resets “today” at midnight while
half your markets are shut for a holiday. At 08:00 you want one glance:
what is the total, what did the last completed session actually make, what
is moving, and which prices are stale because their market is closed.
Portfolio Tracker answers that, and its standalone `widget.html` gives you
the same summary as a compact card you can pin or embed, with its own
refresh button.

## Live demo

**Live demo: https://ar-engineering-dev.github.io/portfolio-tracker/** — load the fictional sample, or import your own JSON (it never leaves your browser).
All paths are relative, so project subpaths work.

## Quick start

No build step, no dependencies, no API keys.

```bash
git clone https://github.com/ar-engineering-dev/portfolio-tracker.git
cd portfolio-tracker
python3 -m http.server 8000
# open http://localhost:8000 and click "Load fictional sample"
```

Then import your own JSON (format: [docs/data-format.md](docs/data-format.md)).

## Features

- Total value with invested/cash split.
- **Last full session** gain, large and coloured, computed per venue from
  the previous close — plus **today since midnight**, explained in the UI,
  because brokers that reset at 00:00 hide yesterday's session.
- Positions table: venue, live market status (open / extended / closed and
  why), price, quote age with staleness flag, value, session and today gain.
- Manual refresh button, plus optional auto-refresh toggle (5s/10s/30s/60s;
  pick an interval your quote provider allows).
- At-a-glance widget (`widget.html`): total, session gain, today gain,
  best/worst movers, manual refresh and optional auto-refresh. Reusable via
  iframe or “Add to Home screen” on a phone.
- Exchange calendars are **rules, not yearly data**: holidays and early
  closes for Xetra, Tradegate, LS Exchange, NYSE, Nasdaq and TSE are
  generated for any year in `src/calendars.js` (Easter, nth-weekday,
  observed/substitute/citizen holidays, equinoxes) — offline, no annual
  edit. Venue hours and extraordinary closures stay in
  `data/exchange-calendars.json` — see
  [docs/exchange-calendars.md](docs/exchange-calendars.md).
- **Offline-first PWA:** service worker caches the app shell, calendars and
  sample; your portfolio and last quote snapshot persist in localStorage,
  so reopening without network paints instantly with timestamped last
  prices. Fresh prices are the only thing that needs the network.
- Modern responsive UI: hero total, last-session gain big and coloured,
  allocation donut, market-status pills, light/dark, installable.
- Import by file picker, drag & drop, paste, URL or ?portfolio= deep link; hand-maintained cashEur/shares/avgCost exports auto-normalized, export back to JSON, local-only persistence.

## Screenshots

![Screenshot placeholder](docs/screenshots/placeholder.svg)

No real screenshots are included yet, because the only data this repository may
show is the fictional sample. To capture your own: serve the folder, load
the fictional sample, and screenshot the headline cards (total, last
session, today) and `widget.html`. Contributions of sample-data screenshots
are welcome; never attach screenshots of a real portfolio.

## Data format

See [docs/data-format.md](docs/data-format.md). In short: `baseCurrency`,
`cash`, and `positions[]` with `symbol`, `name`, `venue`, `currency`,
`quantity`, `costBasis`, plus optional `quoteSymbol`, `fxToBase` and
`previousClose`. Keeping that file in your own Google Drive and importing
it (file picker, or a direct-download URL) is documented there. No
credentials are stored in this code, ever.

## Price sources

The default provider is Stooq's free CSV endpoint (no key). Its limits,
symbol mapping and alternatives are documented in
[docs/price-sources.md](docs/price-sources.md). Positions without a usable
quote are reported as missing — the app never invents a price.

## Privacy

- No accounts, no analytics, no tracking, no server.
- Your imported portfolio is stored only in your browser's local storage.
- Quote requests go from your browser to the provider you configure and
  contain only the symbols you ask about.
- Never commit your real portfolio JSON to a public fork. `.gitignore`
  already excludes `portfolio.json` and `*.local.json`; keep it that way.
- This project is not financial advice.

## Tests

```bash
node --test
```

The suite (54 tests) covers rule calendars beyond 2027, offline snapshot, HTML escaping, allocation, totals/FX, session vs today gain, missing quotes, movers,
holiday/weekend/extended-hours/early-close market status (including
Christmas Day: Xetra and NYSE shut, TSE open) and quote freshness.

## Licence

MIT — see [LICENSE](LICENSE).

## Quote snapshot

Browser CORS proxies are unreliable, so `.github/workflows/quotes.yml`
refreshes `quotes.json` server-side every 15 minutes on weekdays
(Yahoo, symbols in `data/quote-symbols.json`, plus FX pairs) and commits
it only when prices change; that push redeploys Pages. The app prefers
this same-origin snapshot, falls back to live proxies for symbols not in
it, and flags cost-basis estimates with `*` when no quote exists.

## History, news and sharing

- **History chart** with 1D / 1W / 1M / 3M / 1Y / Max filters, from daily
  closes in `history.json`, refreshed server-side once per weekday by the
  scheduled workflow (low consumption; ranges filter locally). Current
  cash is held constant — deposits/withdrawals are not modelled.
- **Optional news** (off by default): one same-origin `news.json`
  snapshot (Yahoo Finance RSS per symbol, daily) plus official sources
  (ECB, Federal Reserve, Bank of Japan, SEC EDGAR, ESMA, TDnet,
  Börse Frankfurt). Nothing loads until you turn it on.
- **Anonymous sharing**: copy a link or export JSON with allocation
  weights only — no amounts, quantities or cost basis. Opening a shared
  link compares it against your portfolio locally; nothing is uploaded
  and your saved portfolio is never overwritten.

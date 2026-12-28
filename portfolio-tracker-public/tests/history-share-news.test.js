import test from "node:test";
import assert from "node:assert/strict";
import { portfolioSeries, filterRange, seriesChange, RANGES } from "../src/history.js";
import { anonymizedShare, shareLink, parseShareHash, compareShares } from "../src/share.js";
import { newsForPositions, officialLink } from "../src/news.js";

const history = { series: {
  "AAA.DE": [["2026-01-01", 100], ["2026-01-08", 110], ["2026-02-01", 120]],
  NVDA: [["2026-01-01", 50], ["2026-01-08", 60], ["2026-02-01", 55]],
  "EURUSD=X": [["2026-01-01", 1.0], ["2026-02-01", 1.25]],
}};
const portfolio = { baseCurrency: "EUR", cash: 100, positions: [
  { symbol: "AAA.DE", quantity: 2, currency: "EUR" },
  { symbol: "NVDA", quantity: 10, currency: "USD" },
]};

test("daily series values positions with dated FX and forward fill", () => {
  const s = portfolioSeries(portfolio, history);
  assert.equal(s.length, 3);
  assert.equal(s[0].total, 100 + 200 + 500); // FX 1.0
  assert.equal(s[2].total, 100 + 240 + 55 * 10 / 1.25);
});

test("ranges filter 1D..Max and change is honest", () => {
  const s = portfolioSeries(portfolio, history);
  assert.deepEqual(RANGES.map((r) => r.id), ["1D", "1W", "1M", "3M", "1Y", "MAX"]);
  assert.equal(filterRange(s, "1D").length, 2);
  assert.equal(filterRange(s, "MAX").length, 3);
  const change = seriesChange(filterRange(s, "MAX"));
  assert.equal(change.from, "2026-01-01");
  assert.ok(Math.abs(change.absolute - (s[2].total - s[0].total)) < 1e-9);
});

test("anonymized share carries weights only and round-trips via link", () => {
  const result = { total: 1000, cash: 200, rows: [
    { symbol: "AAA.DE", venue: "Xetra", currency: "EUR", value: 500, quantity: 99, cost: 1 },
    { symbol: "NVDA", venue: "NASDAQ", currency: "USD", value: 300, quantity: 7, cost: 2 },
  ]};
  const share = anonymizedShare(result, "EUR");
  assert.equal(share.cashWeight, 0.2);
  assert.ok(!JSON.stringify(share).includes("quantity"));
  assert.ok(!JSON.stringify(share).includes("99"));
  const link = shareLink(share, "https://example.github.io/app/#old");
  assert.deepEqual(parseShareHash(new URL(link).hash), share);
  assert.equal(parseShareHash("#share=not-valid!!"), null);
});

test("comparison overlap and diffs", () => {
  const mine = { cashWeight: 0.2, positions: [{ symbol: "AAA.DE", weight: 0.5 }, { symbol: "NVDA", weight: 0.3 }] };
  const theirs = { cashWeight: 0.1, positions: [{ symbol: "AAA.DE", weight: 0.4 }, { symbol: "SPY", weight: 0.5 }] };
  const cmp = compareShares(mine, theirs);
  assert.ok(Math.abs(cmp.overlap - 0.4) < 1e-9);
  assert.equal(cmp.rows.find((r) => r.symbol === "SPY").mine, 0);
});

test("news only for held symbols, https only, newest first", () => {
  const snap = { items: {
    NVDA: [{ title: "New", link: "https://example.com/a", publishedAt: "2026-01-02", source: "Yahoo Finance" },
           { title: "Bad", link: "javascript:alert(1)", publishedAt: "2026-01-03" }],
    SPY: [{ title: "Not held", link: "https://example.com/b", publishedAt: "2026-01-04" }],
  }};
  const items = newsForPositions(snap, [{ symbol: "NVDA" }]);
  assert.deepEqual(items.map((i) => i.title), ["New"]);
  assert.match(officialLink({ symbol: "6701.T" }).name, /TDnet/);
  assert.match(officialLink({ symbol: "NVDA" }).url, /sec\.gov/);
});

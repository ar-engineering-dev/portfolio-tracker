import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizePortfolio, parsePortfolioText, portfolioUrlFromSearch } from "../src/import.js";
import { validatePortfolio } from "../src/core.js";
import { fetchFxToBase } from "../src/quotes.js";

// Fictional data only — shape mirrors common hand-maintained exports.
test("datos-style JSON (cashEur/shares/avgCost/purchases) normalizes", () => {
  const out = normalizePortfolio({
    cashEur: 1000, version: 3, revision: 7,
    positions: [
      { symbol: "EXAMPLE.DE", name: "Example DE", shares: 10, avgCost: 50, costCurrency: "EUR", isin: "XX0000000000" },
      { symbol: "EXAMPLE", name: "Example US", shares: 2, costCurrency: "EUR",
        purchases: [{ shares: 2, price: 100, fees: 1, currency: "EUR" }] },
      { symbol: "9999.T", name: "Example JP", shares: 100, avgCost: 10, costCurrency: "EUR" },
    ],
  });
  assert.equal(out.baseCurrency, "EUR");
  assert.equal(out.cash, 1000);
  assert.deepEqual(out.positions.map((p) => [p.venue, p.currency, p.quoteSymbol]), [
    ["XETRA", "EUR", "example.de"],
    ["NASDAQ", "USD", "example.us"],
    ["TSE", "JPY", "9999.jp"],
  ]);
  assert.equal(out.positions[0].costBasis, 500);
  assert.equal(out.positions[1].costBasis, 201);
  assert.deepEqual(validatePortfolio(out), []);
});

test("native format passes through; paste text parses with BOM", () => {
  const native = { baseCurrency: "EUR", cash: 5, positions: [
    { symbol: "EXAMPLE-WORLD-ETF", name: "Example", venue: "XETRA", currency: "EUR", quantity: 1, costBasis: 10 }] };
  assert.equal(normalizePortfolio(native).positions[0].quoteSymbol, undefined);
  assert.equal(parsePortfolioText("\uFEFF " + JSON.stringify(native)).cash, 5);
});

test("?portfolio= deep link accepts http(s) only", () => {
  assert.equal(portfolioUrlFromSearch("?portfolio=https%3A%2F%2Fexample.com%2Fp.json"),
    "https://example.com/p.json");
  assert.equal(portfolioUrlFromSearch("?url=javascript:alert(1)"), null);
  assert.equal(portfolioUrlFromSearch(""), null);
});

test("FX multiplier inverts Stooq pair quote", async () => {
  const csv = "Symbol,Date,Time,Open,High,Low,Close,Volume\nEURUSD,2026-12-27,00:00:00,1.25,1.25,1.25,1.25,0";
  const fx = await fetchFxToBase("USD", "EUR", async () => ({ ok: true, text: async () => csv }));
  assert.equal(fx, 0.8);
  assert.equal(await fetchFxToBase("EUR", "EUR"), 1);
});

test("regression: file-picker shape validates after normalize on every path", async () => {
  // Exact owner-reported failure: raw shape hit validatePortfolio and every
  // position complained venue/currency/quantity/costBasis required.
  const raw = { cashEur: 10, positions: [
    { symbol: "EXAMPLE.DE", shares: 3, avgCost: 20, costCurrency: "EUR" },
    { symbol: "9999.T", shares: 100, avgCost: 10, costCurrency: "EUR" }] };
  for (const out of [parsePortfolioText(JSON.stringify(raw)), normalizePortfolio(raw)]) {
    assert.deepEqual(validatePortfolio(out), []);
    assert.ok(out.positions.every((p) => p.venue && p.currency && p.quantity > 0 && p.costBasis >= 0));
  }
  const fs = await import("node:fs");
  const sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(sw, /portfolio-tracker-v16/);
  assert.match(sw, /src\/import\.js/);
  assert.match(sw, /network-first/);
});

test("EUR cost for JPY/USD listings is not FX-converted in fallback", async () => {
  const { normalizePortfolio } = await import("../src/import.js");
  const { computePortfolio, allocation } = await import("../src/core.js");
  const pf = normalizePortfolio({cashEur:100,positions:[
    {symbol:"6701.T",shares:23,avgCost:21.8,costCurrency:"EUR"},
    {symbol:"SPCX",shares:4,avgCost:126.85,costCurrency:"EUR"}]});
  const r = computePortfolio(pf, {}); // no quotes at all
  assert.equal(Math.round(r.total), Math.round(100+23*21.8+4*126.85));
  assert.deepEqual(r.missingQuotes.sort(), ["6701.T","SPCX"]);
  assert.equal(allocation(r).length, 3); // both positions + cash
});

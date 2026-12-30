import test from "node:test";
import assert from "node:assert/strict";
import { fetchQuotes, fetchYahooQuote } from "../src/quotes.js";
import { computePortfolio } from "../src/core.js";

const yahoo = (price, prev) => JSON.stringify({ chart: { result: [{
  meta: { regularMarketPrice: price, chartPreviousClose: prev, regularMarketTime: 1798135200 },
  indicators: { quote: [{ close: [prev, price] }] } }] } });

test("yahoo quote parses price and previous close", async () => {
  const q = await fetchYahooQuote("NVDA", async () => new Response(yahoo(141.83, 140.81)));
  assert.equal(q.price, 141.83); assert.equal(q.previousClose, 140.81);
});

test("direct CORS failure falls back to proxy, FX applied", async () => {
  const fetchImpl = async (url) => {
    if (!url.includes("allorigins")) throw new TypeError("CORS");
    const target = decodeURIComponent(url.split("url=")[1]);
    return new Response(yahoo(target.includes("EURUSD") ? 1.1 : 100, 99));
  };
  const { quotes, failures } = await fetchQuotes(
    { baseCurrency: "EUR", positions: [{ symbol: "NVDA", currency: "USD", venue: "NASDAQ", quoteSymbol: "nvda.us" }] },
    fetchImpl);
  assert.deepEqual(failures, []);
  assert.ok(Math.abs(quotes.NVDA.fxToBase - 1 / 1.1) < 1e-9);
});

test("missing quote: total falls back to cost, flagged estimated, never blank", () => {
  const r = computePortfolio(
    { baseCurrency: "EUR", cash: 2500, positions: [
      { symbol: "EXAMPLE-WORLD-ETF", currency: "EUR", quantity: 40, costBasis: 3600 },
      { symbol: "EXAMPLE-JP", currency: "JPY", quantity: 100, costBasis: 180000, fxToBase: 0.0061 }] },
    {});
  assert.equal(r.total, 2500 + 3600 + 180000 * 0.0061);
  assert.equal(r.estimated, true);
  assert.equal(r.missingQuotes.length, 2);
});

test("snapshot preferred over live proxies, FX from snapshot", async () => {
  const snapshot = { generatedAt: "2026-12-27T00:00:00Z", quotes: {
    "6701.T": { price: 5951, previousClose: 5900, quotedAt: "2026-12-25T06:30:00Z", currency: "JPY", source: "yahoo-snapshot" },
    "SPCX": { price: 155.15, previousClose: 154, quotedAt: "2026-12-24T21:00:00Z", currency: "USD", source: "yahoo-snapshot" },
    "EURJPY=X": { price: 180 }, "EURUSD=X": { price: 1.1 } } };
  const fetchImpl = async (url) => {
    if (String(url).includes("quotes.json")) return new Response(JSON.stringify(snapshot));
    throw new TypeError("CORS proxy down");
  };
  const { quotes, failures } = await fetchQuotes({ baseCurrency: "EUR", positions: [
    { symbol: "6701.T", currency: "JPY", venue: "TSE" },
    { symbol: "SPCX", currency: "USD", venue: "NASDAQ" }] }, fetchImpl);
  assert.deepEqual(failures, []);
  assert.equal(quotes["6701.T"].price, 5951);
  assert.ok(Math.abs(quotes["6701.T"].fxToBase - 1 / 180) < 1e-12);
  assert.ok(Math.abs(quotes.SPCX.fxToBase - 1 / 1.1) < 1e-12);
});

test("symbol missing from snapshot falls back to live proxy", async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes("quotes.json"))
      return new Response(JSON.stringify({ quotes: { "EURUSD=X": { price: 1.1 } } }));
    if (!url.includes("allorigins")) throw new TypeError("CORS");
    return new Response(yahoo(100, 99));
  };
  const { quotes, failures } = await fetchQuotes(
    { baseCurrency: "EUR", positions: [{ symbol: "NVDA", currency: "USD", venue: "NASDAQ" }] }, fetchImpl);
  assert.deepEqual(failures, []); assert.equal(quotes.NVDA.price, 100);
});

import { snapshotStaleness } from "../src/quotes.js";
import { readFileSync } from "node:fs";

test("snapshot staleness: weekday old = stale, weekend/fresh = not", () => {
  const tue = new Date("2026-12-29T16:00:00Z");
  assert.equal(snapshotStaleness("2026-12-27T00:00:00Z", tue).stale, true);
  assert.equal(snapshotStaleness("2026-12-29T15:50:00Z", tue).stale, false);
  assert.equal(snapshotStaleness("2026-12-25T00:00:00Z", new Date("2026-12-27T12:00:00Z")).stale, false); // Sunday
  assert.equal(snapshotStaleness(null, tue).stale, true);
});

test("stale snapshot bypassed for all positions, live price wins", async () => {
  const snap = { generatedAt: "2026-12-27T00:00:00Z", quotes: {
    NVDA: { price: 1, previousClose: 1 }, "EURUSD=X": { price: 1.1 } } };
  const f = async (u) => new Response(String(u).includes("quotes.json") ? JSON.stringify(snap) : yahoo(150, 149));
  const r = await fetchQuotes(
    { baseCurrency: "EUR", positions: [{ symbol: "NVDA", currency: "USD", venue: "NASDAQ" }] },
    f, { now: new Date("2026-12-29T16:00:00Z") }); // no liveSymbols: staleness alone triggers
  assert.equal(r.snapshotStale, true);
  assert.equal(r.quotes.NVDA.price, 150);
});

test("stale banner in HTML and snapshot workflows dispatch Pages", () => {
  const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
  assert.match(read("index.html"), /<details id="staleBanner"[^>]*hidden>/);
  assert.match(read("index.html"), /<summary id="staleSummary"><\/summary>/);
  assert.match(read("src/app.js"), /staleSummary/);
  assert.match(read("src/app.js"), /staleBanner/);
  for (const wf of [".github/workflows/quotes.yml", ".github/workflows/history-news.yml"]) {
    assert.match(read(wf), /actions: write/, wf);
    assert.match(read(wf), /gh workflow run pages\.yml --ref main/, wf);
  }
});

test("stale snapshot paints first and hanging live provider falls back", async () => {
  const portfolio = { baseCurrency: "EUR", positions: [{ symbol: "VWCE.DE", currency: "EUR", venue: "XETRA" }] };
  const fetchImpl = async (url) => {
    if (String(url).startsWith("quotes.json")) return { ok: true, json: async () => ({
      generatedAt: "2026-12-29T08:25:00Z",
      quotes: { "VWCE.DE": { price: 172.34, previousClose: 170.36 } } }) };
    return new Promise(() => {}); // live provider hangs (CORS/proxy)
  };
  let painted = null;
  const out = await fetchQuotes(portfolio, fetchImpl, {
    now: new Date("2026-12-29T14:05:00Z"), liveTimeoutMs: 20,
    onSnapshot: async (q) => { painted = q; } });
  assert.equal(painted["VWCE.DE"].price, 172.34);
  assert.equal(out.quotes["VWCE.DE"].price, 172.34);
  assert.equal(out.snapshotStale, true);
});

import { mergeQuotesNewest } from "../src/quotes.js";
test("monotonic merge: older quote never replaces newer (no flicker)", () => {
  const prev = { A: { price: 10, quotedAt: "2026-12-29T15:00:00Z" } };
  assert.equal(mergeQuotesNewest(prev, { A: { price: 9, quotedAt: "2026-12-29T14:00:00Z" } }).A.price, 10);
  assert.equal(mergeQuotesNewest(prev, { A: { price: 11, quotedAt: "2026-12-29T16:00:00Z" } }).A.price, 11);
  assert.equal(mergeQuotesNewest(prev, { A: { price: 9 } }).A.price, 10);
});
test("quote workflow has offset retry cron and never cancels mid-commit", () => {
  const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
  assert.match(read(".github/workflows/quotes.yml"), /3,13,23,33,43,53/);
  for (const wf of ["quotes.yml", "pages.yml", "history-news.yml"])
    assert.match(read(".github/workflows/" + wf), /cancel-in-progress: false/, wf);
  assert.match(read("scripts/fetch-quotes.mjs"), /Heartbeat/);
});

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

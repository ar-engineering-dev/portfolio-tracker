import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  computePortfolio, validatePortfolio, marketStatus, freshness, formatSigned,
} from "../src/core.js";

const portfolio = JSON.parse(readFileSync(new URL("../data/sample-portfolio.json", import.meta.url)));
const quotes = JSON.parse(readFileSync(new URL("../data/sample-quotes.json", import.meta.url)));
const calendars = JSON.parse(readFileSync(new URL("../data/exchange-calendars.json", import.meta.url)));

test("sample portfolio validates", () => {
  assert.deepEqual(validatePortfolio(portfolio), []);
});

test("invalid portfolio is rejected with reasons", () => {
  const errors = validatePortfolio({ positions: [{ symbol: "X" }] });
  assert.ok(errors.length >= 3);
});

test("totals include cash and use fx conversion", () => {
  const result = computePortfolio(portfolio, quotes);
  const expectedInvested =
    96.4 * 40 + 61.2 * 25 + 172.5 * 10 * 0.92 + 1910 * 100 * 0.0061;
  assert.ok(Math.abs(result.invested - expectedInvested) < 1e-9);
  assert.ok(Math.abs(result.total - (expectedInvested + 2500)) < 1e-9);
  assert.deepEqual(result.missingQuotes, []);
});

test("session gain and today gain are different concepts", () => {
  const result = computePortfolio(portfolio, quotes);
  // Session gain uses previousClose; today gain uses the midnight price,
  // which for the European samples equals the current price (markets shut).
  assert.notEqual(result.sessionGain, result.todayGain);
  const world = result.rows.find((r) => r.symbol === "EXAMPLE-WORLD-ETF");
  assert.ok(Math.abs(world.sessionGain - (96.4 - 95.1) * 40) < 1e-9);
  assert.equal(world.todayGain, 0);
});

test("missing quote is reported, total estimated at cost, never invented", () => {
  const result = computePortfolio(portfolio, {});
  // EUR positions at cost + cash; USD/JPY excluded (no FX known), flagged.
  assert.equal(result.total, 2500 + 3600 + 1400);
  assert.equal(result.estimated, true);
  assert.ok(result.rows.every((r) => r.price === null && r.estimated));
  assert.equal(result.missingQuotes.length, portfolio.positions.length);
});

test("movers are sorted best to worst by session gain", () => {
  const { movers } = computePortfolio(portfolio, quotes);
  for (let i = 1; i < movers.length; i++) {
    assert.ok(movers[i - 1].sessionGain >= movers[i].sessionGain);
  }
});

test("Christmas Day 2026: Xetra and NYSE closed, TSE open", () => {
  // 2026-12-25 10:00 in Tokyo = 01:00 UTC; TSE trades on Christmas Day.
  assert.equal(marketStatus(calendars, "TSE", new Date("2026-12-25T01:00:00Z")).status, "open");
  // 2026-12-25 10:00 in Berlin = 09:00 UTC; Xetra holiday.
  assert.equal(marketStatus(calendars, "XETRA", new Date("2026-12-25T09:00:00Z")).status, "closed");
  // 2026-12-25 10:00 in New York = 15:00 UTC; NYSE holiday.
  assert.equal(marketStatus(calendars, "NYSE", new Date("2026-12-25T15:00:00Z")).status, "closed");
});

test("extended hours: Tradegate trades after Xetra closes", () => {
  // 2026-12-23 19:00 Berlin = 18:00 UTC, a normal Wednesday.
  const when = new Date("2026-12-23T18:00:00Z");
  assert.equal(marketStatus(calendars, "XETRA", when).status, "closed");
  assert.equal(marketStatus(calendars, "TRADEGATE", when).status, "open");
  assert.equal(marketStatus(calendars, "LS", when).status, "open");
});

test("US pre-market is extended, not regular", () => {
  // 2026-12-23 08:00 New York = 13:00 UTC.
  assert.equal(marketStatus(calendars, "NASDAQ", new Date("2026-12-23T13:00:00Z")).status, "extended");
});

test("early close is honoured", () => {
  // NYSE 2026-12-24 closes 13:00 New York time; 14:00 NY = 19:00 UTC is extended.
  assert.equal(marketStatus(calendars, "NYSE", new Date("2026-12-24T19:00:00Z")).status, "extended");
});

test("freshness labels age and staleness", () => {
  const now = new Date("2026-12-25T10:00:00Z");
  assert.equal(freshness("2026-12-25T09:59:30Z", now).label, "30s ago");
  assert.equal(freshness("2026-12-25T08:00:00Z", now).stale, true);
  assert.equal(freshness(null, now).stale, true);
});

test("signed money formatting", () => {
  assert.match(formatSigned(12.5, "EUR"), /^\+/);
  assert.match(formatSigned(-12.5, "EUR"), /^−/);
  assert.equal(formatSigned(null), "—");
});

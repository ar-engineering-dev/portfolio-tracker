import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computePortfolio, marketStatus, escapeHtml, allocation } from "../src/core.js";
import { usHolidays, deHolidays, jpHolidays, venueCalendar } from "../src/calendars.js";
import { saveSnapshot, loadSnapshot, savePortfolio, loadPortfolio } from "../src/storage.js";

const calendars = JSON.parse(readFileSync(new URL("../data/exchange-calendars.json", import.meta.url)));
const portfolio = JSON.parse(readFileSync(new URL("../data/sample-portfolio.json", import.meta.url)));
const quotes = JSON.parse(readFileSync(new URL("../data/sample-quotes.json", import.meta.url)));

test("rule calendars work beyond shipped data years (2028-2035)", () => {
  assert.ok(usHolidays(2030).has("2030-11-28")); // Thanksgiving 4th Thu
  assert.ok(usHolidays(2028).has("2028-04-14")); // Good Friday
  assert.ok(deHolidays(2030).has("2030-05-01"));
  assert.ok(jpHolidays(2030).has("2030-01-02"));
  // Market status in 2030 without any data edit: Xetra shut Christmas.
  assert.equal(marketStatus(calendars, "XETRA", new Date("2030-12-25T10:00:00Z")).status, "closed");
  assert.equal(marketStatus(calendars, "TSE", new Date("2030-12-25T01:00:00Z")).status, "open");
});

test("rules reproduce known 2026/2027 holidays", () => {
  assert.ok(usHolidays(2026).has("2026-07-03")); // Jul 4 Sat -> Fri
  assert.ok(usHolidays(2027).has("2027-12-24")); // Dec 25 Sat -> Fri
  assert.ok(jpHolidays(2026).has("2026-05-06")); // substitute
  assert.ok(jpHolidays(2026).has("2026-09-22")); // citizen's holiday
  assert.ok(jpHolidays(2027).has("2027-03-22")); // equinox substitute
  const nyse = venueCalendar(calendars.venues.NYSE, 2027);
  assert.equal(nyse.earlyCloses["2027-12-31"], "13:00");
});

test("offline snapshot round-trips via localStorage", () => {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v),
    removeItem: (k) => mem.delete(k),
  };
  // Sample must never persist as the user's portfolio (regression).
  savePortfolio(portfolio);
  assert.equal(loadPortfolio(), null);
  savePortfolio({ baseCurrency: "EUR", cash: 1, positions: [
    { symbol: "VWCE.DE", name: "x", venue: "XETRA", currency: "EUR", quantity: 1, costBasis: 10 }] });
  assert.equal(loadPortfolio().baseCurrency, "EUR");
  saveSnapshot(quotes, new Date("2026-12-27T09:00:00Z"));
  const snap = loadSnapshot();
  assert.equal(snap.savedAt, "2026-12-27T09:00:00.000Z");
  assert.ok(snap.quotes["EXAMPLE-WORLD-ETF"]);
  delete globalThis.localStorage;
});

test("imported text is escaped, allocation sums to 1", () => {
  assert.equal(escapeHtml('<img onerror="x">'), "&lt;img onerror=&quot;x&quot;&gt;");
  const slices = allocation(computePortfolio(portfolio, quotes));
  assert.ok(Math.abs(slices.reduce((a, s) => a + s.share, 0) - 1) < 1e-9);
  assert.ok(slices.some((s) => s.label === "Cash"));
});

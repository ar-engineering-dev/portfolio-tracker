import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sortByValue, shareOf, sparklinePoints, trendClass, marketSummary, pushHistory } from "../src/ui.js";

test("positions sort by value, missing values last", () => {
  assert.deepEqual(sortByValue([{ symbol: "A", value: 5 }, { symbol: "B", value: null }, { symbol: "C", value: 9 }]).map((r) => r.symbol), ["C", "A", "B"]);
});
test("shareOf clamps and guards zero total", () => {
  assert.equal(shareOf(50, 200), 0.25); assert.equal(shareOf(50, 0), 0); assert.equal(shareOf(null, 10), 0);
});
test("sparkline: empty, single flat, and scaled points", () => {
  assert.equal(sparklinePoints([]), "");
  assert.match(sparklinePoints([10]), /36/);
  const pts = sparklinePoints([0, 10]).split(" ");
  assert.equal(pts.length, 2); assert.ok(Number(pts[1].split(",")[1]) < Number(pts[0].split(",")[1]));
  assert.equal(trendClass([1, 2]), "positive"); assert.equal(trendClass([2, 1]), "negative"); assert.equal(trendClass([1]), "");
});
test("marketSummary dedupes venues, open first", () => {
  const rows = [{ venue: "XETRA" }, { venue: "XETRA" }, { venue: "NASDAQ" }];
  const out = marketSummary(rows, (v) => ({ status: v === "NASDAQ" ? "open" : "closed", reason: "r" }));
  assert.deepEqual(out.map((m) => m.venue), ["NASDAQ", "XETRA"]);
});
test("history dedupes rapid repeats and caps length", () => {
  let h = pushHistory([], 100, 0); h = pushHistory(h, 100, 1000); assert.equal(h.length, 1);
  h = pushHistory(h, 101, 2000); assert.equal(h.length, 2);
  for (let i = 0; i < 200; i++) h = pushHistory(h, 200 + i, 100_000 + i * 61_000);
  assert.equal(h.length, 90);
});
test("mobile layout: hero first, import collapsed in settings, no positions table", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.indexOf('id="total"') < html.indexOf('id="positions"'));
  assert.ok(html.indexOf('id="positions"') < html.indexOf('id="settings"'));
  assert.match(html, /<details id="settings"/);
  assert.doesNotMatch(html, /<table/);
  for (const id of ["fileInput","urlForm","pasteButton","sampleButton","exportButton","clearButton","refreshButton","autoToggle","sessionGain","todayGain","chartLine","markets","donut"])
    assert.ok(html.includes(`id="${id}"`), id);
});

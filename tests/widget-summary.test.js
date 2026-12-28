import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { buildWidgetSummary, redactWidgetSummary } from "../src/widget-summary.js";

const portfolio = {
  baseCurrency: "EUR", cash: 100,
  positions: [{ symbol: "AAA.DE", quantity: 10, costBasis: 900, currency: "EUR" }],
};
const quotes = { "AAA.DE": { price: 100, previousClose: 90, dayStartPrice: 95, currency: "EUR" } };

test("widget summary: total, session, today, top mover", () => {
  const s = buildWidgetSummary(portfolio, quotes, new Date("2026-12-28T00:00:00Z"));
  assert.equal(s.total, 1100);
  assert.equal(s.sessionGain, 100);
  assert.equal(s.todayGain, 50);
  assert.equal(s.topMover.symbol, "AAA.DE");
  assert.ok(Math.abs(s.sessionPct - 10) < 1e-9);
});

test("widget summary redaction hides amounts, keeps pct", () => {
  const s = redactWidgetSummary(buildWidgetSummary(portfolio, quotes));
  assert.equal(s.total, null);
  assert.equal(s.topMover.sessionGain, null);
  assert.ok(s.sessionPct > 0);
});

test("android widget module structure", () => {
  const root = new URL("../android/", import.meta.url);
  for (const f of ["settings.gradle.kts", "app/build.gradle.kts",
    "app/src/main/AndroidManifest.xml",
    "app/src/main/java/com/arengineering/portfoliowidget/PortfolioWidget.kt",
    "app/src/main/java/com/arengineering/portfoliowidget/WidgetRefreshWorker.kt",
    "app/src/main/res/xml/portfolio_widget_info.xml"]) {
    assert.ok(existsSync(new URL(f, root)), f);
  }
  const worker = readFileSync(new URL(
    "app/src/main/java/com/arengineering/portfoliowidget/WidgetRefreshWorker.kt", root), "utf8");
  assert.match(worker, /30, TimeUnit\.MINUTES/);
  assert.match(worker, /quotes\.json/);
});

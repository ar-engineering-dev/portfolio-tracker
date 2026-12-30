import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sortByValue, shareOf, sparklinePoints, trendClass, marketSummary, pushHistory, chartModel, nearestIndex, tooltipData, compactAxis } from "../src/ui.js";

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

test("interactive chart: coords inside axis padding, 3 y ticks, x date labels", () => {
  const pts = [{date:"2026-01-01",total:100},{date:"2026-02-01",total:120},{date:"2026-03-01",total:110}];
  const m = chartModel(pts);
  assert.equal(m.coords.length, 3); assert.equal(m.ticks.length, 3); assert.equal(m.xLabels.length, 3);
  assert.ok(m.coords[0].x >= m.pad.l && m.coords.at(-1).x <= m.width - m.pad.r);
  assert.ok(m.coords[1].y < m.coords[0].y); // higher value, higher on chart
  assert.equal(m.xLabels[0].date, "2026-01-01"); assert.equal(m.xLabels.at(-1).anchor, "end");
  assert.deepEqual(chartModel([]).coords, []);
  assert.match(compactAxis(52300, "EUR"), /52/);
});
test("crosshair nearest point and tooltip date/value/change", () => {
  const pts = [{date:"2026-01-01",total:100},{date:"2026-01-02",total:110},{date:"2026-01-03",total:99}];
  const m = chartModel(pts);
  assert.equal(nearestIndex(m.coords, m.coords[1].x + 3), 1);
  assert.equal(nearestIndex(m.coords, -999), 0);
  const tip = tooltipData(pts, 1);
  assert.equal(tip.date, "2026-01-02"); assert.equal(tip.total, 110);
  assert.equal(tip.sinceStart.absolute, 10); assert.equal(tip.sinceStart.percent, 10);
  assert.equal(tooltipData(pts, 9), null);
});
test("chart touch/hover, position detail and brand icon wired", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  const icon = readFileSync(new URL("../icon-v3.svg", import.meta.url), "utf8");
  for (const id of ["chart","chartTip","chartCross","chartAxis","chartReadout"]) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /src="icon-v3\.svg\?v=3"/); assert.match(icon, /<svg/); assert.match(icon, /polyline/);
  for (const ev of ["pointerdown","pointermove","pointerleave","ArrowLeft","pos-detail","aria-expanded"])
    assert.ok(app.includes(ev), ev);
});

test("entry/splash icon: PNG any+maskable, apple, favicon, cache-busted", () => {
  const read = (f) => readFileSync(new URL("../" + f, import.meta.url));
  const manifest = JSON.parse(read("manifest.webmanifest"));
  const byPurpose = (p) => manifest.icons.filter((i) => i.purpose === p);
  assert.deepEqual(byPurpose("any").map((i) => i.sizes), ["192x192", "512x512", "any"]);
  assert.deepEqual(byPurpose("maskable").map((i) => i.sizes), ["192x192", "512x512"]);
  for (const icon of manifest.icons) assert.match(icon.src, /\?v=3$/, icon.src);
  // Real PNGs at declared size (SVG-only manifest = stale/generic splash icon)
  for (const [f, size] of [["icon-v3-192.png",192],["icon-v3-512.png",512],
      ["icon-v3-maskable-192.png",192],["icon-v3-maskable-512.png",512],
      ["apple-touch-icon-v3.png",180],["favicon-v3-32.png",32]]) {
    const b = read(f);
    assert.equal(b.subarray(1, 4).toString(), "PNG", f);
    assert.equal(b.readUInt32BE(16), size, f); assert.equal(b.readUInt32BE(20), size, f);
  }
  for (const f of ["index.html", "widget.html"]) {
    const html = read(f).toString();
    assert.match(html, /rel="apple-touch-icon" href="apple-touch-icon-v3\.png\?v=3"/, f);
    assert.match(html, /rel="manifest" href="manifest\.webmanifest\?v=3"/, f);
    assert.doesNotMatch(html, /"(?:icon-v3\.svg|manifest\.webmanifest)"/, f);
  }
  const sw = read("sw.js").toString();
  assert.doesNotMatch(read("index.html")+read("widget.html")+sw+JSON.stringify(manifest), /(?<!-)icon-(?:192|512|maskable)|apple-touch-icon\.png|favicon-32\.png|(?<!-)icon\.svg/);
  assert.match(sw, /portfolio-tracker-v18/); assert.match(sw, /icon-v3-maskable-512\.png\?v=3/);
  const android = read("android/app/src/main/AndroidManifest.xml").toString();
  assert.match(android, /android:icon="@mipmap\/ic_launcher"/);
  assert.match(android, /android:roundIcon="@mipmap\/ic_launcher_round"/);
  for (const f of ["android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml",
      "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png",
      "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png"]) read(f);
});

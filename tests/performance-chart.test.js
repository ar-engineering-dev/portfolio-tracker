import test from "node:test"; import assert from "node:assert/strict";
import { xirr, ttwror } from "../src/performance.js";
import { toSeriesData, mountLightweightChart, LIGHTWEIGHT_CHARTS } from "../src/chart-seam.js";
test("xirr known case and guards", () => {
  const r = xirr([{date:"2025-01-01",amount:-1000},{date:"2026-01-01",amount:1100}]);
  assert.ok(Math.abs(r-0.10) < 0.002, r);
  assert.equal(xirr([{date:"2025-01-01",amount:-1000}]), null);
});
test("ttwror ignores deposit size", () => {
  const pts=[{date:"2025-01-01",total:100},{date:"2025-02-01",total:210}];
  assert.ok(Math.abs(ttwror(pts,[{date:"2025-01-15",amount:100}])-0.05)<1e-9);
});
test("chart seam dedupes/sorts, falls back without lib", () => {
  assert.deepEqual(toSeriesData([{date:"2025-01-02",total:2},{date:"2025-01-01",total:1},{date:"2025-01-02",total:3}]),
    [{time:"2025-01-01",value:1},{time:"2025-01-02",value:3}]);
  assert.equal(mountLightweightChart(null, {}, []).mode, "fallback-svg");
  assert.equal(LIGHTWEIGHT_CHARTS.licence, "Apache-2.0");
  let data; const lib={createChart:()=>({addAreaSeries:()=>({setData:d=>data=d}),timeScale:()=>({fitContent(){}})})};
  assert.equal(mountLightweightChart(lib, {}, [{date:"2025-01-01",total:5}]).mode,"lightweight-charts");
  assert.deepEqual(data,[{time:"2025-01-01",value:5}]);
});

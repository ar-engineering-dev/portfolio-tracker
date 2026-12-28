import test from "node:test";
import assert from "node:assert/strict";
const mem = new Map();
globalThis.localStorage = {
  getItem: k => mem.get(k) ?? null,
  setItem: (k,v) => mem.set(k,String(v)),
  removeItem: k => mem.delete(k),
};
const { savePortfolio, loadPortfolio, clearPortfolio, saveSnapshot, loadSnapshot } = await import("../src/storage.js");
test("imported portfolio persists across reloads and clears", () => {
  // Raw hand-maintained shape must normalize on save AND on reload.
  savePortfolio({ cashEur:1, positions:[{symbol:"EXAMPLE.DE",shares:2,avgCost:10,costCurrency:"EUR"}] });
  const loaded = loadPortfolio();
  assert.equal(loaded.cash, 1);
  assert.deepEqual(loaded.positions.map(p=>[p.venue,p.currency,p.quantity,p.costBasis]), [["XETRA","EUR",2,20]]);
  saveSnapshot({ "EXAMPLE-1": { price: 10 } });
  assert.equal(loadSnapshot().quotes["EXAMPLE-1"].price, 10);
  clearPortfolio();
  assert.equal(loadPortfolio(), null);
  assert.equal(loadSnapshot(), null);
});
test("legacy saved sample is purged, never auto-loaded over user data", () => {
  savePortfolio({ baseCurrency: "EUR", cash: 2500, positions: [
    { symbol: "EXAMPLE-WORLD-ETF", name: "x", venue: "XETRA", currency: "EUR", quantity: 40, costBasis: 3600 }] });
  assert.equal(loadPortfolio(), null);
  savePortfolio({ baseCurrency: "EUR", cash: 1, positions: [
    { symbol: "VWCE.DE", name: "x", venue: "XETRA", currency: "EUR", quantity: 1, costBasis: 10 }] });
  assert.equal(loadPortfolio().positions[0].symbol, "VWCE.DE");
});

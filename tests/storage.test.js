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

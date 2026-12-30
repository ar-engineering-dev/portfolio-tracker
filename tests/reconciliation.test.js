import test from 'node:test';
import assert from 'node:assert/strict';
import { computePortfolio } from '../src/core.js';

const EPSILON = 1e-9;

function close(actual, expected, message) {
  assert.ok(
    actual !== null && Math.abs(actual - expected) < EPSILON,
    message ?? `expected ${actual} to be close to ${expected}`,
  );
}

function sumKnown(rows, key) {
  const values = rows.map((row) => row[key]).filter((value) => value !== null);
  return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
}

// Every headline figure must be derivable from the rows shown to the user:
// no total may silently include, drop, or double-count a position.
function assertReconciles(summary, cash) {
  const invested = sumKnown(summary.rows, 'value');
  if (invested === null) assert.equal(summary.invested, null);
  else close(summary.invested, invested, 'invested must equal the sum of row values');
  close(summary.cash, cash, 'cash must pass through unchanged');
  close(summary.total, (invested ?? 0) + cash, 'total must equal invested plus cash');

  for (const key of ['totalGain', 'sessionGain', 'todayGain']) {
    const expected = sumKnown(summary.rows, key);
    if (expected === null) assert.equal(summary[key], null);
    else close(summary[key], expected, `${key} must equal the sum of its rows`);
  }
  // Valued rows reconcile against their own cost basis.
  if (invested !== null) {
    close(
      invested - summary.rows
        .filter((row) => row.value !== null)
        .reduce((sum, row) => sum + row.cost, 0),
      summary.totalGain,
    );
  }

  assert.deepEqual(
    summary.missingQuotes,
    summary.rows.filter((row) => row.estimated).map((row) => row.symbol),
  );
  assert.equal(summary.estimated, summary.missingQuotes.length > 0);
  for (const row of summary.rows) {
    if (row.estimated && row.value !== null) {
      close(row.value, row.cost, 'estimated rows are valued at cost');
      close(row.totalGain, 0, 'estimated rows contribute no gain');
    }
  }

  const moverGains = summary.movers.map((row) => row.sessionGain);
  assert.deepEqual(moverGains, [...moverGains].sort((a, b) => b - a));
  assert.ok(summary.movers.every((row) => row.sessionGain !== null));
}

const positions = [
  { symbol: 'AAA', name: 'Alpha', venue: 'XETRA', currency: 'EUR', quantity: 10, costBasis: 800 },
  {
    symbol: 'BBB', name: 'Beta', venue: 'NASDAQ', currency: 'USD',
    quantity: 5, costBasis: 500, costBasisBase: 400,
  },
  { symbol: 'CCC', name: 'Gamma', venue: 'XETRA', currency: 'EUR', quantity: 4, costBasis: 200 },
];
const quotes = {
  AAA: { price: 100, previousClose: 90, dayStartPrice: 95 },
  BBB: { price: 150, previousClose: 125, dayStartPrice: 140, fxToBase: 0.8 },
};
const portfolio = { positions, cash: 250, baseCurrency: 'EUR' };

test('mixed currencies and a missing quote reconcile to the headline totals', () => {
  const summary = computePortfolio(portfolio, quotes);

  // AAA: 10 x 100 EUR. BBB: 5 x 150 USD x 0.8. CCC: estimated at its 200 cost.
  assert.deepEqual(summary.rows.map((row) => row.value), [1000, 600, 200]);
  close(summary.invested, 1800);
  close(summary.total, 2050);
  close(summary.totalGain, 400);
  close(summary.sessionGain, 200);
  close(summary.todayGain, 90);
  assert.deepEqual(summary.missingQuotes, ['CCC']);
  assertReconciles(summary, 250);
});

test('a missing FX rate estimates the foreign position at cost, not at zero', () => {
  const summary = computePortfolio(portfolio, {
    ...quotes,
    BBB: { price: 150, previousClose: 125, dayStartPrice: 140 },
  });

  const beta = summary.rows.find((row) => row.symbol === 'BBB');
  assert.equal(beta.estimated, true);
  close(beta.value, 400);
  assert.deepEqual(summary.missingQuotes, ['BBB', 'CCC']);
  close(summary.invested, 1600);
  close(summary.total, 1850);
  assertReconciles(summary, 250);
});

test('a position with neither quote nor base cost is excluded, never zero-filled', () => {
  const unpriced = {
    symbol: 'DDD', name: 'Delta', venue: 'NASDAQ', currency: 'USD', quantity: 3, costBasis: 30,
  };
  const summary = computePortfolio(
    { ...portfolio, positions: [...positions, unpriced] },
    quotes,
  );

  const delta = summary.rows.find((row) => row.symbol === 'DDD');
  assert.equal(delta.value, null);
  assert.equal(delta.totalGain, null);
  assert.equal(delta.estimated, true);
  assert.deepEqual(summary.missingQuotes, ['CCC', 'DDD']);
  // Totals are exactly as if DDD were absent, apart from being reported missing.
  close(summary.invested, 1800);
  close(summary.total, 2050);
  close(summary.totalGain, 400);
  assertReconciles(summary, 250);
});

test('complete quotes reconcile with no estimates', () => {
  const summary = computePortfolio(
    { ...portfolio, cash: 0 },
    { ...quotes, CCC: { price: 25, previousClose: 50, dayStartPrice: 40 } },
  );

  assert.deepEqual(summary.missingQuotes, []);
  assert.equal(summary.estimated, false);
  close(summary.invested, 1700);
  close(summary.total, 1700);
  close(summary.totalGain, 300);
  close(summary.sessionGain, 100);
  assert.deepEqual(summary.movers.map((row) => row.symbol), ['AAA', 'BBB', 'CCC']);
  assertReconciles(summary, 0);
});

test('cash-only and empty portfolios reconcile to cash', () => {
  for (const cash of [500, 0]) {
    const summary = computePortfolio(
      { positions: [], cash, baseCurrency: 'EUR' },
      {},
    );
    assert.equal(summary.invested, null);
    close(summary.total, cash);
    assert.equal(summary.totalGain, null);
    assert.equal(summary.sessionGain, null);
    assert.equal(summary.todayGain, null);
    assert.deepEqual(summary.movers, []);
    assertReconciles(summary, cash);
  }
});

test('no quotes at all still reconciles at cost with null session figures', () => {
  const summary = computePortfolio(portfolio, {});

  assert.deepEqual(summary.missingQuotes, ['AAA', 'BBB', 'CCC']);
  close(summary.invested, 1400);
  close(summary.total, 1650);
  close(summary.totalGain, 0);
  assert.equal(summary.sessionGain, null);
  assert.equal(summary.todayGain, null);
  assertReconciles(summary, 250);
});

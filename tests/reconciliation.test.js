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
// no total may silently include, drop, or double-count a holding.
function assertReconciles(summary, cash) {
  const invested = sumKnown(summary.rows, 'value') ?? 0;
  close(summary.invested, invested, 'invested must equal the sum of row values');
  close(summary.cash, cash, 'cash must pass through unchanged');
  close(summary.total, invested + cash, 'total must equal invested plus cash');

  const totalGain = sumKnown(summary.rows, 'gain');
  if (totalGain === null) {
    assert.equal(summary.totalGain, null);
    assert.equal(summary.totalGainPct, null);
  } else {
    close(summary.totalGain, totalGain, 'total gain must equal the sum of row gains');
    const gainCost = summary.rows
      .filter((row) => row.gain !== null)
      .reduce((sum, row) => sum + row.cost, 0);
    close(summary.totalGainPct, (totalGain / gainCost) * 100);
    close(invested - summary.rows
      .filter((row) => row.value !== null)
      .reduce((sum, row) => sum + row.cost, 0), totalGain);
  }

  for (const [summaryKey, rowKey] of [
    ['sessionGain', 'sessionGain'],
    ['todayGain', 'todayGain'],
  ]) {
    const expected = sumKnown(summary.rows, rowKey);
    if (expected === null) assert.equal(summary[summaryKey], null);
    else close(summary[summaryKey], expected, `${summaryKey} must sum its rows`);
  }

  assert.deepEqual(
    summary.missingQuotes,
    summary.rows.filter((row) => row.missingQuote).map((row) => row.symbol),
  );
  for (const row of summary.rows) {
    if (row.estimated) {
      assert.equal(row.missingQuote, true);
      close(row.value, row.cost, 'estimated rows are valued at cost');
      close(row.gain, 0, 'estimated rows contribute no gain');
    }
  }

  const moverMagnitudes = summary.movers.map((row) => Math.abs(row.sessionPct));
  assert.deepEqual(moverMagnitudes, [...moverMagnitudes].sort((a, b) => b - a));
  assert.ok(summary.movers.every((row) => row.sessionPct !== null));
}

const holdings = [
  { symbol: 'AAA', name: 'Alpha', shares: 10, avgCost: 80, currency: 'EUR', costBasisBase: 800 },
  { symbol: 'BBB', name: 'Beta', shares: 5, avgCost: 100, currency: 'USD', costBasisBase: 400 },
  { symbol: 'CCC', name: 'Gamma', shares: 4, avgCost: 50, currency: 'EUR', costBasisBase: 200 },
];
const quotes = {
  AAA: { price: 100, prevClose: 90, dayChangePct: 10 },
  BBB: { price: 150, prevClose: 125, dayChangePct: 20 },
};
const fx = { EURUSD: 1.25 };

test('mixed currencies and a missing quote reconcile to the headline totals', () => {
  const summary = computePortfolio({ holdings, cash: 250, baseCurrency: 'EUR' }, { quotes, fx });
  assert.deepEqual(summary.rows.map((row) => row.value), [1000, 600, 200]);
  close(summary.invested, 1800);
  close(summary.total, 2050);
  close(summary.totalGain, 400);
  close(summary.totalGainPct, (400 / 1400) * 100);
  close(summary.sessionGain, 200);
  close(summary.todayGain, 1000 - 1000 / 1.1 + 100);
  assert.deepEqual(summary.missingQuotes, ['CCC']);
  assertReconciles(summary, 250);
});

test('a missing FX rate estimates the foreign holding at cost, not at zero', () => {
  const summary = computePortfolio(
    { holdings, cash: 250, baseCurrency: 'EUR' },
    { quotes, fx: {} },
  );
  const beta = summary.rows.find((row) => row.symbol === 'BBB');
  assert.equal(beta.estimated, true);
  close(beta.value, 400);
  assert.deepEqual(summary.missingQuotes, ['BBB', 'CCC']);
  close(summary.invested, 1600);
  close(summary.total, 1850);
  assertReconciles(summary, 250);
});

test('a holding with neither quote nor cost basis is excluded, never zero-filled', () => {
  const unpriced = { symbol: 'DDD', name: 'Delta', shares: 3, avgCost: 10, currency: 'EUR' };
  const summary = computePortfolio(
    { holdings: [...holdings, unpriced], cash: 250, baseCurrency: 'EUR' },
    { quotes, fx },
  );
  const delta = summary.rows.find((row) => row.symbol === 'DDD');
  assert.equal(delta.value, null);
  assert.equal(delta.gain, null);
  assert.equal(delta.estimated, false);
  assert.deepEqual(summary.missingQuotes, ['CCC', 'DDD']);
  close(summary.invested, 1800);
  close(summary.total, 2050);
  close(summary.totalGain, 400);
  assertReconciles(summary, 250);
});

test('complete quotes reconcile with no estimates', () => {
  const summary = computePortfolio(
    { holdings, cash: 0, baseCurrency: 'EUR' },
    { quotes: { ...quotes, CCC: { price: 25, prevClose: 50, dayChangePct: -50 } }, fx },
  );
  assert.deepEqual(summary.missingQuotes, []);
  assert.ok(summary.rows.every((row) => !row.estimated));
  close(summary.invested, 1700);
  close(summary.totalGain, 300);
  assert.deepEqual(summary.movers.map((row) => row.symbol), ['CCC', 'BBB', 'AAA']);
  assertReconciles(summary, 0);
});

test('cash-only and empty portfolios reconcile to cash', () => {
  for (const portfolio of [
    { holdings: [], cash: 500, baseCurrency: 'EUR' },
    { holdings: [], cash: 0, baseCurrency: 'EUR' },
  ]) {
    const summary = computePortfolio(portfolio, { quotes: {}, fx: {} });
    close(summary.invested, 0);
    close(summary.total, portfolio.cash);
    assert.equal(summary.totalGain, null);
    assert.equal(summary.sessionGain, null);
    assert.equal(summary.todayGain, null);
    assert.deepEqual(summary.movers, []);
    assertReconciles(summary, portfolio.cash);
  }
});

test('no quotes at all still reconciles at cost with null session figures', () => {
  const summary = computePortfolio(
    { holdings, cash: 250, baseCurrency: 'EUR' },
    { quotes: {}, fx },
  );
  assert.deepEqual(summary.missingQuotes, ['AAA', 'BBB', 'CCC']);
  close(summary.invested, 1400);
  close(summary.total, 1650);
  close(summary.totalGain, 0);
  assert.equal(summary.sessionGain, null);
  assert.equal(summary.todayGain, null);
  assertReconciles(summary, 250);
});

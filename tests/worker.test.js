import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
import worker, { parseSymbols, handleRequest, dispatchQuotesWorkflow } from "../cloudflare/worker.js";
import { normalizeLiveEndpoint, fetchQuotes } from "../src/quotes.js";

const yahoo = (price) => new Response(JSON.stringify({ chart: { result: [{
  meta: { regularMarketPrice: price, currency: "USD", regularMarketTime: 1798761600 },
  indicators: { quote: [{ close: [price - 1, price] }] } }] } }));

test("worker validates symbols and serves batch quotes with CORS", async () => {
  assert.deepEqual(parseSymbols("spy, EURUSD=X"), ["SPY", "EURUSD=X"]);
  assert.throws(() => parseSymbols("bad symbol!"));
  assert.throws(() => parseSymbols(Array(31).fill("SPY").join(",")) && parseSymbols(
    Array.from({ length: 31 }, (_, i) => `S${i}`).join(",")));
  const res = await handleRequest(new Request("https://w.example/quotes?symbols=SPY,NOPE"), {},
    async (u) => String(u).includes("NOPE") ? new Response("x", { status: 404 }) : yahoo(700));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  const body = await res.json();
  assert.equal(body.quotes.SPY.price, 700); assert.deepEqual(body.failures, ["NOPE"]);
  assert.ok(Date.now() - Date.parse(body.generatedAt) < 5000);
});

test("scheduler dispatches only when snapshot stale, retries 5xx, fails loud on 401", async () => {
  const env = { GITHUB_TOKEN: "t", GITHUB_REPO: "o/r", SNAPSHOT_URL: "https://x/quotes.json" };
  const mk = (ageMin, statuses) => { let i = 0; const calls = [];
    return { calls, fn: async (u, o) => { calls.push([u, o]);
      return String(u).includes("api.github.com")
        ? new Response(null, { status: statuses[Math.min(i++, statuses.length - 1)] })
        : new Response(JSON.stringify({ generatedAt: new Date(Date.now() - ageMin * 60000).toISOString() })); } }; };
  let m = mk(1, [204]); assert.equal((await dispatchQuotesWorkflow(env, m.fn)).dispatched, false);
  m = mk(30, [500, 204]); assert.equal((await dispatchQuotesWorkflow(env, m.fn)).dispatched, true);
  assert.match(m.calls.at(-1)[0], /actions\/workflows\/quotes\.yml\/dispatches/);
  assert.equal(m.calls.at(-1)[1].headers.authorization, "Bearer t");
  m = mk(30, [401]); await assert.rejects(dispatchQuotesWorkflow(env, m.fn), /dispatch 401/);
  await assert.rejects(dispatchQuotesWorkflow({}, mk(30, [204]).fn), /not configured/);
});

test("app prefers one batch endpoint request over proxies, https only", async () => {
  assert.equal(normalizeLiveEndpoint("http://evil.example"), null);
  assert.equal(normalizeLiveEndpoint("https://w.example/"), "https://w.example");
  const calls = [];
  const f = async (u) => { calls.push(String(u));
    if (String(u).includes("quotes.json")) return new Response(JSON.stringify(
      { generatedAt: "2026-12-28T00:00:00Z", quotes: { NVDA: { price: 1 } } }));
    return new Response(JSON.stringify({ generatedAt: new Date().toISOString(),
      quotes: { NVDA: { price: 150, quotedAt: new Date().toISOString() }, "EURUSD=X": { price: 1.1 } }, failures: [] })); };
  const r = await fetchQuotes({ baseCurrency: "EUR", positions: [{ symbol: "NVDA", currency: "USD", venue: "NASDAQ" }] },
    f, { liveSymbols: new Set(["NVDA"]), liveEndpoint: "https://w.example" });
  assert.equal(r.quotes.NVDA.price, 150);
  assert.ok(Math.abs(r.quotes.NVDA.fxToBase - 1 / 1.1) < 1e-9);
  assert.equal(calls.filter((u) => u.includes("/quotes?symbols=")).length, 1);
  assert.ok(!calls.some((u) => u.includes("codetabs") || u.includes("allorigins")));
});

test("wrangler cron + workflow freshness gate stay aligned", () => {
  const w = fs.readFileSync("cloudflare/wrangler.toml", "utf8");
  assert.match(w, /crons = \["\*\/5 \* \* \* 1-5"\]/);
  assert.doesNotMatch(w, /GITHUB_TOKEN\s*=/); // secret, never committed
  const q = fs.readFileSync(".github/workflows/quotes.yml", "utf8");
  assert.match(q, /inputs\.force/); assert.match(q, /240000/);
});

test("live-only mode: scheduled() no-ops without PAT, /quotes needs no secret", async () => {
  let waited = false;
  await worker.scheduled({}, {}, { waitUntil: () => { waited = true; } });
  assert.equal(waited, false);
  const res = await handleRequest(new Request("https://w.example/quotes?symbols=SPY"), {}, async () => yahoo(701));
  assert.equal((await res.json()).quotes.SPY.price, 701);
});

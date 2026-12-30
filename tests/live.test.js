import test from "node:test"; import assert from "node:assert/strict";
import { autoSettings, refreshDelayMs, activeSymbols, intradayPoints, positionsCsv } from "../src/live.js";
import { fetchQuotes } from "../src/quotes.js";
test("auto-refresh on by default, persisted off respected",()=>{
  assert.deepEqual(autoSettings({getItem:()=>null}),{enabled:true,seconds:15});
  assert.equal(autoSettings({getItem:k=>k.endsWith("auto")?"0":"30"}).enabled,false);
  assert.equal(refreshDelayMs(2,15),15000); assert.equal(refreshDelayMs(0,10),60000);});
test("active symbols only open/extended venues",()=>{
  const s=activeSymbols([{symbol:"A",venue:"X"},{symbol:"B",venue:"Y"}],v=>({status:v==="X"?"open":"closed"}));
  assert.deepEqual([...s],["A"]);});
test("live symbol bypasses stale snapshot, fallback keeps snapshot",async()=>{
  const snap={generatedAt:"2026-12-28T00:00:00Z",quotes:{NVDA:{price:1,previousClose:1},"EURUSD=X":{price:1.1}}};
  const yahoo=JSON.stringify({chart:{result:[{meta:{regularMarketPrice:150,regularMarketTime:1798135200},indicators:{quote:[{close:[149,150]}]}}]}});
  const f=async u=>new Response(String(u).includes("quotes.json")?JSON.stringify(snap):yahoo);
  const {quotes}=await fetchQuotes({baseCurrency:"EUR",positions:[{symbol:"NVDA",currency:"USD",venue:"NASDAQ"}]},f,{liveSymbols:new Set(["NVDA"])});
  assert.equal(quotes.NVDA.price,150);});
test("intraday weak line + csv export",()=>{
  const now=new Date(); const h=[0,1].map(i=>({at:now.getTime()+i*60000,total:100+i}));
  assert.equal(intradayPoints(h,{coords:[{x:300,y:10},{x:350,y:100}]},now).length,2);
  assert.match(positionsCsv([{symbol:"A",name:'x"y'}]),/x""y/);});

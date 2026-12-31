// Freshness monitor: deployed quotes vs the owner's portfolio JSON symbols.
// Usage: node scripts/monitor-freshness.mjs [--portfolio path] [--url url]
//        [--max-age-min 10] [--samples 2] [--wait-sec 20] [--fix]
// Exit 0 fresh+moving/closed, 2 stale (alert), 3 missing symbols.
// --fix dispatches the quotes workflow via gh when available.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const args = Object.fromEntries(process.argv.slice(2).map((a,i,arr)=>a.startsWith("--")?[a.slice(2),arr[i+1]?.startsWith("--")?true:arr[i+1]]:[]).filter(x=>x.length));
const url = args.url || "https://ar-engineering-dev.github.io/portfolio-tracker/quotes.json";
const maxAge = Number(args["max-age-min"]||10)*60000;
let symbols=[];
if(args.portfolio){ const p=JSON.parse(readFileSync(args.portfolio)); symbols=[...new Set((p.positions||[]).map(x=>x.symbol).filter(Boolean))]; }
else { try{ symbols=JSON.parse(readFileSync(new URL("../data/quote-symbols.json",import.meta.url))).symbols; }catch{} }
const get=async()=>{ const r=await fetch(url+"?t="+Date.now(),{signal:AbortSignal.timeout(15000)}); if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); };
const sleep=s=>new Promise(r=>setTimeout(r,s*1000));
const samples=[]; const n=Number(args.samples||2);
for(let i=0;i<n;i++){ samples.push(await get()); if(i<n-1) await sleep(Number(args["wait-sec"]||20)); }
const last=samples.at(-1), age=Date.now()-Date.parse(last.generatedAt||0);
const missing=symbols.filter(s=>!last.quotes?.[s]);
const moved=symbols.filter(s=>samples[0].quotes?.[s]?.price!==last.quotes?.[s]?.price);
const freshQuoted=symbols.filter(s=>Date.now()-Date.parse(last.quotes?.[s]?.quotedAt||0)<15*60000);
const report={url,generatedAt:last.generatedAt,ageMin:+(age/60000).toFixed(1),symbols:symbols.length,missing,moved,freshQuoted,stale:age>maxAge};
console.log(JSON.stringify(report,null,1));
if((report.stale||missing.length)&&args.fix){
  try{ execFileSync("gh",["workflow","run","quotes.yml","--ref","main","-f","force=true"],{stdio:"inherit"}); console.log("fix dispatched: quotes.yml force"); }
  catch{ console.log("fix unavailable: gh auth missing; dispatch quotes.yml force manually"); }
}
process.exit(missing.length?3:report.stale?2:0);

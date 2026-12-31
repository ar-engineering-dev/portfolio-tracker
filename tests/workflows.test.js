import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
test("snapshot workflows deploy only on change",()=>{
 for(const f of ["quotes.yml","history-news.yml"]){const s=fs.readFileSync(`.github/workflows/${f}`,"utf8");
  assert.match(s,/steps\.commit\.outputs\.changed == 'true'/); assert.doesNotMatch(s,/Redeploy Pages \(always/);}
 const q=fs.readFileSync(".github/workflows/quotes.yml","utf8");
 assert.match(q,/Skip when snapshot is fresh/);
 assert.match(q,/3,13,23,33,43,53/); // off-peak cron, not dropped top-of-hour
 assert.match(q,/push failed: snapshot would stay stale/); // never fail silently
});
test("quote workflow commits the snapshot the app reads, no npm cache without lockfile",()=>{
 const q=fs.readFileSync(".github/workflows/quotes.yml","utf8");
 assert.match(q,/git add quotes\.json/); assert.doesNotMatch(q,/git add data\/quotes\.json/);
 assert.doesNotMatch(q,/cache: npm/); // setup-node cache fails: no package-lock.json
});

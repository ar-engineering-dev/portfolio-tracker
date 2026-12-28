// Optional news snapshot: Yahoo Finance RSS per configured symbol,
// fetched server-side once a day by the scheduled workflow. The app
// only downloads news.json if the user turns news on.
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const config = JSON.parse(readFileSync(new URL("data/quote-symbols.json", root)));
const decode = (s) => String(s || "")
  .replace(/<!\[CDATA\[(.*?)\]\]>/gs, "$1")
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

async function rss(symbol) {
  const url = `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(symbol)}&region=US&lang=en-US`;
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${symbol} ${res.status}`);
  const xml = await res.text();
  return [...xml.matchAll(/<item>(.*?)<\/item>/gs)].slice(0, 5).map(([, item]) => ({
    title: decode(item.match(/<title>(.*?)<\/title>/s)?.[1]),
    link: decode(item.match(/<link>(.*?)<\/link>/s)?.[1]),
    publishedAt: item.match(/<pubDate>(.*?)<\/pubDate>/s)?.[1]
      ? new Date(item.match(/<pubDate>(.*?)<\/pubDate>/s)[1]).toISOString() : null,
    source: "Yahoo Finance",
  })).filter((i) => i.title && /^https:\/\//.test(i.link));
}

const items = {}, failures = [];
for (const s of config.symbols) {
  try { const list = await rss(s); if (list.length) items[s] = list; }
  catch (e) { failures.push(s); console.error(String(e)); }
}
writeFileSync(new URL("news.json", root),
  JSON.stringify({ generatedAt: new Date().toISOString(), items, failures }) + "\n");
console.log(`wrote news for ${Object.keys(items).length} symbols, failures: ${failures.join(",") || "none"}`);

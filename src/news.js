// Optional news: off by default, fetched once (same-origin news.json
// snapshot from the scheduled workflow) only when the user turns it on.
// No trackers, no per-position requests from the browser.
export const OFFICIAL_SOURCES = [
  { name: "ECB — European Central Bank", url: "https://www.ecb.europa.eu/press/html/index.en.html" },
  { name: "Federal Reserve", url: "https://www.federalreserve.gov/newsevents/pressreleases.htm" },
  { name: "Bank of Japan", url: "https://www.boj.or.jp/en/about/press/index.htm" },
  { name: "SEC EDGAR filings", url: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany" },
  { name: "ESMA", url: "https://www.esma.europa.eu/press-news/esma-news" },
];

/** Official filings/search link for a position, by venue family. */
export function officialLink(position) {
  const symbol = String(position?.symbol || "");
  if (symbol.endsWith(".T")) return { name: "TDnet (JP filings)", url: "https://www.release.tdnet.info/inbs/I_main_00.html" };
  if (/\.(DE|F|MU|SG|BE|HM|DU)$/.test(symbol)) return { name: "Börse Frankfurt", url: `https://www.boerse-frankfurt.de/en/search?q=${encodeURIComponent(symbol.replace(/\..*$/, ""))}` };
  if (symbol && !symbol.includes(".")) return { name: "SEC EDGAR", url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&ticker=${encodeURIComponent(symbol)}&type=&dateb=&owner=include&count=10` };
  return null;
}

/** Flatten snapshot items for held symbols, newest first, capped. */
export function newsForPositions(snapshot, positions = [], cap = 20) {
  const held = new Set(positions.map((p) => p.symbol));
  const items = [];
  for (const [symbol, list] of Object.entries(snapshot?.items || {})) {
    if (!held.has(symbol)) continue;
    for (const item of list || []) {
      if (item?.title && /^https:\/\//.test(item.link || "")) items.push({ symbol, ...item });
    }
  }
  return items
    .sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")))
    .slice(0, cap);
}

export async function fetchNews(fetchImpl = fetch) {
  const res = await fetchImpl("news.json", { cache: "no-store" });
  if (!res.ok) throw new Error(`news.json ${res.status}`);
  return res.json();
}

// Offline app shell: UI + calendars + sample work without network.
// Prices are never cached here; last quotes live in localStorage snapshot.
// Bump CACHE on every shell change: cache-first code served a stale app.js
// that validated raw imports (venue/quantity required) after deploy.
const CACHE = "portfolio-tracker-v15";
const SHELL = ["./","./index.html","./widget.html","./styles.css","./icon-v3.svg?v=3",
  "./manifest.webmanifest?v=3","./icon-v3-192.png?v=3","./icon-v3-512.png?v=3","./icon-v3-maskable-192.png?v=3","./icon-v3-maskable-512.png?v=3","./apple-touch-icon-v3.png?v=3","./favicon-v3-32.png?v=3","./src/app.js","./src/live.js","./src/core.js","./src/calendars.js",
  "./src/ui.js","./src/history.js","./src/news.js","./src/share.js","./src/quotes.js","./src/storage.js","./src/widget.js","./src/import.js",
  "./data/exchange-calendars.json","./data/sample-portfolio.json","./data/sample-quotes.json"];
self.addEventListener("install", (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin || /\/(quotes|history|news)\.json$/.test(url.pathname)) return; // quotes: network only, never cached
  const put = (res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; };
  // Code/markup: network-first so deploys land immediately; cache = offline fallback.
  if (e.request.mode === "navigate" || /\.(?:html|js|css)$/.test(url.pathname)) {
    e.respondWith(fetch(e.request).then(put).catch(() => caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then(put)));
});

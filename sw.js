// Offline app shell: UI + calendars + sample work without network.
// Prices are never cached here; last quotes live in localStorage snapshot.
const CACHE = "portfolio-tracker-v2";
const SHELL = ["./","./index.html","./widget.html","./styles.css","./icon.svg",
  "./manifest.webmanifest","./src/app.js","./src/core.js","./src/calendars.js",
  "./src/quotes.js","./src/storage.js","./src/widget.js",
  "./data/exchange-calendars.json","./data/sample-portfolio.json","./data/sample-quotes.json"];
self.addEventListener("install", (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return; // quotes: network only
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return res;
  })));
});

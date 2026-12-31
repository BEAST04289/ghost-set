// Lets the app open without internet. The network always comes first, so a new version
// shows straight away; the saved copy is used only when there is no connection.
const CACHE = "ghosted";
const FILES = ["./", "styles.css", "manifest.webmanifest", "icon-192.png",
  "fonts/manrope-500.woff2", "fonts/manrope-700.woff2", "fonts/manrope-800.woff2",
  ...["data", "store", "figure", "ui", "player", "game", "play", "plans", "settings", "usage", "app"].map((f) => `js/${f}.js`)];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/_vercel/") || url.pathname.startsWith("/insights")) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(e.request);
      if (fresh.ok) e.waitUntil(cache.put(e.request, fresh.clone()));
      return fresh;
    } catch {
      return (await cache.match(e.request, { ignoreSearch: true })) || (e.request.mode === "navigate" ? cache.match("./") : Response.error());
    }
  })());
});

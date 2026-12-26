// Rocket OS (was Pizza 99 OS) — service worker. Network first (so a new release shows on the next open), cache as the offline fallback.
// v0.11.6: every network fetch revalidates with the server (no-cache = a cheap 304), so GitHub Pages' 10-minute HTTP cache can never mix two releases.
const CACHE = "p99os-v0.74.0";
const SHELL = ["./", "./fonts/SpaceGrotesk-Regular.woff", "./fonts/SpaceGrotesk-Medium.woff", "./fonts/SpaceGrotesk-Bold.woff", "./fonts/Unbounded-SemiBold.woff", "./fonts/Unbounded-Bold.woff", "./brand/rb-icon-light.svg", "./brand/rb-icon-dark.svg", "./brand/rb-lockup-stacked-light.svg", "./brand/rb-lockup-stacked-dark.svg", "./brand/rb-lockup-line-light.svg", "./brand/rb-lockup-line-dark.svg", "./index.html", "./styles.css", "./app.js", "./menu-v3.js", "./icons.js", "./db.js", "./data.js", "./sync.js", "./sales-view.js", "./today-v2.js", "./stock-v2.js", "./clean-v2.js", "./tasks-v2.js", "./finance-v2.js", "./pl-v2.js", "./walk-v2.js", "./transfer-v2.js", "./records-v2.js", "./order-v2.js", "./suppliers-v2.js", "./group-v2.js", "./buy-v2.js", "./standing-v2.js", "./money-v2.js", "./papers-v2.js", "./contracts-v2.js", "./companies-v2.js", "./questions-v2.js", "./hygiene-v2.js", "./columnar-v2.js", "./prep-v2.js", "./motion-v2.js", "./nav-v2.js", "./books-v2.js", "./fund-v2.js", "./oneform-v2.js", "./today-v2.css", "./stock-v2.css", "./clean-v2.css", "./tasks-v2.css", "./finance-v2.css", "./walk-v2.css", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./apple-touch-icon.png"];
// v0.41.1: icons.js was listed twice, and Cache.addAll() rejects a list with duplicates, so every install failed: no service worker ever
// ran, each release left its cache behind (51 in Stefan's Chrome) and order alerts could never subscribe. Now each file is added on its
// own (one missing file no longer stops the install) and the old caches are cleared on activate, only this app's own (p99os-).
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled([...new Set(SHELL)].map(u => c.add(u)))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("p99os-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith((e.request.mode === "navigate" ? fetch(e.request.url, { cache: "no-cache", credentials: "same-origin" }) : fetch(e.request, { cache: "no-cache" })).then(r => { const cp = r.clone(); const key = /[?&]t=\d+/.test(e.request.url) ? e.request.url.split("?")[0] : e.request; caches.open(CACHE).then(c => c.put(key, cp)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));   /* v0.17.3: db.js?t=… is stored once as db.js; offline matches without the query */
});

// v0.12: order alerts. sync/reorder-alert sends { title, body, url }; tapping opens that screen (default: Order today).
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Rocket Boracay", { body: d.body || "", icon: "icon-192.png", badge: "icon-192.png", tag: d.tag || "order", data: { url: d.url || "./#/order" } }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || "./#/order";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => { const c = cs.find(x => x.url.startsWith(self.registration.scope)); if (c) { c.navigate(url); return c.focus(); } return self.clients.openWindow(url); }));
});

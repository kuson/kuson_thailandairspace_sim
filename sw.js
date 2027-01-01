// sw.js — offline copy of the app's own files (registered by src/offline.js).
// Network first: an online visitor always gets the current files, and the copy
// answers only when the network fails. Other hosts are never touched.
const CACHE = "kuson-airspace-v1";
const mine = (url) => new URL(url).origin === self.location.origin;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET" || !mine(request.url)) return;
  if (new URL(request.url).pathname.includes("/common-map/")) return;   // hundreds of MB: never copied
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response.status === 200) e.waitUntil(cache.put(request, response.clone()));
      return response;
    } catch (err) {
      const copy = await cache.match(request, { ignoreSearch: request.mode === "navigate" });
      if (copy) return copy;
      throw err;
    }
  })());
});

// A first visit loads before this worker is in control, so the page lists what
// it used and anything not yet copied is fetched here.
self.addEventListener("message", (e) => {
  const urls = (e.data?.cache ?? []).filter((u) => mine(u) && !u.includes("/common-map/"));
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(urls.map(async (url) => {
      if (!(await cache.match(url))) await cache.add(url).catch(() => {});
    }));
    e.source?.postMessage("cached");
  })());
});

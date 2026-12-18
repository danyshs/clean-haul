
const CACHE = "cleanhaul-shell-v2";
const PAGES = ["/", "/driver", "/plant", "/property"];
// hashed bundles pile up across deploys; without a cap the cache grows
// forever. Only the count matters here — whichever entries keys() drops,
// the bound still holds.
const MAX_CACHED = 40;

function putBounded(cache, request, response) {
  return cache.put(request, response).then(function () {
    return cache.keys().then(function (keys) {
      const excess = keys.length - MAX_CACHED;
      const deletions = [];
      for (let i = 0; i < excess; i += 1) deletions.push(cache.delete(keys[i]));
      return Promise.all(deletions);
    });
  });
}

// Pre-cache the pages plus the shell's own assets: a first visit loads the
// bundle before the worker controls the page, so without this a grid cut
// right after visit 1 serves the cached HTML with no JavaScript to run it.
// The hashed filenames are read from the deployed HTML itself — no edit to
// this file on each deploy. Best-effort per asset: install must not die
// because one referenced file 404'd mid-deploy.
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PAGES).then(() =>
      fetch("/").then((res) => res.text()).then((html) => {
        const urls = [];
        const attrRe = /(?:src|href)="(\/[^"]+)"/g;
        let m;
        while ((m = attrRe.exec(html)) !== null && urls.length < 32) {
          urls.push(m[1]);
        }
        return Promise.all(urls.map((u) => c.add(u).catch(() => undefined)));
      })
    ))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  if (e.request.method && e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => putBounded(c, e.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(e.request).then((hit) => hit ?? caches.match("/"))),
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then(
      (hit) =>
        hit ??
        fetch(e.request).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => putBounded(c, e.request, copy));
          }
          return res;
        }),
    ),
  );
});

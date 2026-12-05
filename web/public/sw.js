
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

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PAGES)));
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
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => putBounded(c, e.request, copy));
          return res;
        })
        .catch(() => caches.match(e.request)),
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then(
      (hit) =>
        hit ??
        fetch(e.request).then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => putBounded(c, e.request, copy));
          return res;
        }),
    ),
  );
});

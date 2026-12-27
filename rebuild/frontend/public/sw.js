// Educational public offline shell only. No application routes, API responses or user data are stored.
const CACHE = "medisync-public-offline-v1";
const PREFIX = "medisync-public-offline-";
const ASSETS = new Set([
  "/offline.html",
  "/offline.css",
  "/assets/medisync-mark.svg",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/icon-maskable-512.png",
]);
const PUBLIC_ROUTES = new Set([
  "/",
  "/doctors",
  "/hospitals",
  "/pharmacy",
  "/laboratory",
  "/help",
  "/reviews",
  "/emergency",
]);
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        for (const path of ASSETS) {
          const request = new Request(new URL(path, self.location.origin), {
            credentials: "omit",
            cache: "reload",
            redirect: "error",
          });
          const response = await fetch(request);
          if (
            !response.ok ||
            response.redirected ||
            new URL(response.url).pathname !== path
          )
            throw Error("Static offline resource unavailable");
          await cache.put(request, response);
        }
        await self.skipWaiting();
      } catch (error) {
        await caches.delete(CACHE);
        throw error;
      }
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.search
  )
    return;
  // Never intercept API, auth, dashboard, private-share routes, arbitrary assets or query-bearing URLs.
  if (ASSETS.has(url.pathname) && request.mode !== "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(url.href)) || fetch(request);
      })(),
    );
  } else if (request.mode === "navigate" && PUBLIC_ROUTES.has(url.pathname)) {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          const cache = await caches.open(CACHE);
          return (
            (await cache.match(
              new URL("/offline.html", self.location.origin).href,
            )) || Response.error()
          );
        }
      })(),
    );
  }
});

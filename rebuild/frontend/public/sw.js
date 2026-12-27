// Educational public offline shell only. No application routes, API responses or user data are stored.
const CACHE = "medisync-public-offline-v2";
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
        // First install activates naturally; updates wait while the previous worker has clients.
      } catch (error) {
        await caches.delete(CACHE);
        throw error;
      }
    })(),
  );
});
function isPublicWindowUrl(raw) {
  try {
    const url = new URL(raw);
    return (
      url.origin === self.location.origin &&
      PUBLIC_ROUTES.has(url.pathname) &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
}
// Only an explicit message from a same-origin public window may activate a waiting update.
self.addEventListener("message", (event) => {
  const source = event.source,
    data = event.data;
  if (
    !data ||
    typeof data !== "object" ||
    data.type !== "SKIP_WAITING" ||
    Object.keys(data).length !== 1 ||
    !source ||
    typeof source.id !== "string" ||
    typeof source.url !== "string" ||
    source.type !== "window"
  )
    return;
  if (!isPublicWindowUrl(source.url)) return;
  event.waitUntil(
    (async () => {
      const client = await self.clients.get(source.id);
      if (client && client.type === "window" && isPublicWindowUrl(client.url))
        await self.skipWaiting();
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
        return (
          (await caches.match(url.href, { cacheName: CACHE })) || fetch(request)
        );
      })(),
    );
  } else if (request.mode === "navigate" && PUBLIC_ROUTES.has(url.pathname)) {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          return (
            (await caches.match(
              new URL("/offline.html", self.location.origin).href,
              { cacheName: CACHE },
            )) || Response.error()
          );
        }
      })(),
    );
  }
});

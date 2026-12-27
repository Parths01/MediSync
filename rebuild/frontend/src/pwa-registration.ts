const CACHE_PREFIX = "medisync-public-offline-";
const SW_PATH = "/sw.js";
let requested = false;
let registrationPromise: Promise<void> | null = null;
function manifest(enable: boolean) {
  const existing = document.head.querySelector<HTMLLinkElement>(
    'link[rel="manifest"]',
  );
  if (!enable) {
    existing?.remove();
    return;
  }
  if (!existing) {
    const link = document.createElement("link");
    link.rel = "manifest";
    link.href = "/manifest.webmanifest";
    document.head.append(link);
  }
}
export async function configurePublicPwa(enable: boolean) {
  requested = enable;
  manifest(enable);
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  if (enable) {
    if (!registrationPromise)
      registrationPromise = navigator.serviceWorker
        .register(SW_PATH, { scope: "/" })
        .then(() => undefined)
        .catch(() => undefined)
        .finally(() => {
          registrationPromise = null;
        });
    await registrationPromise;
    if (requested) return;
  }
  if (registrationPromise) await registrationPromise;
  if (requested) return;
  // Clean only this application's registered worker and its exact cache namespace.
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      registrations
        .filter((r) =>
          [r.active, r.waiting, r.installing].some(
            (w) => w?.scriptURL === location.origin + SW_PATH,
          ),
        )
        .map((r) => r.unregister()),
    );
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX))
          .map((k) => caches.delete(k)),
      );
    }
  } catch {
    /* Browser policy can prohibit registration/cleanup; no private routes are cached by this worker. */
  }
}

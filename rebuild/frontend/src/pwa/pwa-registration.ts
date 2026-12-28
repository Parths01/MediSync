import { isPublicEducationalPath } from "../platform/metadata";
const CACHE_PREFIX = "medisync-public-offline-";
const SW_PATH = "/sw.js";
export type PwaUpdateState = {
  waiting: boolean;
  activating: boolean;
  error: string;
};
const EMPTY: PwaUpdateState = { waiting: false, activating: false, error: "" };
let state: PwaUpdateState = EMPTY;
let requested = false,
  registrationPromise: Promise<void> | null = null;
let registration: ServiceWorkerRegistration | null = null;
let cleanupRegistration: (() => void) | null = null;
let activation: { worker: ServiceWorker; previous: ServiceWorker } | null =
  null;
let activationTimeout: number | null = null;
let lastCheck = 0;
const listeners = new Set<() => void>();
const known = (worker: ServiceWorker | null | undefined) =>
  Boolean(worker && worker.scriptURL === location.origin + SW_PATH);
function publish(next: PwaUpdateState) {
  if (
    next.waiting === state.waiting &&
    next.activating === state.activating &&
    next.error === state.error
  )
    return;
  state = next;
  listeners.forEach((fn) => fn());
}
export const getPwaUpdateState = () => state;
export function subscribePwaUpdate(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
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
function clearActivation() {
  activation = null;
  if (activationTimeout != null) {
    clearTimeout(activationTimeout);
    activationTimeout = null;
  }
}
function detectWaiting() {
  if (
    !requested ||
    !registration ||
    !known(navigator.serviceWorker.controller)
  ) {
    publish(EMPTY);
    return;
  }
  const waiting =
    known(registration.waiting) && registration.waiting?.state === "installed";
  publish({
    waiting: Boolean(waiting),
    activating: Boolean(activation),
    error: state.error,
  });
}
function checkUpdate() {
  if (
    !requested ||
    !registration ||
    !navigator.onLine ||
    Date.now() - lastCheck < 60000
  )
    return;
  lastCheck = Date.now();
  void registration.update().catch(() => {});
}
function observe(r: ServiceWorkerRegistration) {
  cleanupRegistration?.();
  registration = r;
  const watched = new Set<ServiceWorker>();
  function watch(worker: ServiceWorker | null) {
    if (!worker || watched.has(worker)) return;
    watched.add(worker);
    worker.addEventListener("statechange", detectWaiting);
  }
  const found = () => {
    watch(r.installing);
    detectWaiting();
  };
  const controllerChanged = () => {
    const before = activation,
      controller = navigator.serviceWorker.controller;
    const approved = Boolean(
      requested &&
      before &&
      known(controller) &&
      controller !== before.previous &&
      controller === before.worker,
    );
    clearActivation();
    detectWaiting();
    // Never reload a private page, a different worker, or an automatic lifecycle transition.
    if (
      approved &&
      isPublicEducationalPath(location.pathname) &&
      !location.search &&
      !location.hash
    )
      location.reload();
  };
  const visible = () => {
    if (document.visibilityState === "visible") {
      detectWaiting();
      checkUpdate();
    }
  };
  r.addEventListener("updatefound", found);
  navigator.serviceWorker.addEventListener(
    "controllerchange",
    controllerChanged,
  );
  window.addEventListener("online", checkUpdate);
  document.addEventListener("visibilitychange", visible);
  watch(r.installing);
  watch(r.waiting);
  detectWaiting();
  checkUpdate();
  cleanupRegistration = () => {
    r.removeEventListener("updatefound", found);
    navigator.serviceWorker.removeEventListener(
      "controllerchange",
      controllerChanged,
    );
    window.removeEventListener("online", checkUpdate);
    document.removeEventListener("visibilitychange", visible);
    watched.forEach((worker) =>
      worker.removeEventListener("statechange", detectWaiting),
    );
    registration = null;
  };
}
export function activatePublicPwaUpdate() {
  if (
    !requested ||
    !isPublicEducationalPath(location.pathname) ||
    location.search ||
    location.hash ||
    !registration ||
    activation
  )
    return;
  const worker = registration.waiting,
    controller = navigator.serviceWorker.controller;
  if (
    !worker ||
    !controller ||
    !known(worker) ||
    !known(controller) ||
    worker.state !== "installed"
  ) {
    detectWaiting();
    return;
  }
  activation = { worker, previous: controller };
  publish({ waiting: true, activating: true, error: "" });
  try {
    worker.postMessage({ type: "SKIP_WAITING" });
    activationTimeout = window.setTimeout(() => {
      clearActivation();
      detectWaiting();
      publish({
        ...state,
        error: "The public offline update has not activated. Try again.",
        activating: false,
      });
    }, 12000);
  } catch {
    clearActivation();
    detectWaiting();
    publish({
      ...state,
      error: "Could not apply the public offline update.",
      activating: false,
    });
  }
}
export async function configurePublicPwa(enable: boolean) {
  requested = enable;
  manifest(enable);
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  if (enable) {
    if (!registrationPromise)
      registrationPromise = navigator.serviceWorker
        .register(SW_PATH, { scope: "/", updateViaCache: "none" })
        .then((r) => {
          if (requested && [r.active, r.waiting, r.installing].some(known))
            observe(r);
        })
        .catch(() => {})
        .finally(() => {
          registrationPromise = null;
        });
    await registrationPromise;
    if (requested) return;
  }
  clearActivation();
  cleanupRegistration?.();
  cleanupRegistration = null;
  publish(EMPTY);
  if (registrationPromise) await registrationPromise;
  if (requested) return;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      registrations
        .filter((r) => [r.active, r.waiting, r.installing].some(known))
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
    /* Browser policy may prevent cleanup; workers never cache private or auth data. */
  }
}

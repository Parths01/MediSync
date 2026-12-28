// A single-entry, short-lived in-process cache for non-personal public
// taxonomy only. Do not use for availability, clinical/financial content,
// private search, or account-specific responses.
import { performance } from "node:perf_hooks";
export function publicOptionCache<T>(
  ttlMs: number,
  load: () => Promise<T>,
  now: () => number = () => performance.now(),
) {
  if (!Number.isInteger(ttlMs) || ttlMs < 1 || ttlMs > 60_000)
    throw Error("INVALID_PUBLIC_TAXONOMY_TTL");
  let saved: { value: T; until: number } | undefined;
  let pending: Promise<T> | undefined;
  return {
    async get(): Promise<T> {
      if (saved && saved.until > now()) return structuredClone(saved.value);
      saved = undefined;
      if (!pending) {
        pending = Promise.resolve()
          .then(load)
          .then((value) => {
            const safe = structuredClone(value);
            saved = { value: safe, until: now() + ttlMs };
            return safe;
          })
          .finally(() => {
            pending = undefined;
          });
      }
      return structuredClone(await pending);
    },
  };
}

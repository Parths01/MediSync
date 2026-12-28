// A readiness request is never proof of future database health. Coalesce
// concurrent probes and bound caller wait time without building up SQL work.
export type ReadinessStatus = "ready" | "ineligible" | "unavailable";
export function makeReadinessProbe(
  query: () => Promise<boolean>,
  deadlineMs = 3000,
) {
  let pending: Promise<ReadinessStatus> | null = null;
  return async (): Promise<ReadinessStatus> => {
    if (!pending) {
      const started = Promise.resolve()
        .then(query)
        .then<ReadinessStatus, ReadinessStatus>(
          (eligible) => (eligible ? "ready" : "ineligible"),
          () => "unavailable",
        );
      pending = started;
      void started.then(() => {
        if (pending === started) pending = null;
      });
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        pending,
        new Promise<ReadinessStatus>((resolve) => {
          timer = setTimeout(() => resolve("unavailable"), deadlineMs);
        }),
      ]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };
}

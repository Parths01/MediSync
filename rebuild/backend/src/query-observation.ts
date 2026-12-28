// Process-local bounded timing observations. Never record SQL, bind values,
// user IDs, error text, credentials, or individual request paths.
export class QueryObservation {
  private samples: { ms: number; failed: boolean }[] = [];
  private next = 0;
  constructor(
    private readonly capacity = 256,
    private readonly slowThresholdMs = 250,
  ) {
    if (
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      capacity > 4096 ||
      !Number.isFinite(slowThresholdMs) ||
      slowThresholdMs < 1
    )
      throw new Error("Invalid query observation configuration");
  }
  record(ms: number, failed: boolean) {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.samples[this.next] = { ms, failed };
    this.next = (this.next + 1) % this.capacity;
  }
  snapshot() {
    const ordered = this.samples.map((s) => s.ms).sort((a, b) => a - b);
    const p95 = ordered[Math.ceil(ordered.length * 0.95) - 1];
    return {
      sampleCount: ordered.length,
      windowCapacity: this.capacity,
      slowThresholdMs: this.slowThresholdMs,
      slowCount: this.samples.filter((s) => s.ms >= this.slowThresholdMs)
        .length,
      failedCount: this.samples.filter((s) => s.failed).length,
      p95Ms: p95 === undefined ? null : Math.round(p95 * 100) / 100,
    };
  }
}
const observations = new QueryObservation();
export const queryObservationSnapshot = () => observations.snapshot();
export async function observeQuery<T>(fn: () => Promise<T>): Promise<T> {
  const started = performance.now();
  let failed = true;
  try {
    const result = await fn();
    failed = false;
    return result;
  } finally {
    observations.record(performance.now() - started, failed);
  }
}

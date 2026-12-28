import { runAutomaticEventBatch } from "../messaging/demo-event-delivery.js";
import { Queue, Worker, UnrecoverableError, type Job } from "bullmq";
import { Redis } from "ioredis";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { pool, rows } from "../db/database.js";
import { current, requireAuth } from "../accounts/auth.js";
import { fail, send } from "../http/errors.js";
import {
  noEffects,
  runTrackedLocalJob,
  type LocalJob,
} from "./demo-local-job-controls.js";
import { deliverDueReminders } from "../messaging/inapp-delivery.js";
import { publishDueArticles } from "../content/editorial-extended.js";
const jobs = [
  "reminder_delivery",
  "article_publication",
  "event_delivery",
] as const;
const queueName = "local-demo-jobs";
const prefix = config.DB_NAME + "-queue";
const heartbeatKey = prefix + "-worker-heartbeat";
const minuteNow = () => Math.floor(Date.now() / 60000);
const known = (name: string): name is LocalJob => jobs.some((x) => x === name);
const opts = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000 },
  removeOnComplete: { age: 86400, count: 1000 },
  removeOnFail: { age: 86400, count: 1000 },
};
function connection(worker = false, persistent = false) {
  if (!config.ENABLE_DEMO_QUEUE || config.NODE_ENV === "production")
    throw Error("Local queue disabled");
  return new Redis({
    host:
      config.DEMO_QUEUE_TOPOLOGY === "private_container"
        ? "redis"
        : "127.0.0.1",
    port: config.DEMO_QUEUE_REDIS_PORT,
    password: config.DEMO_QUEUE_REDIS_PASSWORD!,
    connectTimeout: 1500,
    lazyConnect: true,
    maxRetriesPerRequest: worker ? null : 1,
    ...(worker ? {} : { commandTimeout: 2000, enableOfflineQueue: false }),
    retryStrategy: worker || persistent ? () => 1000 : () => null,
  });
}
function redactErrors(client: Redis) {
  client.on("error", () => {
    /* no private network or credentials logged */
  });
}
async function pingDb() {
  try {
    const [r] = await rows<{ value: number }>(pool, "SELECT 1 AS value");
    return Number(r?.value) === 1;
  } catch {
    return false;
  }
}
export type QueueCounts = {
  waiting: number;
  active: number;
  delayed: number;
  completed: number;
  failed: number;
  paused: number;
};
async function counts(q: Queue): Promise<QueueCounts> {
  const c = await q.getJobCounts(
    "waiting",
    "active",
    "delayed",
    "completed",
    "failed",
    "paused",
  );
  return {
    waiting: c.waiting ?? 0,
    active: c.active ?? 0,
    delayed: c.delayed ?? 0,
    completed: c.completed ?? 0,
    failed: c.failed ?? 0,
    paused: c.paused ?? 0,
  };
}
export async function demoQueueStatus() {
  const dbReachable = await pingDb();
  const unavailable = {
    enabled: config.ENABLE_DEMO_QUEUE,
    dbReachable,
    redisReachable: false,
    workerHeartbeat: null as string | null,
    counts: null as QueueCounts | null,
    deadLetters: null as number | null,
  };
  if (!config.ENABLE_DEMO_QUEUE) return unavailable;
  const redis = connection();
  redactErrors(redis);
  let q: Queue | undefined;
  try {
    await redis.connect();
    if ((await redis.ping()) !== "PONG") return unavailable;
    q = new Queue(queueName, { connection: redis, prefix });
    q.on("error", () => {});
    const c = await counts(q),
      raw = await redis.get(heartbeatKey);
    const n = raw && /^\d{13}$/.test(raw) ? Number(raw) : 0;
    const workerHeartbeat =
      n > 0 && n <= Date.now() + 5000 && n >= Date.now() - 90000
        ? new Date(n).toISOString()
        : null;
    return {
      enabled: true,
      dbReachable,
      redisReachable: true,
      workerHeartbeat,
      counts: c,
      deadLetters: c.failed,
    };
  } catch {
    return unavailable;
  } finally {
    if (q) await q.close().catch(() => {});
    redis.disconnect();
  }
}
export const demoQueueStatusRouter = Router();
demoQueueStatusRouter.use(requireAuth);
demoQueueStatusRouter.get("/", async (req, res) => {
  const u = current(req, "super_admin");
  if (!u.isDemo || !config.ENABLE_DEMO_DATA || config.NODE_ENV === "production")
    fail(403, "Synthetic local queue status only");
  z.object({}).strict().parse(req.query);
  send(
    res,
    await demoQueueStatus(),
    "Local queue evidence; failed retention capped at 1000 with 24-hour lazy age pruning, no external delivery",
  );
});
type JobResult = {
  processedCount: number;
  createdCount: number;
  publishedCount: number;
  cancelledCount: number;
};
type LocalWork = (name: LocalJob) => Promise<JobResult>;
let cursor = 0;
async function actualWork(name: LocalJob): Promise<JobResult> {
  if (name === "event_delivery") return runAutomaticEventBatch();
  if (name === "article_publication")
    return { ...noEffects(), ...(await publishDueArticles()) };
  const batch = await rows<{ id: number }>(
    pool,
    "SELECT u.id FROM users u JOIN demo_notification_delivery_preferences p ON p.user_id=u.id WHERE u.id>? AND u.role='patient' AND u.is_demo=TRUE AND u.is_active=TRUE AND p.reminder_delivery=TRUE ORDER BY u.id LIMIT 100",
    [cursor],
  );
  let createdCount = 0;
  for (const u of batch) {
    createdCount += await deliverDueReminders(Number(u.id));
    cursor = Number(u.id);
  }
  if (batch.length < 100) cursor = 0;
  return { ...noEffects(), processedCount: batch.length, createdCount };
}
function validJob(job: Job) {
  if (
    !known(job.name) ||
    typeof job.id !== "string" ||
    !z.object({}).strict().safeParse(job.data).success ||
    !job.id.startsWith(job.name + "-")
  )
    return false;
  const raw = job.id.slice(job.name.length + 1);
  if (!/^\d{1,12}$/.test(raw)) return false;
  const m = Number(raw),
    now = minuteNow();
  return m <= now && m >= now - 1440;
}
async function enqueue(q: Queue, minute: number) {
  if (
    !Number.isSafeInteger(minute) ||
    minute > minuteNow() ||
    minute < minuteNow() - 1440
  )
    throw Error("Invalid local queue minute");
  // Every producer uses the same lock on a dedicated DB connection; the
  // worker may move items between states, but never creates additional jobs.
  // Reserve the entire set before adding, even when a minute is deduplicated.
  const lockName = config.DB_NAME + "_queue_schedule";
  const connection = await pool.getConnection();
  let lockResultKnown = false,
    locked = false;
  try {
    const [lock] = await rows<{ acquired: number | null }>(
      connection,
      "SELECT GET_LOCK(?,0) AS acquired",
      [lockName],
    );
    if (lock?.acquired === null || lock?.acquired === undefined)
      throw Error("Queue schedule lock unavailable");
    lockResultKnown = true;
    locked = Number(lock.acquired) === 1;
    if (!locked) return false;
    const c = await counts(q);
    if (c.waiting + c.active + c.delayed + c.paused + jobs.length > 100)
      return false;
    await q.addBulk(
      jobs.map((name) => ({
        name,
        data: {},
        opts: { ...opts, jobId: name + "-" + minute },
      })),
    );
    return true;
  } finally {
    try {
      if (!lockResultKnown) connection.destroy();
      else if (locked) {
        const [r] = await rows<{ released: number | null }>(
          connection,
          "SELECT RELEASE_LOCK(?) AS released",
          [lockName],
        );
        if (Number(r?.released) === 1) connection.release();
        else connection.destroy();
      } else connection.release();
    } catch {
      connection.destroy();
    }
  }
}
export async function startDemoQueueWorker(testOptions?: {
  noSchedule: true;
  work?: LocalWork;
}) {
  if (
    !config.ENABLE_DEMO_QUEUE ||
    config.DEMO_QUEUE_ROLE !== "worker" ||
    config.NODE_ENV === "production" ||
    (testOptions && config.NODE_ENV !== "test")
  )
    throw Error("Explicit isolated queue worker required");
  const redis = connection(false, true),
    workerRedis = connection(true);
  redactErrors(redis);
  redactErrors(workerRedis);
  let q: Queue | undefined, w: Worker | undefined;
  try {
    await redis.connect();
    if ((await redis.ping()) !== "PONG" || !(await pingDb()))
      throw Error("Local demo queue preflight failed");
    q = new Queue(queueName, { connection: redis, prefix });
    q.on("error", () => {});
    const work = testOptions?.work ?? actualWork;
    w = new Worker(
      queueName,
      async (job) => {
        if (!validJob(job)) throw new UnrecoverableError("Invalid local job");
        const name = job.name as LocalJob;
        const result = await runTrackedLocalJob(name, "SCHEDULED", () =>
          work(name),
        );
        if (result.status === "FAILED") throw Error("Local demo job failed");
        if (result.status !== "SUCCEEDED" && result.status !== "BLOCKED")
          throw Error("Local demo job incomplete");
        return { status: result.status }; // no identity, raw rows, or DB details.
      },
      { connection: workerRedis, prefix, concurrency: 1, maxStalledCount: 1 },
    );
    w.on("error", () => {});
    const workerReady = w.waitUntilReady();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        workerReady,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(
            () => reject(Error("Local worker readiness timeout")),
            8000,
          );
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    if (w) await w.close(true).catch(() => {});
    if (q) await q.close().catch(() => {});
    redis.disconnect();
    workerRedis.disconnect();
    throw Error("Local demo queue startup failed");
  }
  const queue = q,
    worker = w;
  let stopping = false,
    ticking = false,
    lastMinute = -1,
    pending: Promise<void> | null = null;
  function tick() {
    if (stopping || ticking) return;
    ticking = true;
    pending = (async () => {
      try {
        if (
          !worker.isRunning() ||
          workerRedis.status !== "ready" ||
          !(await pingDb()) ||
          (await redis.ping()) !== "PONG"
        )
          return;
        await redis.set(heartbeatKey, String(Date.now()), "EX", 90);
        const minute = minuteNow();
        if (
          !testOptions &&
          lastMinute !== minute &&
          (await enqueue(queue, minute))
        )
          lastMinute = minute;
      } catch {
        /* No secrets, raw payload, or network diagnostics. */
      } finally {
        ticking = false;
      }
    })();
  }
  const timer = setInterval(tick, 10000);
  timer.unref();
  tick();
  return {
    // Test-only access to deterministic bounded minute scheduling, never exposed via HTTP.
    enqueueTestMinute: async (minute: number) => {
      if (!testOptions) throw Error("Test-only schedule");
      return enqueue(queue, minute);
    },
    close: async () => {
      stopping = true;
      clearInterval(timer);
      await pending?.catch(() => {});
      try {
        await worker.close();
      } finally {
        try {
          await queue.close();
        } finally {
          workerRedis.disconnect();
          redis.disconnect();
        }
      }
    },
  };
}

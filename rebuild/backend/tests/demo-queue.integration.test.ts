import { runOwnerEventCheck } from "../src/messaging/demo-event-delivery.js";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { config } from "../src/config/config.js";
import { createApp } from "../src/app.js";
import { pool, rows, execute } from "../src/db/database.js";
import { startDemoQueueWorker, demoQueueStatus } from "../src/jobs/demo-queue.js";
import {
  runTrackedLocalJob,
  noEffects,
} from "../src/jobs/demo-local-job-controls.js";
import { todayIST } from "../src/patients/patient-extended.js";
import { articleContentHash } from "../src/content/editorial-extended.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_QUEUE ||
  config.DEMO_QUEUE_ROLE !== "worker" ||
  config.DEMO_QUEUE_TOPOLOGY !== "loopback"
)
  throw Error(
    "Explicit isolated Redis and synthetic MySQL integration required",
  );
const app = createApp(),
  admin = request.agent(app),
  patient = request.agent(app),
  tag = randomUUID().slice(0, 8);
const endpoint = "/api/v1/admin/demo-queue/status",
  origin = config.CLIENT_URL;
const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
async function waitUntil(f: () => Promise<boolean>, msg: string) {
  for (let i = 0; i < 100; i++) {
    if (await f()) return;
    await delay(100);
  }
  throw Error(msg);
}
async function user(role: string, agent: typeof admin) {
  const email = `queue-${tag}-${role}@demo.invalid`,
    pw = "synthetic-queue-regression-only!",
    hash = await bcrypt.hash(pw, 10);
  const id = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, hash, "Demo local queue regression", role],
    )
  ).insertId;
  assert.equal(
    (
      await agent
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ email, password: pw })
    ).status,
    200,
  );
  return id;
}
after(async () => {
  await pool.end();
});
test("actual Redis minute deduplication, MySQL reminder/publication work, cross-process lock and bounded failed attempts", async () => {
  const a = await user("super_admin", admin),
    p = await user("patient", patient);
  const inactiveAgent = request.agent(app),
    inactive = await user("support_executive", inactiveAgent);
  await execute(
    pool,
    "INSERT INTO demo_event_delivery_preferences(user_id,enabled,automatic_enabled) VALUES(?,TRUE,TRUE)",
    [inactive],
  );
  await execute(pool, "UPDATE users SET is_active=FALSE WHERE id=?", [
    inactive,
  ]);
  assert.deepEqual(await runOwnerEventCheck(inactive, undefined, false, true), {
    checked: 0,
    delivered: 0,
    retry: 0,
    failed: 0,
  });

  const fresh = await demoQueueStatus();
  assert.ok(fresh.dbReachable && fresh.redisReachable);
  assert.deepEqual(fresh.counts, {
    waiting: 0,
    active: 0,
    delayed: 0,
    completed: 0,
    failed: 0,
    paused: 0,
  });
  assert.equal((await patient.get(endpoint)).status, 403);
  const date = todayIST();
  const reminder = (
    await execute(
      pool,
      "INSERT INTO medication_reminders(patient_id,medicine_name,dose_text,reminder_time,start_date) VALUES(?,'Demo queue reminder','Demo only','00:00:00',?)",
      [p, date],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO demo_notification_delivery_preferences(user_id,reminder_delivery) VALUES(?,TRUE)",
    [p],
  );
  const opt = await patient
    .patch("/api/v1/demo-event-delivery/preference")
    .set("Origin", origin)
    .send({ enabled: true, automatic: true });
  assert.equal(opt.status, 200);
  assert.equal(opt.body.data.automatic, true);
  const invoice = await patient
    .post("/api/v1/demo-training-invoices")
    .set("Origin", origin)
    .send({ confirmedTraining: true });
  assert.equal(invoice.status, 201);
  const evt = (
    await patient.get("/api/v1/demo-event-delivery")
  ).body.data.items.find(
    (x: { event: string }) => x.event === "INVOICE_CREATED",
  );
  assert.equal(evt.status, "PENDING");
  const article = {
    title: "Demo queue platform help " + tag,
    summary: "Synthetic local help only",
    body: "Demo navigation only, no clinical advice.",
    category: "platform_help",
  };
  const aid = (
    await execute(
      pool,
      "INSERT INTO demo_help_articles(author_id,title,summary,body,category) VALUES(?,?,?,?,?)",
      [a, article.title, article.summary, article.body, article.category],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO demo_article_publication_schedules(article_id,approved_by,approved_hash,scheduled_at,status,approved_at) VALUES(?,?,?,DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE),'SCHEDULED',DATE_SUB(UTC_TIMESTAMP(),INTERVAL 2 MINUTE))",
    [aid, a, articleContentHash(article)],
  );
  const minute = Math.floor(Date.now() / 60000) - 1;
  const worker = await startDemoQueueWorker({ noSchedule: true });
  try {
    await waitUntil(
      async () => Boolean((await demoQueueStatus()).workerHeartbeat),
      "Worker heartbeat missing",
    );
    assert.equal(await worker.enqueueTestMinute(minute), true);
    assert.equal(await worker.enqueueTestMinute(minute), true);
    await waitUntil(
      async () => (await demoQueueStatus()).counts?.completed === 3,
      "Local jobs did not complete",
    );
    const status = await admin.get(endpoint);
    assert.equal(status.status, 200);
    assert.equal(status.body.data.counts.completed, 3);
    const delivered = (
      await patient.get("/api/v1/demo-event-delivery")
    ).body.data.items.find((x: { id: number }) => x.id === evt.id);
    assert.equal(delivered.status, "DELIVERED");
    assert.equal(delivered.attempts, 1);
    const [proof] = await rows<{ n: number }>(
      pool,
      "SELECT COUNT(*) n FROM demo_event_outbox WHERE id=? AND status='DELIVERED' AND notification_id IS NOT NULL",
      [evt.id],
    );
    assert.equal(Number(proof?.n), 1);

    assert.equal(status.body.data.deadLetters, 0);
    assert.deepEqual(Object.keys(status.body.data).sort(), [
      "counts",
      "dbReachable",
      "deadLetters",
      "enabled",
      "redisReachable",
      "workerHeartbeat",
    ]);
    assert.ok(!JSON.stringify(status.body).includes(tag));
    const [receipt] = await rows<{ n: number }>(
      pool,
      "SELECT COUNT(*) AS n FROM demo_reminder_delivery_receipts WHERE reminder_id=? AND occurrence_date=?",
      [reminder, date],
    );
    assert.equal(Number(receipt?.n), 1);
    const [published] = await rows<{ status: string }>(
      pool,
      "SELECT status FROM demo_help_articles WHERE id=?",
      [aid],
    );
    assert.equal(published?.status, "PUBLISHED");
    // Holding the exact advisory lock on another database connection proves
    // the tracked API/worker path does not execute concurrent work.
    const conn = await pool.getConnection();
    try {
      const lock = config.DB_NAME + "_local_reminder_delivery";
      const [r] = await rows<{ acquired: number }>(
        conn,
        "SELECT GET_LOCK(?,0) AS acquired",
        [lock],
      );
      assert.equal(Number(r?.acquired), 1);
      const run = await runTrackedLocalJob(
        "reminder_delivery",
        "MANUAL",
        async () => {
          throw Error("Unexpected concurrent effect");
        },
        a,
      );
      assert.equal(run.status, "BLOCKED");
      const [released] = await rows<{ released: number }>(
        conn,
        "SELECT RELEASE_LOCK(?) AS released",
        [lock],
      );
      assert.equal(Number(released?.released), 1);
    } finally {
      conn.destroy();
    }
  } finally {
    await worker.close();
  }
  const [before] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) AS n FROM demo_local_job_runs WHERE job='article_publication' AND status='FAILED'",
  );
  let attempts = 0;
  const failing = await startDemoQueueWorker({
    noSchedule: true,
    work: async (name) => {
      if (name === "article_publication") {
        attempts++;
        throw Error("Test-only controlled job failure");
      }
      return noEffects();
    },
  });
  try {
    await failing.enqueueTestMinute(minute - 1);
    await waitUntil(async () => {
      const state = await demoQueueStatus();
      return state.deadLetters === 1 && state.counts?.completed === 5;
    }, "Bounded retries did not retain one failed job");
    assert.equal(attempts, 3);
    const [after] = await rows<{ n: number }>(
      pool,
      "SELECT COUNT(*) AS n FROM demo_local_job_runs WHERE job='article_publication' AND status='FAILED'",
    );
    assert.equal(Number(after?.n) - Number(before?.n), 3);
    assert.equal((await demoQueueStatus()).counts?.completed, 5);
  } finally {
    await failing.close();
  }
});

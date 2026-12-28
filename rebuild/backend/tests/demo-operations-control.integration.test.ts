import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
import { todayIST } from "../src/patients/patient-extended.js";
import { deliverDueReminders } from "../src/messaging/inapp-delivery.js";
import {
  publishDueArticles,
  articleContentHash,
} from "../src/content/editorial-extended.js";
import {
  runTrackedLocalJob,
  noEffects,
} from "../src/jobs/demo-local-job-controls.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic test database required");
const app = createApp(),
  admin = request.agent(app),
  patient = request.agent(app),
  other = request.agent(app);
const origin = config.CLIENT_URL,
  pw = "synthetic-local-jobs-test-only!",
  tag = randomUUID().slice(0, 8);
const base = "/api/v1/admin/operations-control",
  notifications = "/api/v1/notifications";
let adminId: number, patientId: number, otherId: number;
const post = (a: typeof admin, p: string, b: unknown) =>
  a.post(p).set("Origin", origin).send(b);
const patch = (a: typeof admin, p: string, b: unknown) =>
  a.patch(p).set("Origin", origin).send(b);
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [i, a, role] of [
    [1, admin, "super_admin"],
    [2, patient, "patient"],
    [3, other, "patient"],
  ] as const) {
    const email = `local-jobs-${tag}-${i}@demo.invalid`;
    const u = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, hash, `Demo confidential local jobs ${i}`, role],
    );
    if (i === 1) adminId = u.insertId;
    if (i === 2) patientId = u.insertId;
    if (i === 3) otherId = u.insertId;
    assert.equal(
      (await post(a, "/api/v1/auth/login", { email, password: pw })).status,
      200,
    );
  }
});
after(async () => pool.end());
test("real local flags, maintenance gates, tracked jobs, import aggregate and truthful absent backup evidence", async () => {
  const initial = await admin.get(base);
  assert.equal(initial.status, 200);
  assert.equal(initial.body.data.backup.status, "NOT_RECORDED");
  assert.equal(initial.body.data.backup.tableCount, null);
  assert.ok(initial.body.data.backup.notice.includes("Operator-local"));
  assert.equal((await patient.get(base)).status, 403);
  assert.equal(
    (
      await post(patient, base + "/jobs/reminder_delivery/run", {
        confirmedLocalDemo: true,
      })
    ).status,
    403,
  );
  const original = initial.body.data.controls;
  let revision = Number(original.revision);
  const set = async (
    maintenancePaused: boolean,
    reminderChecksEnabled: boolean,
    articlePublicationEnabled: boolean,
  ) => {
    const r = await patch(admin, base + "/controls", {
      expectedRevision: revision,
      maintenancePaused,
      reminderChecksEnabled,
      articlePublicationEnabled,
    });
    assert.equal(r.status, 200);
    revision = r.body.data.revision;
    return r.body.data;
  };
  const run = (job: string) =>
    post(admin, base + "/jobs/" + job + "/run", { confirmedLocalDemo: true });
  const date = todayIST();
  const rid = (
    await execute(
      pool,
      "INSERT INTO medication_reminders(patient_id,medicine_name,dose_text,reminder_time,start_date) VALUES(?,'Demo local reminder','Demo only','00:00:00',?)",
      [patientId, date],
    )
  ).insertId;
  const unopted = (
    await execute(
      pool,
      "INSERT INTO medication_reminders(patient_id,medicine_name,dose_text,reminder_time,start_date) VALUES(?,'Demo unopted reminder','Demo only','00:00:00',?)",
      [otherId, date],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO demo_notification_delivery_preferences(user_id,reminder_delivery) VALUES(?,TRUE)",
    [patientId],
  );
  const article = {
    title: "Demo platform help " + tag,
    summary: "Synthetic local navigation only",
    body: "Demo platform navigation help content. No medical or treatment advice.",
    category: "platform_help",
  };
  const a = (
    await execute(
      pool,
      "INSERT INTO demo_help_articles(author_id,title,summary,body,category) VALUES(?,?,?,?,?)",
      [adminId, article.title, article.summary, article.body, article.category],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO demo_article_publication_schedules(article_id,approved_by,approved_hash,scheduled_at,status,approved_at) VALUES(?,?,?,DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE),'SCHEDULED',DATE_SUB(UTC_TIMESTAMP(),INTERVAL 2 MINUTE))",
    [a, adminId, articleContentHash(article)],
  );
  const countReceipt = async (id: number) => {
    const [r] = await rows<{ n: number }>(
      pool,
      "SELECT COUNT(*) AS n FROM demo_reminder_delivery_receipts WHERE reminder_id=? AND occurrence_date=?",
      [id, date],
    );
    return Number(r?.n ?? 0);
  };
  try {
    await set(true, true, true);
    assert.equal(
      (
        await patch(admin, base + "/controls", {
          expectedRevision: revision - 1,
          maintenancePaused: false,
          reminderChecksEnabled: true,
          articlePublicationEnabled: true,
        })
      ).status,
      409,
    );
    const blocked = await run("reminder_delivery");
    assert.equal(blocked.status, 200);
    assert.equal(blocked.body.data.status, "BLOCKED");
    assert.equal(blocked.body.data.createdCount, 0);
    assert.equal(
      (await run("article_publication")).body.data.status,
      "BLOCKED",
    );
    assert.equal(await deliverDueReminders(patientId), 0);
    assert.equal((await publishDueArticles()).publishedCount, 0);
    assert.equal(await countReceipt(rid), 0);
    const [pausedArticle] = await rows<{ status: string }>(
      pool,
      "SELECT status FROM demo_help_articles WHERE id=?",
      [a],
    );
    assert.equal(pausedArticle?.status, "DRAFT");
    const paused = await admin.get(base);
    assert.ok(
      paused.body.data.jobs.every(
        (j: any) => j.manualEnabled === false && j.automaticEnabled === false,
      ),
    );
    await set(false, false, true);
    assert.equal((await run("reminder_delivery")).body.data.status, "BLOCKED");
    assert.equal(
      (await post(patient, notifications + "/check-reminders", {})).body.data
        .createdCount,
      0,
    );
    const articleRun = await run("article_publication");
    assert.equal(articleRun.status, 200);
    assert.equal(articleRun.body.data.status, "SUCCEEDED");
    assert.ok(articleRun.body.data.publishedCount >= 1);
    const [published] = await rows<{ status: string }>(
      pool,
      "SELECT status FROM demo_help_articles WHERE id=?",
      [a],
    );
    assert.equal(published?.status, "PUBLISHED");
    assert.equal(
      (
        await rows(
          pool,
          "SELECT r.article_id FROM demo_article_review_metadata r JOIN demo_article_publication_schedules s ON s.article_id=r.article_id AND s.approved_at=r.reviewed_at WHERE r.article_id=? AND r.review_method='SCHEDULED'",
          [a],
        )
      ).length,
      1,
    );
    assert.equal(
      (await run("article_publication")).body.data.publishedCount,
      0,
    );
    await set(false, true, false);
    const due = await run("reminder_delivery");
    assert.equal(due.status, 200);
    assert.equal(due.body.data.status, "SUCCEEDED");
    assert.ok(due.body.data.createdCount >= 1);
    assert.equal(await countReceipt(rid), 1);
    assert.equal(await countReceipt(unopted), 0);
    await run("reminder_delivery");
    assert.equal(await countReceipt(rid), 1);
    assert.equal(
      (await run("article_publication")).body.data.status,
      "BLOCKED",
    );
    assert.equal(
      (
        await post(admin, base + "/jobs/unsupported/run", {
          confirmedLocalDemo: true,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await post(admin, base + "/jobs/reminder_delivery/run", {
          confirmedLocalDemo: false,
        })
      ).status,
      400,
    );
    // A tracked failed function can have partial effects; unknown counts stay
    // null, rather than fake zero. A scheduled no-op receipt is still real.
    const failed = await runTrackedLocalJob(
      "reminder_delivery",
      "MANUAL",
      async () => {
        throw Error("Synthetic failure");
      },
      adminId,
    );
    assert.equal(failed.status, "FAILED");
    assert.equal(failed.createdCount, null);
    const scheduled = await runTrackedLocalJob(
      "reminder_delivery",
      "SCHEDULED",
      async () => noEffects(),
    );
    assert.equal(scheduled.status, "SUCCEEDED");
    assert.equal(scheduled.trigger, "SCHEDULED");
    const report = await admin.get(base);
    assert.equal(report.status, 200);
    assert.ok(
      report.body.data.recentRuns.some(
        (r: any) => r.id === due.body.data.id && r.status === "SUCCEEDED",
      ),
    );
    assert.ok(
      report.body.data.recentRuns.some(
        (r: any) => r.id === failed.id && r.createdCount === null,
      ),
    );
    assert.ok(
      report.body.data.imports.receiptCount >= 0 &&
        report.body.data.imports.mappingCount >= 0,
    );
    assert.ok(!JSON.stringify(report.body).includes("confidential"));
    assert.ok(!JSON.stringify(report.body).includes("sourceContainer"));
  } finally {
    // Restore initial controls for other isolated integration suites.
    await set(
      Boolean(original.maintenancePaused),
      Boolean(original.reminderChecksEnabled),
      Boolean(original.articlePublicationEnabled),
    );
  }
});

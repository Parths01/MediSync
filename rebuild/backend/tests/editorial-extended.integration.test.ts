import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, execute, rows } from "../src/db/database.js";
import { publishDueArticles } from "../src/content/editorial-extended.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic test database required");
const app = createApp(),
  owner = request.agent(app),
  other = request.agent(app),
  ordinary = request.agent(app),
  admin = request.agent(app),
  doctor = request.agent(app),
  tag = randomUUID().slice(0, 8),
  pw = "synthetic-editorial-test!",
  origin = config.CLIENT_URL,
  api = "/api/v1";
let ownerId: number, articleId: number, reviewId: number;
const post = (client: typeof owner, path: string, b: unknown) =>
  client
    .post(api + path)
    .set("Origin", origin)
    .send(b);
const patch = (client: typeof owner, path: string, b: unknown) =>
  client
    .patch(api + path)
    .set("Origin", origin)
    .send(b);
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [i, client, demo] of [
    [1, owner, true],
    [2, other, true],
    [3, ordinary, false],
  ] as const) {
    const email = `editorial-${tag}-${i}@demo.invalid`;
    const r = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',?,UTC_TIMESTAMP())",
      [email, hash, "Synthetic editorial patient", demo],
    );
    if (i === 1) ownerId = r.insertId;
    assert.equal(
      (await post(client, "/auth/login", { email, password: pw })).status,
      200,
    );
  }
  assert.ok(process.env.DEMO_PASSWORD);
  for (const [client, role] of [
    [admin, "super_admin"],
    [doctor, "doctor"],
  ] as const)
    assert.equal(
      (
        await post(client, "/auth/login", {
          email: role + "@demo.invalid",
          password: process.env.DEMO_PASSWORD,
        })
      ).status,
      200,
    );
});
after(() => pool.end());
const article = {
  title: "Demo platform help exercise " + tag,
  summary: "Synthetic navigation workflow",
  body: "Use the demo workspace menu to inspect the sample workflow. Never enter real data.",
  category: "platform_help",
};
const future = () => new Date(Date.now() + 120000).toISOString();
test("reviewed draft schedule stays private, edit invalidates review, due publication is idempotent and owner library explicit", async () => {
  const a = await post(admin, "/admin/articles", article);
  assert.equal(a.status, 201);
  articleId = a.body.data.id;
  const path = "/admin/article-schedules/" + articleId;
  const getHash = async () => {
    const r = await admin.get(api + "/admin/articles");
    return r.body.data.find((x: any) => x.id === articleId)
      .contentHash as string;
  };
  const originalHash = await getHash();
  assert.equal(
    (
      await post(owner, path, {
        scheduledAt: future(),
        expectedContentHash: originalHash,
        confirmedPlatformOnly: true,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await post(admin, path, {
        scheduledAt: future(),
        expectedContentHash: originalHash,
        confirmedPlatformOnly: false,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await post(admin, path, {
        scheduledAt: future(),
        expectedContentHash: originalHash,
        confirmedPlatformOnly: true,
      })
    ).status,
    201,
  );
  assert.equal(
    (await request(app).get(api + "/articles/" + articleId)).status,
    404,
  );
  assert.equal(
    (
      await patch(owner, "/article-library/" + articleId, {
        action: "bookmark",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await patch(admin, "/admin/articles/" + articleId, {
        ...article,
        summary: "Synthetic edited navigation",
      })
    ).status,
    200,
  );
  const schedules = (await admin.get(api + "/admin/article-schedules")).body
    .data;
  assert.equal(
    schedules.find((x: any) => x.articleId === articleId).status,
    "CANCELLED",
  );
  assert.equal(
    (
      await post(admin, path, {
        scheduledAt: future(),
        expectedContentHash: originalHash,
        confirmedPlatformOnly: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await patch(admin, "/admin/articles/" + articleId + "/status", {
        status: "PUBLISHED",
        expectedContentHash: originalHash,
      })
    ).status,
    409,
  );
  const currentHash = await getHash();
  assert.notEqual(currentHash, originalHash);
  assert.equal(
    (
      await post(admin, path, {
        scheduledAt: future(),
        expectedContentHash: currentHash,
        confirmedPlatformOnly: true,
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await post(admin, "/admin/article-schedules/publish-due", {
        confirmedPlatformOnly: true,
      })
    ).body.data.publishedCount,
    0,
  );
  const due = await Promise.all([
    publishDueArticles(Date.now() + 180000),
    publishDueArticles(Date.now() + 180000),
  ]);
  assert.equal(
    due.reduce((n, x) => n + x.publishedCount, 0),
    1,
  );
  assert.equal(
    (await request(app).get(api + "/articles/" + articleId)).status,
    200,
  );
  assert.equal(
    (
      await patch(ordinary, "/article-library/" + articleId, {
        action: "bookmark",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await patch(owner, "/article-library/" + articleId, {
        action: "bookmark",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await patch(owner, "/article-library/" + articleId, {
        action: "mark_read",
      })
    ).status,
    200,
  );
  const mine = (await owner.get(api + "/article-library")).body.data.items;
  assert.equal(mine[0].articleId, articleId);
  assert.equal(mine[0].bookmarked, true);
  assert.ok(mine[0].readAt);
  assert.equal(
    (await other.get(api + "/article-library")).body.data.items.length,
    0,
  );
  assert.equal(
    (
      await patch(owner, "/article-library/" + articleId, {
        action: "unbookmark",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await patch(owner, "/article-library/" + articleId, {
        action: "clear_history",
      })
    ).status,
    200,
  );
  assert.equal(
    (await owner.get(api + "/article-library")).body.data.items.length,
    0,
  );
});
test("completed owner feedback edits reset moderation; replies and reports bind exact revision; public response hides outdated/withdrawn content", async () => {
  const [d] = await rows<{ id: number }>(
    pool,
    "SELECT d.id FROM doctors d JOIN users u ON u.id=d.user_id WHERE u.email='doctor@demo.invalid' AND d.is_demo=TRUE",
  );
  assert.ok(d);
  const start = new Date(Date.now() - 3 * 86400000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " "),
    end = new Date(Date.now() - 3 * 86400000 + 1800000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
  const slot = await execute(
    pool,
    "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at,enabled) VALUES(?,?,?,FALSE)",
    [d.id, start, end],
  );
  const appRow = await execute(
    pool,
    "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'online','Synthetic workflow review exercise','COMPLETED')",
    [ownerId, slot.insertId],
  );
  const r = await post(owner, "/reviews", {
    appointmentId: appRow.insertId,
    rating: 4,
    comment: "Synthetic administrative workflow feedback",
  });
  assert.equal(r.status, 201);
  reviewId = r.body.data.id;
  const mod = "/admin/reviews/" + reviewId + "/status",
    edit = "/review-tools/" + reviewId + "/edit",
    reply = "/review-tools/" + reviewId + "/reply",
    report = "/review-tools/" + reviewId + "/report";
  assert.equal(
    (await patch(admin, mod, { status: "PUBLISHED", revision: 1 })).status,
    200,
  );
  assert.equal(
    (
      await patch(other, edit, {
        rating: 3,
        comment: "Synthetic wrong owner",
        revision: 1,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await post(doctor, reply, {
        revision: 1,
        expectedReplyVersion: 0,
        replyText: "Synthetic provider administrative reply",
        confirmedPlatformOnly: true,
      })
    ).status,
    201,
  );
  const publicRow = async () => {
    const result = await request(app).get(api + "/reviews");
    return result.body.data.find((x: any) => x.id === reviewId);
  };
  assert.equal((await publicRow()).providerReply, null);
  assert.equal(
    (
      await patch(admin, "/review-tools/admin/replies/" + reviewId, {
        revision: 1,
        replyVersion: 1,
        status: "PUBLISHED",
        confirmedPlatformOnly: true,
      })
    ).status,
    200,
  );
  assert.equal(
    (await publicRow()).providerReply,
    "Synthetic provider administrative reply",
  );
  assert.equal(
    (await post(owner, report, { revision: 1, reason: "other" })).status,
    409,
  );
  const f = await post(other, report, { revision: 1, reason: "other" });
  assert.equal(f.status, 201);
  assert.equal(
    (await post(other, report, { revision: 1, reason: "other" })).status,
    409,
  );
  const updated = await patch(owner, edit, {
    revision: 1,
    rating: 5,
    comment: "Synthetic updated workflow feedback",
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.revision, 2);
  assert.equal(await publicRow(), undefined);
  assert.equal(
    (await patch(admin, mod, { status: "PUBLISHED", revision: 1 })).status,
    409,
  );
  assert.equal(
    (await patch(admin, mod, { status: "PUBLISHED", revision: 2 })).status,
    200,
  );
  assert.equal((await publicRow()).providerReply, null);
  const oldReport = await patch(
    admin,
    "/review-tools/admin/reports/" + f.body.data.id,
    { action: "hide" },
  );
  assert.equal(oldReport.status, 200);
  assert.equal(oldReport.body.data.resolution, "OBSOLETE");
  assert.equal(
    (
      await post(doctor, reply, {
        revision: 1,
        expectedReplyVersion: 1,
        replyText: "Synthetic stale reply",
        confirmedPlatformOnly: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await post(doctor, reply, {
        revision: 2,
        expectedReplyVersion: 0,
        replyText: "Synthetic new administrative reply",
        confirmedPlatformOnly: true,
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await post(doctor, reply, {
        revision: 2,
        expectedReplyVersion: 1,
        replyText: "Synthetic edited reply",
        confirmedPlatformOnly: true,
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await patch(admin, "/review-tools/admin/replies/" + reviewId, {
        revision: 2,
        replyVersion: 1,
        status: "PUBLISHED",
        confirmedPlatformOnly: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await patch(admin, "/review-tools/admin/replies/" + reviewId, {
        revision: 2,
        replyVersion: 2,
        status: "PUBLISHED",
        confirmedPlatformOnly: true,
      })
    ).status,
    200,
  );
  const row = await publicRow();
  assert.equal(row.providerReply, "Synthetic edited reply");
  assert.equal(row.revision, 2);
  assert.equal(row.patientId, undefined);
  assert.equal(row.appointmentId, undefined);
  const currentReport = await post(other, report, {
    revision: 2,
    reason: "private_identifiers",
  });
  assert.equal(currentReport.status, 201);
  const hidden = await patch(
    admin,
    "/review-tools/admin/reports/" + currentReport.body.data.id,
    { action: "hide" },
  );
  assert.equal(hidden.status, 200);
  assert.equal(hidden.body.data.resolution, "HIDDEN");
  assert.equal(await publicRow(), undefined);
  assert.equal(
    (
      await patch(owner, edit, {
        revision: 2,
        rating: 3,
        comment: "Synthetic revised after moderation",
      })
    ).status,
    200,
  );
  assert.equal(
    (await patch(owner, "/reviews/" + reviewId + "/withdraw", {})).status,
    200,
  );
  assert.equal(
    (
      await patch(owner, edit, {
        revision: 3,
        rating: 3,
        comment: "Synthetic cannot revive",
      })
    ).status,
    409,
  );
});

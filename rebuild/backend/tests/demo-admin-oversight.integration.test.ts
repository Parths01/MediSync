import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config.js";
import { pool, execute, rows } from "../src/database.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Explicit synthetic isolated test required");
const app = createApp(),
  base = "/api/v1/admin/demo-oversight",
  origin = config.CLIENT_URL,
  password = "fictional-governance-test-only!";
const admin = request.agent(app),
  patient = request.agent(app),
  worker = request.agent(app),
  otherWorker = request.agent(app);
const tag = randomUUID().slice(0, 8);
let adminId: number,
  patientId: number,
  workerId: number,
  otherWorkerId: number,
  realId: number,
  org: number,
  realOrg: number;
async function account(
  role: string,
  actor: typeof admin | null,
  marker: string,
  demo = true,
) {
  const email = `oversight-${tag}-${marker}@demo.invalid`;
  const id = (
    await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP())",
      [
        email,
        await bcrypt.hash(password, 10),
        "Demo oversight regression",
        role,
        demo,
      ],
    )
  ).insertId;
  if (actor)
    assert.equal(
      (
        await actor
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password })
      ).status,
      200,
    );
  return id;
}
before(async () => {
  adminId = await account("super_admin", admin, "admin");
  patientId = await account("patient", patient, "owner");
  workerId = await account("pharmacist", worker, "worker");
  otherWorkerId = await account("pharmacist", otherWorker, "other");
  realId = await account("patient", null, "nondemo", false);
  org = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,verified,is_demo) VALUES(?,'pharmacy','Pune',FALSE,TRUE)",
      ["Demo governance " + tag],
    )
  ).insertId;
  realOrg = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,verified,is_demo) VALUES(?,'pharmacy','Pune',FALSE,FALSE)",
      ["Fixture non-demo " + tag],
    )
  ).insertId;
});
after(async () => {
  await pool.end();
});
const body = (revision: number) => ({
  expectedRevision: revision,
  reason: "TRAINING_REVIEW",
  confirmedTraining: true,
});
const patch = (path: string, data: object) =>
  admin
    .patch(base + path)
    .set("Origin", origin)
    .send(data);
test("synthetic redacted account oversight, active-work blocker, revision conflict and stale session revocation", async () => {
  const list = await admin
    .get(base + "/accounts")
    .query({ q: String(patientId) });
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.data.items, [
    {
      id: patientId,
      role: "patient",
      active: true,
      revision: 0,
      membershipCount: 0,
    },
  ]);
  assert.equal((await patient.get(base + "/accounts")).status, 403);
  assert.deepEqual(
    (await admin.get(base + "/accounts").query({ q: String(realId) })).body.data
      .items,
    [],
  );
  assert.equal(
    (
      await patch("/accounts/" + realId + "/status", {
        ...body(0),
        active: false,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await patch("/accounts/" + adminId + "/status", {
        ...body(0),
        active: false,
      })
    ).status,
    403,
  );
  const ticket = (
    await execute(
      pool,
      "INSERT INTO support_tickets(user_id,subject,message,status) VALUES(?,'Demo block','Demo private text','OPEN')",
      [patientId],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO support_demo_scope(ticket_id,is_demo) VALUES(?,TRUE)",
    [ticket],
  );
  assert.equal(
    (
      await patch("/accounts/" + patientId + "/status", {
        ...body(0),
        active: false,
      })
    ).status,
    409,
  );
  await execute(
    pool,
    "UPDATE support_tickets SET status='RESOLVED' WHERE id=?",
    [ticket],
  );
  await execute(
    pool,
    "INSERT INTO demo_realtime_notification_preferences(user_id,enabled) VALUES(?,TRUE)",
    [patientId],
  );
  const family = (
    await execute(
      pool,
      "INSERT INTO family_profiles(owner_id,name,relationship,age_band) VALUES(?,'Demo family','partner','adult')",
      [patientId],
    )
  ).insertId;
  const delegate = await account("patient", null, "delegate");
  await execute(
    pool,
    "INSERT INTO demo_family_grants(family_id,delegate_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY))",
    [family, delegate],
  );
  const privateTicket = (
    await execute(
      pool,
      "INSERT INTO support_tickets(user_id,subject,message,status) VALUES(?,'Demo owner private','Demo owner private text','OPEN')",
      [patientId],
    )
  ).insertId;
  const suspended = await Promise.all([
    patch("/accounts/" + patientId + "/status", { ...body(0), active: false }),
    patch("/accounts/" + patientId + "/status", { ...body(0), active: false }),
  ]);
  assert.deepEqual(suspended.map((x) => x.status).sort(), [200, 409]);
  const [state] = await rows<{
    isActive: number;
    enabled: number;
    activeGrants: number;
    activeSessions: number;
  }>(
    pool,
    "SELECT u.is_active AS isActive,n.enabled,(SELECT COUNT(*) FROM demo_family_grants g WHERE g.family_id=? AND g.revoked_at IS NULL) AS activeGrants,(SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id AND s.revoked_at IS NULL) AS activeSessions FROM users u JOIN demo_realtime_notification_preferences n ON n.user_id=u.id WHERE u.id=?",
    [family, patientId],
  );
  assert.equal(Number(state?.isActive), 0);
  assert.equal(Number(state?.enabled), 0);
  assert.equal(Number(state?.activeGrants), 0);
  assert.equal(Number(state?.activeSessions), 0);
  assert.equal((await patient.get("/api/v1/auth/me")).status, 401);
  assert.equal(
    (
      await patch("/accounts/" + patientId + "/status", {
        ...body(0),
        active: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await patch("/accounts/" + patientId + "/status", {
        ...body(1),
        active: true,
      })
    ).status,
    200,
  );
  assert.equal((await patient.get("/api/v1/auth/me")).status, 401);
  const [preserved] = await rows<{ status: string }>(
    pool,
    "SELECT status FROM support_tickets WHERE id=?",
    [privateTicket],
  );
  assert.equal(preserved?.status, "OPEN");
  const history = await admin.get(base + "/accounts/" + patientId + "/history");
  assert.equal(history.status, 200);
  assert.deepEqual(
    history.body.data.map((x: { action: string }) => x.action),
    ["REACTIVATED", "SUSPENDED"],
  );
  assert.ok(
    history.body.data.every(
      (x: { actorId: number }) => Number(x.actorId) === adminId,
    ),
  );
  const inactive = await account("patient", null, "inactive");
  await execute(pool, "UPDATE users SET is_active=FALSE WHERE id=?", [
    inactive,
  ]);
  assert.equal(
    (
      await patch("/accounts/" + inactive + "/status", {
        ...body(0),
        active: true,
      })
    ).status,
    409,
  );
});
test("organization review not licensing, compatible membership only, actual active request/last member protection", async () => {
  assert.equal(
    (
      await patch("/organizations/" + realOrg + "/review", {
        ...body(0),
        reviewStatus: "REVIEWED",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await patch("/organizations/" + org + "/members/" + patientId, {
        ...body(0),
        member: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await patch("/organizations/" + org + "/members/" + workerId, {
        ...body(0),
        member: true,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await patch("/organizations/" + org + "/members/" + workerId, {
        ...body(1),
        member: false,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await patch("/organizations/" + org + "/members/" + otherWorkerId, {
        ...body(1),
        member: true,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await patch("/organizations/" + org + "/review", {
        ...body(2),
        reviewStatus: "REVIEWED",
      })
    ).status,
    200,
  );
  const list = await admin
    .get(base + "/organizations")
    .query({ q: String(org) });
  assert.deepEqual(list.body.data.items, [
    {
      id: org,
      type: "pharmacy",
      verified: false,
      revision: 3,
      reviewStatus: "REVIEWED",
      membershipCount: 2,
    },
  ]);
  const medicine = (
    await execute(
      pool,
      "INSERT INTO medicines(name,category,prescription_required,is_demo) VALUES(?,'training',FALSE,TRUE)",
      ["Demo oversight medicine " + tag],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO pharmacy_catalog(pharmacy_id,medicine_id) VALUES(?,?)",
    [org, medicine],
  );
  const req = (
    await execute(
      pool,
      "INSERT INTO pharmacy_requests(patient_id,pharmacy_id,medicine_id,quantity,status) VALUES(?,?,?,1,'REQUESTED')",
      [patientId, org, medicine],
    )
  ).insertId;
  assert.equal(
    (
      await patch("/organizations/" + org + "/members/" + workerId, {
        ...body(3),
        member: false,
      })
    ).status,
    409,
  );
  await execute(
    pool,
    "UPDATE pharmacy_requests SET status='CANCELLED' WHERE id=?",
    [req],
  );
  assert.equal(
    (
      await patch("/organizations/" + org + "/members/" + workerId, {
        ...body(3),
        member: false,
      })
    ).status,
    200,
  );
  assert.equal((await worker.get("/api/v1/auth/me")).status, 401);
  const members = await admin.get(base + "/organizations/" + org + "/members");
  assert.deepEqual(members.body.data, [
    { id: otherWorkerId, role: "pharmacist", active: true },
  ]);
  const history = await admin.get(base + "/organizations/" + org + "/history");
  assert.deepEqual(
    history.body.data.map((x: { action: string }) => x.action),
    ["MEMBER_REMOVED", "REVIEWED", "MEMBER_ADDED", "MEMBER_ADDED"],
  );
  assert.equal(
    (
      await patch("/organizations/" + org + "/members/" + otherWorkerId, {
        ...body(4),
        member: false,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await patch("/organizations/" + org + "/review", {
        ...body(3),
        reviewStatus: "NEEDS_CHANGES",
      })
    ).status,
    409,
  );
});
test("suspended provider rejects new consent; reactivation does not restore previously revoked consent", async () => {
  const owner = request.agent(app);
  const ownerId = await account("patient", owner, "consent-owner");
  const providerId = await account("doctor", null, "consent-provider");
  const [specialty] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties ORDER BY id LIMIT 1",
  );
  assert.ok(specialty);
  const doctorId = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,specialty_id,city,is_demo) VALUES(?,?,'Pune',TRUE)",
      [providerId, specialty.id],
    )
  ).insertId;
  const grant = () =>
    owner
      .post("/api/v1/consents")
      .set("Origin", origin)
      .send({
        doctorId,
        scope: "medical_records",
        expiresAt: new Date(Date.now() + 86400000)
          .toISOString()
          .slice(0, 19)
          .replace("T", " "),
      });
  const first = await grant();
  assert.equal(first.status, 201);
  const oldId = Number(first.body.data.id);
  assert.equal(
    (
      await patch("/accounts/" + providerId + "/status", {
        ...body(0),
        active: false,
      })
    ).status,
    200,
  );
  assert.ok([403, 404].includes((await grant()).status));
  const active = async () =>
    Number(
      (
        await rows<{ n: number }>(
          pool,
          "SELECT COUNT(*) AS n FROM consent_records WHERE patient_id=? AND grantee_id=? AND revoked_at IS NULL",
          [ownerId, providerId],
        )
      )[0]?.n,
    );
  assert.equal(await active(), 0);
  assert.equal(
    (
      await patch("/accounts/" + providerId + "/status", {
        ...body(1),
        active: true,
      })
    ).status,
    200,
  );
  assert.equal(await active(), 0);
  const second = await grant();
  assert.equal(second.status, 201);
  assert.notEqual(Number(second.body.data.id), oldId);
  assert.equal(await active(), 1);
  const [old] = await rows<{ revoked: number }>(
    pool,
    "SELECT revoked_at IS NOT NULL AS revoked FROM consent_records WHERE id=?",
    [oldId],
  );
  assert.equal(Number(old?.revoked), 1);
});

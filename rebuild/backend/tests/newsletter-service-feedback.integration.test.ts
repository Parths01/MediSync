import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
import { todayIST } from "../src/patients/patient-extended.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic test DB only");
const app = createApp(),
  owner = request.agent(app),
  other = request.agent(app),
  admin = request.agent(app),
  provider = request.agent(app),
  outsider = request.agent(app);
const origin = config.CLIENT_URL,
  tag = randomUUID().slice(0, 8),
  pw = "fictional-service-feedback-only!";
const base = "/api/v1/demo-service-feedback",
  newsletter = "/api/v1/demo-newsletter";
let uid: number,
  otherId: number,
  pharmId: number,
  labId: number,
  bedId: number,
  pharmacyReq: number,
  labReq: number,
  intakeReq: number;
const post = (a: typeof owner, p: string, b: unknown) =>
  a.post(p).set("Origin", origin).send(b);
const patch = (a: typeof owner, p: string, b: unknown) =>
  a.patch(p).set("Origin", origin).send(b);
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [n, a, role] of [
    [1, owner, "patient"],
    [2, other, "patient"],
    [3, provider, "pharmacist"],
    [4, outsider, "pharmacist"],
  ] as const) {
    const email = "feedback-" + tag + "-" + n + "@demo.invalid";
    const u = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, hash, "Demo feedback account " + n, role],
    );
    if (n === 1) uid = u.insertId;
    if (n === 2) otherId = u.insertId;
    if (n === 3) pharmId = u.insertId;
    assert.equal(
      (await post(a, "/api/v1/auth/login", { email, password: pw })).status,
      200,
    );
  }
  const [p] = await rows<{ org: number; item: number }>(
    pool,
    "SELECT c.pharmacy_id AS org,c.medicine_id AS item FROM pharmacy_catalog c JOIN medicines m ON m.id=c.medicine_id AND m.is_demo=TRUE JOIN organizations o ON o.id=c.pharmacy_id AND o.is_demo=TRUE ORDER BY c.pharmacy_id LIMIT 1",
  );
  const [l] = await rows<{ org: number; item: number }>(
    pool,
    "SELECT c.lab_id AS org,c.test_id AS item FROM lab_catalog c JOIN lab_tests t ON t.id=c.test_id AND t.is_demo=TRUE JOIN organizations o ON o.id=c.lab_id AND o.is_demo=TRUE ORDER BY c.lab_id LIMIT 1",
  );
  const [b] = await rows<{ org: number; bed: number }>(
    pool,
    "SELECT w.hospital_id AS org,b.id AS bed FROM hospital_beds b JOIN hospital_wards w ON w.id=b.ward_id JOIN organizations o ON o.id=w.hospital_id AND o.is_demo=TRUE ORDER BY b.id LIMIT 1",
  );
  assert.ok(p && l && b);
  labId = l.org;
  bedId = b.bed;
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
    [p.org, pharmId],
  );
  pharmacyReq = (
    await execute(
      pool,
      "INSERT INTO pharmacy_requests(patient_id,pharmacy_id,medicine_id,quantity,status) VALUES(?,?,?,?, 'REVIEWED')",
      [uid, p.org, p.item, 1],
    )
  ).insertId;
  labReq = (
    await execute(
      pool,
      "INSERT INTO lab_requests(patient_id,lab_id,test_id,requested_date,status) VALUES(?,?,?,?,'REVIEWED')",
      [uid, labId, l.item, todayIST()],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO demo_lab_samples(request_id,sample_reference,stage) VALUES(?,?,'COMPLETED')",
    [labReq, "DEMO-FB-" + tag],
  );
  intakeReq = (
    await execute(
      pool,
      "INSERT INTO hospital_intake_requests(patient_id,hospital_id,bed_id,requested_date,notes,status) VALUES(?,?,?,?,?,'RELEASED')",
      [uid, b.org, bedId, todayIST(), "Fictional training only"],
    )
  ).insertId;
  assert.equal(
    (
      await post(admin, "/api/v1/auth/login", {
        email: "super_admin@demo.invalid",
        password: process.env.DEMO_PASSWORD,
      })
    ).status,
    200,
  );
});
after(async () => {
  await pool.end();
});
test("newsletter explicit own consent, idempotent revoke and no mail endpoint", async () => {
  assert.equal((await owner.get(newsletter)).body.data.subscribed, false);
  assert.equal(
    (
      await patch(owner, newsletter, {
        subscribed: true,
        confirmedFictional: false,
      })
    ).status,
    400,
  );
  const a = await patch(owner, newsletter, {
    subscribed: true,
    confirmedFictional: true,
  });
  assert.equal(a.status, 200);
  assert.equal(a.body.data.subscribed, true);
  assert.ok(a.body.data.consentedAt);
  assert.equal(
    (
      await patch(owner, newsletter, {
        subscribed: true,
        confirmedFictional: true,
      })
    ).body.data.consentedAt,
    a.body.data.consentedAt,
  );
  assert.equal((await other.get(newsletter)).body.data.subscribed, false);
  const b = await patch(owner, newsletter, {
    subscribed: false,
    confirmedFictional: true,
  });
  assert.equal(b.body.data.subscribed, false);
  assert.ok(b.body.data.unsubscribedAt);
  assert.equal(
    (await owner.get(newsletter)).body.data.unsubscribedAt,
    b.body.data.unsubscribedAt,
  );
});
test("structured fictional article exact hash includes reviewed blocks and only local references", async () => {
  const document =
    "MEDISYNC_HELP_V1\n" +
    JSON.stringify({
      blocks: [
        { kind: "heading", text: "Local guide" },
        { kind: "paragraph", text: "Original fictional workflow help" },
        { kind: "list", items: ["Use a fictional account"] },
      ],
      references: ["/help", "/doctors"],
    });
  const path = "/api/v1/admin/articles";
  const val = {
    title: "Demo structured editorial exercise " + tag,
    summary: "Local platform navigation only",
    body: document,
    category: "platform_help",
  };
  const a = await post(admin, path, {
    ...val,
    body: document.replace("/doctors", "https://example.com"),
  });
  assert.equal(a.status, 400);
  const created = await post(admin, path, val);
  assert.equal(created.status, 201);
  const rid = created.body.data.id;
  const original = (await admin.get(path)).body.data.find(
    (x: { id: number }) => x.id === rid,
  );
  assert.ok(original.contentHash);
  assert.equal(
    (
      await patch(admin, path + "/" + rid, {
        ...val,
        body: document.replace("Local guide", "Revised local guide"),
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await patch(admin, path + "/" + rid + "/status", {
        status: "PUBLISHED",
        expectedContentHash: original.contentHash,
      })
    ).status,
    409,
  );
  const current = (await admin.get(path)).body.data.find(
    (x: { id: number }) => x.id === rid,
  );
  assert.equal(
    (
      await patch(admin, path + "/" + rid + "/status", {
        status: "PUBLISHED",
        expectedContentHash: current.contentHash,
      })
    ).status,
    200,
  );
  const final = (await admin.get(path)).body.data.find(
    (x: { id: number }) => x.id === rid,
  );
  assert.equal(final.reviewedContentHash, current.contentHash);
  assert.equal(final.reviewMethod, "MANUAL");
  assert.ok(final.reviewedAt);
  const published = await appGet("/api/v1/articles/" + rid);
  assert.equal(published.status, 200);
  assert.match(published.body.data.body, /Revised local guide/);
});
const appGet = (p: string) => request(app).get(p);
test("all three real synthetic linked workflow feedback types, revision moderation and scoped reply", async () => {
  const list = await owner.get(base);
  assert.equal(list.status, 200);
  assert.ok(list.body.data.eligible.length >= 3);
  const make = (kind: string, serviceId: number) => ({
    kind,
    serviceId,
    rating: 4,
    comment: "STATUS_CLEAR",
    confirmedTraining: true,
  });
  assert.equal(
    (await post(other, base, make("pharmacy", pharmacyReq))).status,
    404,
  );
  const created = await Promise.all([
    post(owner, base, make("pharmacy", pharmacyReq)),
    post(owner, base, make("pharmacy", pharmacyReq)),
  ]);
  assert.deepEqual(created.map((x) => x.status).sort(), [201, 409]);
  const a = created.find((x) => x.status === 201)!.body.data.id;
  const l = await post(owner, base, make("lab", labReq));
  assert.equal(l.status, 201);
  const h = await post(owner, base, make("hospital", intakeReq));
  assert.equal(h.status, 201);
  assert.equal(
    (await appGet(base + "/public")).body.data.some(
      (x: { id: number }) => x.id === a,
    ),
    false,
  );
  assert.equal(
    (
      await patch(owner, base + "/reviews/" + a, {
        rating: 5,
        comment: "REQUEST_CLEAR",
        expectedRevision: 1,
        confirmedTraining: true,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await patch(admin, base + "/admin/reviews/" + a, {
        expectedRevision: 1,
        status: "PUBLISHED",
      })
    ).status,
    409,
  );
  for (const [rid, revision] of [
    [a, 2],
    [l.body.data.id, 1],
    [h.body.data.id, 1],
  ])
    assert.equal(
      (
        await patch(admin, base + "/admin/reviews/" + rid, {
          expectedRevision: revision,
          status: "PUBLISHED",
        })
      ).status,
      200,
    );
  const publicly = await appGet(base + "/public");
  const exact = publicly.body.data.find((x: { id: number }) => x.id === a);
  assert.ok(exact);
  assert.equal(exact.rating, 5);
  assert.equal("serviceId" in exact, false);
  assert.equal("patientId" in exact, false);
  assert.equal(
    (
      await post(outsider, base + "/reviews/" + a + "/reply", {
        expectedRevision: 2,
        comment: "THANK_YOU",
        confirmedTraining: true,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await post(provider, base + "/reviews/" + a + "/reply", {
        expectedRevision: 2,
        comment: "THANK_YOU",
        confirmedTraining: true,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await post(provider, base + "/reviews/" + a + "/reply", {
        expectedRevision: 2,
        comment: "WORKFLOW_NOTED",
        confirmedTraining: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await patch(admin, base + "/admin/reviews/" + a + "/reply", {
        expectedRevision: 2,
        status: "PUBLISHED",
      })
    ).status,
    200,
  );
  assert.equal(
    (await appGet(base + "/public")).body.data.find(
      (x: { id: number }) => x.id === a,
    ).providerReply,
    "THANK_YOU",
  );
  await execute(pool, "UPDATE users SET role='patient' WHERE id=?", [pharmId]);
  try {
    assert.equal(
      (await appGet(base + "/public")).body.data.find(
        (x: { id: number }) => x.id === a,
      ).providerReply,
      null,
    );
  } finally {
    await execute(pool, "UPDATE users SET role='pharmacist' WHERE id=?", [
      pharmId,
    ]);
  }
  const report = await post(other, base + "/reviews/" + a + "/report", {
    expectedRevision: 2,
    reason: "INACCURATE",
  });
  assert.equal(report.status, 201);
  assert.equal(
    (
      await patch(admin, base + "/admin/reports/" + report.body.data.id, {
        action: "hide",
      })
    ).body.data.status,
    "HIDDEN",
  );
  assert.equal(
    (await appGet(base + "/public")).body.data.some(
      (x: { id: number }) => x.id === a,
    ),
    false,
  );
  assert.equal(
    (
      await post(owner, base + "/reviews/" + l.body.data.id + "/withdraw", {
        expectedRevision: 1,
      })
    ).status,
    200,
  );
  assert.equal(
    (await appGet(base + "/public")).body.data.some(
      (x: { id: number }) => x.id === l.body.data.id,
    ),
    false,
  );
  assert.notEqual(uid, otherId);
});

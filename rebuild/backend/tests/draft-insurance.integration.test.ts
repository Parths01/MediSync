import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { PDFDocument } from "pdf-lib";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic test only");
const app = createApp(),
  p = request.agent(app),
  other = request.agent(app),
  d = request.agent(app),
  insurer = request.agent(app),
  origin = config.CLIENT_URL,
  base = "/api/v1";
before(async () => {
  for (const [a, email] of [
    [p, "patient@demo.invalid"],
    [other, "verification_patient@demo.invalid"],
    [d, "doctor@demo.invalid"],
    [insurer, "insurance_manager@demo.invalid"],
  ] as const) {
    assert.equal(
      (
        await a
          .post(base + "/auth/login")
          .set("Origin", origin)
          .send({ email, password: process.env.DEMO_PASSWORD })
      ).status,
      200,
    );
  }
});
after(() => pool.end());
const day = (offset = 0) =>
  new Date(Date.now() + 5.5 * 3600000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
function binary(
  r: NodeJS.ReadableStream,
  cb: (e: Error | null, body?: Buffer) => void,
) {
  const parts: Buffer[] = [];
  r.on("data", (c) => parts.push(Buffer.from(c)));
  r.on("end", () => cb(null, Buffer.concat(parts)));
  r.on("error", cb);
}
test("owner and author educational draft versions, exact share revision and metadata PDF", async () => {
  const [u] = await rows<{ id: number }>(
      pool,
      "SELECT id FROM users WHERE email='patient@demo.invalid'",
    ),
    [dr] = await rows<{ id: number }>(
      pool,
      "SELECT d.id FROM doctors d JOIN users u ON u.id=d.user_id WHERE u.email='doctor@demo.invalid'",
    );
  assert.ok(u && dr);
  const sl = await execute(
    pool,
    "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 76 DAY),DATE_ADD(UTC_TIMESTAMP(),INTERVAL 76 DAY)+INTERVAL 30 MINUTE)",
    [dr.id],
  );
  const a = await execute(
    pool,
    "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','Demo draft review','IN_PROGRESS')",
    [u.id, sl.insertId],
  );
  const aid = a.insertId;
  for (const kind of ["consultation", "prescription"] as const) {
    const path =
      base +
      (kind === "consultation"
        ? "/consultation-notes/"
        : "/prescription-drafts/") +
      aid;
    const created = await d
      .post(path)
      .set("Origin", origin)
      .send(
        kind === "consultation"
          ? {
              title: "Demo workflow draft",
              summary: "Demo initial administrative summary",
            }
          : {
              label: "Demo workflow draft",
              demoItem: "Demo fictional item",
              instructions: "Demo initial educational text",
            },
      );
    assert.equal(created.status, 201);
    const did = created.body.data.id,
      h = base + "/demo-draft-history/" + kind + "/" + aid + "/" + did;
    assert.equal((await p.get(h)).status, 404);
    assert.equal((await other.get(h)).status, 404);
    const old = await d.get(h);
    assert.equal(old.body.data.currentRevision, 1);
    const updated = {
      expectedRevision: 1,
      label: "Demo revised workflow",
      text: "Demo revised administrative text",
      ...(kind === "prescription"
        ? { demoItem: "Demo revised fictional item" }
        : {}),
    };
    const edit = await d.patch(h).set("Origin", origin).send(updated);
    assert.equal(edit.status, 200);
    assert.equal(edit.body.data.currentRevision, 2);
    assert.equal(edit.body.data.versions.length, 2);
    assert.equal(
      (await d.patch(h).set("Origin", origin).send(updated)).status,
      409,
    );
    assert.equal(
      (
        await d
          .patch(path + "/" + did + "/share")
          .set("Origin", origin)
          .send({ expectedRevision: 1 })
      ).status,
      409,
    );
    assert.equal(
      (
        await d
          .patch(path + "/" + did + "/share")
          .set("Origin", origin)
          .send({ expectedRevision: 2 })
      ).status,
      200,
    );
    const shared = await p.get(h);
    assert.equal(shared.body.data.currentRevision, 2);
    assert.equal(shared.body.data.versions.length, 1);
    assert.equal(shared.body.data.versions[0].label, updated.label);
    assert.equal((await other.get(h + "/statement.pdf")).status, 404);
    assert.equal(
      (
        await d
          .patch(h)
          .set("Origin", origin)
          .send({ ...updated, expectedRevision: 2 })
      ).status,
      409,
    );
    const pdf = await p
      .get(h + "/statement.pdf")
      .buffer(true)
      .parse(binary as never);
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers["cache-control"], /no-store/);
    assert.equal((await PDFDocument.load(pdf.body)).getPageCount(), 1);
  }
  const path = base + "/consultation-notes/" + aid;
  const created = await d
    .post(path)
    .set("Origin", origin)
    .send({ title: "Demo race draft", summary: "Demo original training text" });
  assert.equal(created.status, 201);
  const rid = created.body.data.id;
  const h = base + "/demo-draft-history/consultation/" + aid + "/" + rid;
  const concurrent = await Promise.all([
    d.patch(h).set("Origin", origin).send({
      expectedRevision: 1,
      label: "Demo revised race",
      text: "Demo revised training text",
    }),
    d
      .patch(path + "/" + rid + "/share")
      .set("Origin", origin)
      .send({ expectedRevision: 1 }),
  ]);
  assert.deepEqual(concurrent.map((x) => x.status).sort(), [200, 409]);
  const current = await d.get(h);
  if (concurrent[0]!.status === 200) {
    assert.equal(current.body.data.status, "DRAFT");
    assert.equal(current.body.data.currentRevision, 2);
    assert.equal((await p.get(h)).status, 404);
  } else {
    assert.equal(current.body.data.status, "SHARED");
    assert.equal(current.body.data.currentRevision, 1);
  }
});
test("fictional policy period, owner-only tracking, scoped administrative claim states, archive and IDOR", async () => {
  const providers = await p.get(base + "/insurers");
  const org = providers.body.data.find(
    (x: { name: string; isDemo: boolean }) =>
      x.isDemo && x.name === "Demo Assurance",
  );
  assert.ok(org);
  const policies = base + "/insurance-policies",
    claims = base + "/insurance-claims";
  const period = {
    validFrom: day(-1),
    validTo: day(90),
    renewalReminderDate: day(80),
  };
  assert.equal(
    (
      await p
        .post(policies)
        .set("Origin", origin)
        .send({ ...period, insurerId: org.id, renewalReminderDate: day(100) })
    ).status,
    400,
  );
  const saved = await p
    .post(policies)
    .set("Origin", origin)
    .send({ ...period, insurerId: org.id });
  assert.equal(saved.status, 201);
  const pid = saved.body.data.id;
  assert.match(saved.body.data.reference, /^DEMO-POLICY-[A-F0-9]{24}$/);
  assert.equal(saved.body.data.validity, "ACTIVE");
  assert.equal(
    (
      await other
        .patch(policies + "/" + pid)
        .set("Origin", origin)
        .send(period)
    ).status,
    404,
  );
  assert.equal((await insurer.get(policies)).status, 403);
  assert.equal(
    (
      await p
        .patch(policies + "/" + pid)
        .set("Origin", origin)
        .send({ ...period, renewalReminderDate: day(70) })
    ).body.data.renewalReminderDate,
    day(70),
  );
  const claim = await p
    .post(claims)
    .set("Origin", origin)
    .send({ policyId: pid, scenario: "document_check", confirmTraining: true });
  assert.equal(claim.status, 201);
  const cid = claim.body.data.id;
  assert.match(claim.body.data.reference, /^DEMO-CLAIM-[A-F0-9]{24}$/);
  assert.equal(
    (await p.delete(policies + "/" + pid).set("Origin", origin)).status,
    409,
  );
  assert.equal(
    (
      await other
        .patch(claims + "/" + cid + "/status")
        .set("Origin", origin)
        .send({ status: "CANCELLED" })
    ).status,
    404,
  );
  assert.equal(
    (
      await p
        .patch(claims + "/" + cid + "/status")
        .set("Origin", origin)
        .send({ status: "REVIEWED" })
    ).status,
    409,
  );
  assert.equal(
    (
      await insurer
        .patch(claims + "/" + cid + "/status")
        .set("Origin", origin)
        .send({ status: "NEEDS_INFORMATION" })
    ).status,
    200,
  );
  assert.equal(
    (
      await insurer
        .patch(claims + "/" + cid + "/status")
        .set("Origin", origin)
        .send({ status: "REVIEWED" })
    ).status,
    200,
  );
  assert.equal(
    (await p.delete(policies + "/" + pid).set("Origin", origin)).status,
    200,
  );
  const pl = await p.get(
    base + "/demo-owner-lists?kind=policies&status=ARCHIVED&q=Fictional",
  );
  assert.equal(pl.status, 200);
  assert.ok(pl.body.data.items.some((x: { id: number }) => x.id === pid));
  const cl = await p.get(base + "/demo-owner-lists?kind=claims");
  assert.equal(cl.status, 200);
  assert.ok(cl.body.data.items.some((x: { id: number }) => x.id === cid));
  assert.deepEqual(Object.keys(cl.body.data.items[0]).sort(), [
    "id",
    "observedAt",
    "status",
    "title",
  ]);
  assert.ok(
    !(
      await other.get(base + "/demo-owner-lists?kind=claims")
    ).body.data.items.some((x: { id: number }) => x.id === cid),
  );
  assert.equal(
    (await insurer.get(base + "/demo-owner-lists?kind=policies")).status,
    403,
  );

  assert.equal(
    (await p.get(policies)).body.data.find((r: { id: number }) => r.id === pid)
      .status,
    "ARCHIVED",
  );
  assert.equal(
    (
      await p.post(claims).set("Origin", origin).send({
        policyId: pid,
        scenario: "document_check",
        confirmTraining: true,
      })
    ).status,
    409,
  );
  assert.ok(
    !(await other.get(claims)).body.data.some(
      (r: { id: number }) => r.id === cid,
    ),
  );
  const own = request.agent(app),
    email = `policy-owner-${randomUUID()}@demo.invalid`,
    pw = "Synthetic-policy-fixture!";
  await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',TRUE,UTC_TIMESTAMP())",
    [email, await bcrypt.hash(pw, 10), "Demo policy owner"],
  );
  assert.equal(
    (
      await own
        .post(base + "/auth/login")
        .set("Origin", origin)
        .send({ email, password: pw })
    ).status,
    200,
  );
  const policy2 = await own
    .post(policies)
    .set("Origin", origin)
    .send({ ...period, insurerId: org.id });
  assert.equal(policy2.status, 201);
  const c2 = await own.post(claims).set("Origin", origin).send({
    policyId: policy2.body.data.id,
    scenario: "status_training",
    confirmTraining: true,
  });
  assert.equal(c2.status, 201);
  assert.equal(
    (
      await own
        .post(base + "/users/me/deactivate")
        .set("Origin", origin)
        .send({ password: pw, confirm: "DEACTIVATE" })
    ).status,
    409,
  );
  assert.equal(
    (
      await own
        .patch(claims + "/" + c2.body.data.id + "/status")
        .set("Origin", origin)
        .send({ status: "CANCELLED" })
    ).status,
    200,
  );
  assert.equal(
    (
      await own
        .post(base + "/users/me/deactivate")
        .set("Origin", origin)
        .send({ password: pw, confirm: "DEACTIVATE" })
    ).status,
    200,
  );
});

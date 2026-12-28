import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic test database required");
const app = createApp(),
  patient = request.agent(app),
  other = request.agent(app),
  doctor = request.agent(app),
  ordinary = request.agent(app);
const origin = config.CLIENT_URL,
  pw = "synthetic-record-test-only!",
  tag = randomUUID().slice(0, 8);
const base = "/api/v1/demo-record-tools",
  legacy = "/api/v1/medical-records",
  consents = "/api/v1/consents";
let uid: number, doctorUser: number, doctorId: number;
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [i, actor, role, demo] of [
    [1, patient, "patient", true],
    [2, other, "patient", true],
    [3, doctor, "doctor", true],
    [4, ordinary, "patient", false],
  ] as const) {
    const email = `record-tools-${tag}-${i}@demo.invalid`;
    const r = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP())",
      [email, hash, `Demo personal note ${i}`, role, demo],
    );
    if (i === 1) uid = r.insertId;
    if (i === 3) doctorUser = r.insertId;
    assert.equal(
      (
        await actor
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password: pw })
      ).status,
      200,
    );
  }
  const [spec] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties ORDER BY id LIMIT 1",
  );
  assert.ok(spec);
  doctorId = (
    await execute(
      pool,
      "INSERT INTO doctors(user_id,specialty_id,city,is_demo) VALUES(?,?,'Pune',TRUE)",
      [doctorUser, spec.id],
    )
  ).insertId;
});
after(async () => pool.end());
const create = (title: string, content: string, category = "personal_note") =>
  patient
    .post(base)
    .set("Origin", origin)
    .send({ title, content, category, confirmedDemo: true });
test("fictional note categories, search literals, IST boundaries, pagination and scoped immutable concurrent amendments", async () => {
  const created = await create(
    "Demo appointment planning " + tag,
    "Demo fictional checklist 100%_!",
    "appointment_planning",
  );
  assert.equal(created.status, 201);
  const item = created.body.data,
    rid = Number(item.id);
  assert.equal(item.category, "appointment_planning");
  assert.equal(item.revision, 1);
  assert.equal(
    (
      await create(
        "Demo other " + tag,
        "Demo fictional checklist 100XY!",
        "document_checklist",
      )
    ).status,
    201,
  );
  assert.equal(
    (
      await patient.post(base).set("Origin", origin).send({
        title: "Demo",
        content: "Demo",
        category: "personal_note",
        confirmedDemo: false,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await patient.post(base).set("Origin", origin).send({
        title: "Demo",
        content: "Demo",
        category: "consultation",
        confirmedDemo: true,
      })
    ).status,
    400,
  );
  const q = await patient.get(base).query({ q: "100%_!" });
  assert.equal(q.status, 200);
  assert.equal(q.body.data.items.length, 1);
  assert.equal(q.body.data.items[0].id, rid);
  const filtered = await patient
    .get(base)
    .query({ category: "appointment_planning" });
  assert.equal(filtered.body.data.items.length, 1);
  const first = await patient.get(base).query({ limit: 1, page: 1 }),
    second = await patient.get(base).query({ limit: 1, page: 2 });
  assert.equal(first.body.data.hasMore, true);
  assert.ok(
    second.body.data.items.length === 1 &&
      first.body.data.items[0].id !== second.body.data.items[0].id,
  );
  assert.equal(
    (await patient.get(base).query({ from: "2020-02-29" })).status,
    400,
  );
  assert.equal((await patient.get(base).query({ limit: 51 })).status, 400);
  assert.equal((await other.get(base + "/" + rid + "/history")).status, 404);
  assert.equal((await doctor.get(base + "/" + rid + "/history")).status, 403);
  assert.equal((await ordinary.get(base)).status, 403);
  assert.equal(
    (
      await other
        .patch(base + "/" + rid)
        .set("Origin", origin)
        .send({
          title: "Denied",
          content: "Denied",
          category: "personal_note",
          expectedRevision: 1,
          confirmedDemo: true,
        })
    ).status,
    404,
  );
  // Direct fixture rows simulate legacy data before version tracking; only a
  // patient's own patient_note is eligible and the IST end is exclusive.
  const lower = (
    await execute(
      pool,
      "INSERT INTO medical_records(patient_id,created_by,title,category,content,created_at) VALUES(?,?,'Demo lower boundary','patient_note','Demo legacy original','2020-02-28 18:30:00')",
      [uid, uid],
    )
  ).insertId;
  const upper = (
    await execute(
      pool,
      "INSERT INTO medical_records(patient_id,created_by,title,category,content,created_at) VALUES(?,?,'Demo upper boundary','patient_note','Demo outside range','2020-02-29 18:30:00')",
      [uid, uid],
    )
  ).insertId;
  const clinician = (
    await execute(
      pool,
      "INSERT INTO medical_records(patient_id,created_by,title,category,content) VALUES(?,?,'Demo separate clinician record','consultation','Fictional test only')",
      [uid, doctorUser],
    )
  ).insertId;
  const authoredOther = (
    await execute(
      pool,
      "INSERT INTO medical_records(patient_id,created_by,title,category,content) VALUES(?,?,'Demo other author','patient_note','Fictional test only')",
      [uid, doctorUser],
    )
  ).insertId;
  const bounded = await patient
    .get(base)
    .query({ from: "2020-02-29", to: "2020-02-29" });
  assert.deepEqual(
    bounded.body.data.items.map((x: any) => x.id),
    [lower],
  );
  assert.ok(!bounded.body.data.items.some((x: any) => x.id === upper));
  const own = await patient.get(base);
  assert.ok(
    !own.body.data.items.some(
      (x: any) => x.id === clinician || x.id === authoredOther,
    ),
  );
  assert.equal(
    (await patient.get(base + "/" + authoredOther + "/history")).status,
    404,
  );
  const oldHistory = await patient.get(base + "/" + lower + "/history");
  assert.equal(oldHistory.body.data.items[0].revision, 1);
  assert.equal(oldHistory.body.data.items[0].category, "personal_note");
  const firstAmend = await patient
    .patch(base + "/" + lower)
    .set("Origin", origin)
    .send({
      title: "Demo imported legacy amendment",
      content: "Demo amended personal planning",
      category: "reflection",
      expectedRevision: 1,
      confirmedDemo: true,
    });
  assert.equal(firstAmend.status, 200);
  assert.equal(firstAmend.body.data.revision, 2);
  const legacyHistory = await patient.get(base + "/" + lower + "/history");
  assert.deepEqual(
    legacyHistory.body.data.items.map((x: any) => x.revision),
    [2, 1],
  );
  assert.equal(
    legacyHistory.body.data.items[1].content,
    "Demo legacy original",
  );
  assert.equal(
    legacyHistory.body.data.items[1].amendedAt,
    "2020-02-28T18:30:00Z",
  );
  // Two clients race on version 1. The loser cannot overwrite the winner.
  const edit = (suffix: string) =>
    patient
      .patch(base + "/" + rid)
      .set("Origin", origin)
      .send({
        title: "Demo revised " + suffix,
        content: "Demo revised fictional content " + suffix,
        category: "reflection",
        expectedRevision: 1,
        confirmedDemo: true,
      });
  const raced = await Promise.all([edit("A"), edit("B")]);
  assert.deepEqual(raced.map((r) => r.status).sort(), [200, 409]);
  const winner = raced.find((r) => r.status === 200)!;
  assert.equal(winner.body.data.revision, 2);
  const history = await patient.get(base + "/" + rid + "/history");
  assert.deepEqual(
    history.body.data.items.map((x: any) => x.revision),
    [2, 1],
  );
  assert.equal(history.body.data.items[0].content, winner.body.data.content);
  assert.equal(
    history.body.data.items[1].content,
    "Demo fictional checklist 100%_!",
  );
  const historyPage = await patient
    .get(base + "/" + rid + "/history")
    .query({ limit: 1, page: 2 });
  assert.equal(historyPage.body.data.items[0].revision, 1);
  assert.equal(
    (
      await rows(
        pool,
        "SELECT revision FROM demo_record_note_revisions WHERE record_id=?",
        [rid],
      )
    ).length,
    2,
  );
  // Existing provider-consent route sees current canonical content only,
  // never owner-private immutable history.
  assert.equal(
    (await doctor.get(legacy).query({ patientId: uid })).status,
    403,
  );
  const grant = await patient
    .post(consents)
    .set("Origin", origin)
    .send({
      doctorId,
      scope: "medical_records",
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    });
  assert.equal(grant.status, 201);
  const doctorRead = await doctor.get(legacy).query({ patientId: uid });
  assert.equal(doctorRead.status, 200);
  const visible = doctorRead.body.data.find((x: any) => x.id === rid);
  assert.equal(visible.content, winner.body.data.content);
  assert.equal(visible.category, "patient_note");
  assert.ok(!JSON.stringify(visible).includes("100%_!"));
  assert.equal((await doctor.get(base + "/" + rid + "/history")).status, 403);
  assert.equal(
    (
      await patient
        .patch(consents + "/" + grant.body.data.id + "/revoke")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
  assert.equal(
    (await doctor.get(legacy).query({ patientId: uid })).status,
    403,
  );
});

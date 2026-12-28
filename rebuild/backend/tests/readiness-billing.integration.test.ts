import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { PDFDocument } from "pdf-lib";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, execute, rows } from "../src/db/database.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic tests only");
const app = createApp(),
  patient = request.agent(app),
  other = request.agent(app),
  doctor = request.agent(app),
  origin = config.CLIENT_URL;
before(async () => {
  for (const [a, email] of [
    [patient, "patient@demo.invalid"],
    [other, "verification_patient@demo.invalid"],
    [doctor, "doctor@demo.invalid"],
  ] as const) {
    assert.equal(
      (
        await a
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ email, password: process.env.DEMO_PASSWORD })
      ).status,
      200,
    );
  }
});
after(() => pool.end());
const base = "/api/v1";
function binary(
  r: NodeJS.ReadableStream,
  cb: (e: Error | null, body?: Buffer) => void,
) {
  const parts: Buffer[] = [];
  r.on("data", (c) => parts.push(Buffer.from(c)));
  r.on("end", () => cb(null, Buffer.concat(parts)));
  r.on("error", cb);
}
test("readiness owner stable random local ID and own checklist/PDF, no clinical identity", async () => {
  const path = base + "/demo-readiness";
  assert.equal((await doctor.get(path)).status, 403);
  assert.equal(
    (
      await patient
        .post(path)
        .set("Origin", origin)
        .send({ confirmFictional: false })
    ).status,
    400,
  );
  const one = await patient
    .post(path)
    .set("Origin", origin)
    .send({ confirmFictional: true });
  assert.equal(one.status, 201);
  const card = one.body.data.cardId;
  assert.match(card, /^TRAINING-[0-9A-F]{24}$/);
  assert.equal(
    (
      await patient
        .post(path)
        .set("Origin", origin)
        .send({ confirmFictional: true })
    ).body.data.cardId,
    card,
  );
  const flags = {
    knowEmergencyNumber: true,
    knowContactPlan: false,
    knowDemoLimits: true,
  };
  assert.deepEqual(
    (await patient.patch(path).set("Origin", origin).send(flags)).body.data
      .checklist,
    flags,
  );
  assert.deepEqual((await patient.get(path)).body.data.checklist, flags);
  assert.notEqual((await other.get(path)).body.data.cardId, card);
  assert.equal((await other.get(path + "/card.pdf")).status, 404);
  const pdf = await patient
    .get(path + "/card.pdf")
    .buffer(true)
    .parse(binary as never);
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers["cache-control"], /no-store/);
  assert.equal((await PDFDocument.load(pdf.body)).getPageCount(), 1);
  assert.equal(
    (
      await patient
        .patch(path)
        .set("Origin", origin)
        .send({ ...flags, patientName: "not allowed" })
    ).status,
    400,
  );
});
test("private training ledger and actual local PDF/CSV, no settlement or cross-owner access", async () => {
  const basePath = base + "/demo-billing";
  const created = await patient
    .post(base + "/integrations/payments/demo")
    .set("Origin", origin)
    .send({ confirmDemo: true });
  assert.equal(created.status, 201);
  const id = created.body.data.id,
    reference = created.body.data.reference;
  const ledger = await patient.get(basePath);
  assert.equal(ledger.status, 200);
  assert.equal(ledger.body.data.simulationOnly, true);
  assert.ok(ledger.body.data.items.some((x: { id: number }) => x.id === id));
  assert.equal(
    ledger.body.data.summary.scenarioCount,
    ledger.body.data.items.length,
  );
  assert.equal(
    (await other.get(basePath + "/" + id + "/statement.pdf")).status,
    404,
  );
  assert.equal((await doctor.get(basePath)).status, 403);
  const pdf = await patient
    .get(basePath + "/" + id + "/statement.pdf")
    .buffer(true)
    .parse(binary as never);
  assert.equal(pdf.status, 200);
  assert.equal((await PDFDocument.load(pdf.body)).getPageCount(), 1);
  const csv = await patient.get(basePath + "/report.csv");
  assert.equal(csv.status, 200);
  assert.match(csv.headers["cache-control"], /no-store/);
  assert.ok(csv.text.includes(reference));
  assert.ok(csv.text.includes("actual_money_charged"));
  assert.ok(
    csv.text
      .trim()
      .split("\n")
      .slice(1)
      .every((x) => x.endsWith("false")),
  );
});
test("directory explains exact explicit filters only; queue estimate counts only earlier same-IST-day synthetic entries and own IDs", async () => {
  const [d] = await rows<{ id: number; specialty: string; city: string }>(
    pool,
    "SELECT d.id,s.name AS specialty,d.city FROM doctors d JOIN users u ON u.id=d.user_id JOIN specialties s ON s.id=d.specialty_id WHERE u.email='doctor@demo.invalid' AND d.is_demo=TRUE",
  );
  assert.ok(d);
  const matching = await request(app)
    .get(base + "/demo-directory-match")
    .query({ specialty: d.specialty, city: d.city });
  assert.equal(matching.status, 200);
  assert.ok(
    matching.body.data.matches.some((x: { id: number }) => x.id === d.id),
  );
  assert.ok(
    matching.body.data.matches.every(
      (x: { city: string; specialty: string }) =>
        x.city === d.city && x.specialty === d.specialty,
    ),
  );
  assert.equal(
    (await request(app).get(base + "/demo-directory-match?diagnosis=bad"))
      .status,
    400,
  );
  const [u] = await rows<{ id: number }>(
      pool,
      "SELECT id FROM users WHERE email='patient@demo.invalid'",
    ),
    [v] = await rows<{ id: number }>(
      pool,
      "SELECT id FROM users WHERE email='verification_patient@demo.invalid'",
    );
  assert.ok(u && v);
  const ids: number[] = [];
  for (const [i, owner] of [
    [1, v.id],
    [2, u.id],
  ] as const) {
    const sl = await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,TIMESTAMP(DATE_ADD(UTC_DATE(),INTERVAL 80 DAY),MAKETIME(4+?,0,0)),TIMESTAMP(DATE_ADD(UTC_DATE(),INTERVAL 80 DAY),MAKETIME(4+?,30,0)))",
      [d.id, i, i],
    );
    const a = await execute(
      pool,
      "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'in_person','Synthetic queue test','CONFIRMED')",
      [owner, sl.insertId],
    );
    const q = await execute(
      pool,
      "INSERT INTO demo_appointment_queue(appointment_id) VALUES(?)",
      [a.insertId],
    );
    ids.push(q.insertId);
  }
  const own = await patient.get(base + "/demo-queue-estimates");
  assert.equal(own.status, 200);
  assert.ok(
    !own.body.data.some((x: { queueId: number }) => x.queueId === ids[0]),
  );
  const result = own.body.data.find(
    (x: { queueId: number }) => x.queueId === ids[1],
  );
  assert.equal(result.ahead, 1);
  assert.equal(result.estimateMinutes, 10);
  assert.equal((await doctor.get(base + "/demo-queue-estimates")).status, 403);
  await execute(
    pool,
    "UPDATE demo_appointment_queue SET status='CANCELLED' WHERE id=?",
    [ids[0]],
  );
  assert.equal(
    (await patient.get(base + "/demo-queue-estimates")).body.data.find(
      (x: { queueId: number }) => x.queueId === ids[1],
    ).ahead,
    0,
  );
  await execute(
    pool,
    "UPDATE demo_appointment_queue SET status='CANCELLED' WHERE id=?",
    [ids[1]],
  );
});

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
if (
  process.env.GITHUB_ACTIONS !== "true" ||
  process.env.NODE_ENV !== "test" ||
  process.env.DB_NAME !== "medisync_rebuild_test" ||
  process.env.ENABLE_DEMO_DATA !== "true"
)
  throw Error("Separate disposable imported fixture only");
// The import-only CI job does not have API secrets. Ephemeral independent keys
// are generated here, and only used by this in-process test app.
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString("hex");
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString("hex");
const { config } = await import("../src/config/config.js");
const { pool, execute, rows } = await import("../src/db/database.js");
const { auth } = await import("../src/accounts/auth.js");
const { legacySyntheticAvailability } =
  await import("../src/http/legacy-synthetic-availability.js");
const { legacyApiNotice } = await import("../src/http/legacy-compatibility.js");
const { errorHandler } = await import("../src/http/errors.js");
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/v1/auth", auth);
app.use(legacySyntheticAvailability);
app.use(legacyApiNotice);
app.use(errorHandler);
const patient = request.agent(app),
  doctor = request.agent(app),
  base = "/api/v1/patient/doctors/";
after(() => pool.end());
test("old availability uses actual exact imported mappings without treating source IDs as live IDs", async () => {
  const [receipt] = await rows(
    pool,
    "SELECT checksum,row_count AS rowCount FROM demo_dataset_imports WHERE dataset_id='demo_dataset_700001'",
  );
  assert.equal(
    receipt?.checksum,
    "f7f4fc3cf52377785734db4291627ac871fd0b65224cd71ef5bf403d78c2c142",
  );
  assert.equal(Number(receipt.rowCount), 14);
  const [mapped] = await rows(
    pool,
    "SELECT e.internal_id AS doctorId,d.organization_id AS organizationId FROM demo_dataset_entities e JOIN doctors d ON d.id=e.internal_id WHERE e.dataset_id='demo_dataset_700001' AND e.entity_type='doctors' AND e.external_id='demo_doctor_700001'",
  );
  assert.ok(mapped);
  const [owner] = await rows(
    pool,
    "SELECT internal_id AS id FROM demo_dataset_entities WHERE dataset_id='demo_dataset_700001' AND entity_type='patients' AND external_id='demo_patient_700001'",
  );
  assert.ok(owner);
  for (const [agent, email] of [
    [patient, "demo_patient_700001@demo.invalid"],
    [doctor, "demo_doctor_700001@demo.invalid"],
  ]) {
    const login = await agent
      .post("/api/v1/auth/login")
      .set("Origin", config.CLIENT_URL)
      .send({ email, password: process.env.DEMO_PASSWORD });
    assert.equal(login.status, 200);
  }
  assert.equal((await request(app).get(base + "1/availability")).status, 401);
  assert.equal((await doctor.get(base + "1/availability")).status, 403);
  assert.equal((await patient.get(base + "99999/availability")).status, 404);
  if (Number(mapped.doctorId) > 2)
    assert.equal(
      (await patient.get(base + mapped.doctorId + "/availability")).status,
      404,
    );
  assert.equal(
    (await patient.get(base + "1/availability?doctorId=2")).status,
    400,
  );
  assert.equal((await patient.get("/api/v1/patient/history")).status, 410);
  const offset = Array.from({ length: 6 }, (_, i) => 7 + i).find(
    (n) => new Date(Date.now() + 19_800_000 + n * 86400000).getUTCDay() !== 0,
  );
  const day = new Date(Date.now() + 19_800_000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
  const ids = [];
  let appointment;
  async function slot(time, enabled = true) {
    const r = await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at,enabled) VALUES(?,DATE_SUB(CONCAT(?,' ',?),INTERVAL 330 MINUTE),DATE_SUB(DATE_ADD(CONCAT(?,' ',?),INTERVAL 30 MINUTE),INTERVAL 330 MINUTE),?)",
      [mapped.doctorId, day, time, day, time, enabled],
    );
    ids.push(r.insertId);
    return r.insertId;
  }
  try {
    await slot("10:00:00");
    const occupied = await slot("11:00:00");
    await slot("12:00:00", false);
    await slot("08:00:00");
    appointment = (
      await execute(
        pool,
        "INSERT INTO appointments(patient_id,slot_id,consultation_type,reason,status) VALUES(?,?,'online','Demo compatibility-only fixture','CONFIRMED')",
        [owner.id, occupied],
      )
    ).insertId;
    const response = await patient.get(base + "1/availability");
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.headers["cache-control"], "no-store");
    assert.equal(
      response.headers["x-medisync-compatibility"],
      "synthetic-import-only",
    );
    assert.ok(Array.isArray(response.body));
    assert.deepEqual(
      response.body.find((x) => x.date === day),
      { date: day, slots: ["10:00"] },
    );
    assert.ok(
      response.body.every(
        (x) => Object.keys(x).sort().join(",") === "date,slots",
      ),
    );
  } finally {
    if (appointment)
      await execute(pool, "DELETE FROM appointments WHERE id=?", [appointment]);
    for (const id of ids)
      await execute(pool, "DELETE FROM appointment_slots WHERE id=?", [id]);
  }
});

test("old appointment list only exposes exact imported owner mappings, with source provenance and bounded paging", async () => {
  const secondPatient = request.agent(app);
  const login = await secondPatient
    .post("/api/v1/auth/login")
    .set("Origin", config.CLIENT_URL)
    .send({
      email: "demo_patient_700002@demo.invalid",
      password: process.env.DEMO_PASSWORD,
    });
  assert.equal(login.status, 200);
  const path = "/api/v1/patient/appointments";
  assert.equal((await request(app).get(path)).status, 401);
  assert.equal((await doctor.get(path)).status, 403);
  const first = await patient.get(path);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.headers["cache-control"], "no-store");
  assert.deepEqual(
    first.body.map((x) => [
      x.appointment_id,
      x.user_id,
      x.doctor_id,
      x.status,
      x.assigned_by,
    ]),
    [
      [2, 1, 2, "confirmed", "admin"],
      [1, 1, 1, "completed", "user"],
    ],
  );
  assert.ok(
    first.body.every(
      (x) =>
        x.description === null &&
        x.doctor_contact === "" &&
        x.patient_name === null,
    ),
  );
  const second = await secondPatient.get(path);
  assert.equal(second.status, 200);
  assert.deepEqual(
    second.body.map((x) => [x.appointment_id, x.user_id]),
    [
      [3, 2],
      [4, 2],
    ],
  );
  assert.deepEqual((await patient.get(path + "?limit=1&offset=1")).body, [
    first.body[1],
  ]);
  assert.deepEqual((await patient.get(path + "?offset=2")).body, []);
  assert.equal((await patient.get(path + "?userId=2")).status, 410);
  assert.equal((await patient.get(path + "?limit=101")).status, 410);
  // No old mutation can update a current appointment ID.
  assert.equal((await patient.post(path + "/2/cancel")).status, 410);
  assert.equal((await patient.get(path)).body[0].status, "confirmed");
});

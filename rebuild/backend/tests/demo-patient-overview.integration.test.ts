import { after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { execute, pool, rows } from "../src/db/database.js";
import { todayIST } from "../src/patients/patient-extended.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic fixture only");
const app = createApp(),
  origin = config.CLIENT_URL,
  owner = request.agent(app),
  other = request.agent(app),
  doctor = request.agent(app),
  base = "/api/v1/demo-patient-overview";
const post = (a: typeof owner, path: string, body: unknown) =>
  a.post(path).set("Origin", origin).send(body);
async function account(a: typeof owner, role: string) {
  const email = "bento-" + randomUUID() + "@demo.invalid",
    password = "fictional-overview-test-only!",
    hash = await bcrypt.hash(password, 10);
  const r = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
    [email, hash, "Demo bento fixture", role],
  );
  assert.equal(
    (await post(a, "/api/v1/auth/login", { email, password })).status,
    200,
  );
  return r.insertId;
}
after(async () => pool.end());
test("comprehensive owner overview actual scope, empty states, measurements/trends, payment and privacy", async () => {
  const uid = await account(owner, "patient"),
    foreign = await account(other, "patient");
  await account(doctor, "doctor");
  assert.equal((await request(app).get(base)).status, 401);
  assert.equal((await doctor.get(base)).status, 403);
  const initial = await owner.get(base);
  assert.equal(initial.status, 200);
  const empty = initial.body.data;
  assert.equal(empty.appointments.next, null);
  assert.equal(empty.records.noteCount, 0);
  assert.equal(empty.measurements.length, 0);
  assert.equal(empty.trends.points.length, 0);
  assert.equal(empty.reminders.adherencePercentage, null);
  assert.equal(empty.billing.invoiceCount, 0);
  assert.equal(empty.profile.total, 5);
  const note = await post(owner, "/api/v1/demo-record-tools", {
    title: "Demo bento note",
    content: "Fictional exercise only",
    category: "personal_note",
    confirmedDemo: true,
  });
  assert.equal(note.status, 201);
  const fNote = await post(other, "/api/v1/demo-record-tools", {
    title: "Demo other note",
    content: "Fictional other account only",
    category: "personal_note",
    confirmedDemo: true,
  });
  assert.equal(fNote.status, 201);
  await execute(
    pool,
    "INSERT INTO health_measurements(patient_id,metric,value,unit,measured_at,source) VALUES(?,'steps',100,'steps',UTC_TIMESTAMP(),'patient_entered'),(?,'steps',200,'steps',UTC_TIMESTAMP(),'patient_entered'),(?,'steps',900,'steps',UTC_TIMESTAMP(),'clinician_verified'),(?,'steps',800,'steps',UTC_TIMESTAMP(),'patient_entered')",
    [uid, uid, uid, foreign],
  );
  await execute(
    pool,
    "INSERT INTO demo_extra_measurements(patient_id,metric,value,unit,measured_at) VALUES(?,'cycle_day',1,'day',UTC_TIMESTAMP())",
    [uid],
  );
  const date = todayIST(),
    yesterday = todayIST(Date.now() - 86400000);
  const rem = (
    await execute(
      pool,
      "INSERT INTO medication_reminders(patient_id,medicine_name,dose_text,reminder_time,start_date) VALUES(?,'Demo schedule','Demo only','00:00:00',?)",
      [uid, yesterday],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO medication_logs(reminder_id,occurrence_date,status) VALUES(?,?,'taken')",
    [rem, yesterday],
  );
  await execute(
    pool,
    "INSERT INTO demo_vaccination_plans(patient_id,label,planned_date) VALUES(?,'demo_primary',?)",
    [uid, date],
  );
  const invoice = await post(owner, "/api/v1/demo-training-invoices", {
    confirmedTraining: true,
  });
  assert.equal(invoice.status, 201);
  const result = await owner.get(base);
  assert.equal(result.status, 200);
  const x = result.body.data;
  assert.equal(x.records.noteCount, 1);
  assert.equal(
    x.measurements.find((m: { metric: string }) => m.metric === "steps").value,
    200,
  );
  assert.ok(
    !x.measurements.some((m: { metric: string }) => m.metric === "cycle_day"),
  );
  assert.equal(
    x.trends.points.find((m: { metric: string }) => m.metric === "steps").value,
    150,
  );
  assert.equal(x.reminders.todayScheduled, 1);
  assert.equal(x.reminders.dueCount, 1);
  assert.equal(x.reminders.eligibleDue, 1);
  assert.equal(x.reminders.eligibleTaken, 1);
  assert.equal(x.reminders.adherencePercentage, 100);
  assert.equal(x.vaccination.plannedCount, 1);
  assert.equal(x.billing.pendingCount, 1);
  assert.equal(x.billing.pendingInvoicePaise, 10000);
  assert.equal(x.billing.simulatedSuccessPaise, 0);
  const y = (await other.get(base)).body.data;
  assert.equal(y.records.noteCount, 1);
  assert.equal(
    y.measurements.find((m: { metric: string }) => m.metric === "steps").value,
    800,
  );
  assert.equal(y.billing.invoiceCount, 0);
  assert.equal(y.vaccination.plannedCount, 0);
  assert.ok(!JSON.stringify(y).includes("Demo bento note"));
  const [ownCount] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) n FROM medical_records WHERE patient_id=?",
    [uid],
  );
  assert.equal(x.records.noteCount, Number(ownCount?.n));
});

test("owner list explorer server pagination total sort status literal wildcard and isolation", async () => {
  const a = request.agent(app),
    b = request.agent(app),
    uid = await account(a, "patient"),
    oid = await account(b, "patient");
  const titles = ["Demo literal %_! one", "Demo literal %_! two", "Demo other"];
  for (const title of titles)
    assert.equal(
      (
        await post(a, "/api/v1/demo-record-tools", {
          title,
          content: "Fictional test metadata",
          category: "personal_note",
          confirmedDemo: true,
        })
      ).status,
      201,
    );
  assert.equal(
    (
      await post(b, "/api/v1/demo-record-tools", {
        title: "Demo literal %_! foreign",
        content: "Fictional foreign metadata",
        category: "personal_note",
        confirmedDemo: true,
      })
    ).status,
    201,
  );
  const root = "/api/v1/demo-owner-lists";
  const query =
    root +
    "?kind=records&q=" +
    encodeURIComponent("%_!") +
    "&status=patient_note&sort=title&limit=1";
  const one = await a.get(query + "&page=1");
  assert.equal(one.status, 200);
  assert.deepEqual(one.body.data.meta, {
    page: 1,
    limit: 1,
    total: 2,
    hasMore: true,
  });
  assert.equal(one.body.data.items[0].title, titles[0]);
  const two = await a.get(query + "&page=2");
  assert.equal(two.status, 200);
  assert.equal(two.body.data.meta.hasMore, false);
  assert.equal(two.body.data.items[0].title, titles[1]);
  const outside = await b.get(query + "&page=2");
  assert.equal(outside.status, 200);
  assert.equal(outside.body.data.meta.total, 1);
  assert.equal(outside.body.data.items.length, 0);
  assert.equal(
    (await a.get(root + "?kind=records&status=REVIEWED")).status,
    400,
  );
  assert.equal(
    (await a.get(root + "?kind=records&from=2026-01-01")).status,
    400,
  );
  assert.equal((await a.get(root + "?kind=records&limit=51")).status, 400);
  assert.equal((await doctor.get(root + "?kind=records")).status, 403);
  assert.ok(!JSON.stringify(one.body.data).includes("Fictional test metadata"));
  assert.ok(uid !== oid);
});

test("four new owner list domains return only scoped metadata; clinical-source measurements stay excluded", async () => {
  const a = request.agent(app),
    b = request.agent(app);
  const uid = await account(a, "patient"),
    oid = await account(b, "patient");
  const day = todayIST();
  await execute(
    pool,
    "INSERT INTO demo_health_goals(patient_id,metric,target,unit,direction,start_date,end_date,status) VALUES(?,'steps',1234,'steps','track_only',?,?,'ACTIVE'),(?,'steps',4321,'steps','track_only',?,?,'ARCHIVED')",
    [uid, day, day, oid, day, day],
  );
  await execute(
    pool,
    "INSERT INTO demo_descriptive_goals(patient_id,metric,target,direction,start_date,end_date,status) VALUES(?,'steps',987,'at_least',?,?,'ARCHIVED'),(?,'steps',789,'at_least',?,?,'ACTIVE')",
    [uid, day, day, oid, day, day],
  );
  await execute(
    pool,
    "INSERT INTO demo_measurement_reminders(patient_id,metric,reminder_time,start_date,end_date,enabled) VALUES(?,'steps','00:00:00',?,?,TRUE),(?,'steps','01:00:00',?,?,FALSE)",
    [uid, day, day, oid, day, day],
  );
  await execute(
    pool,
    "INSERT INTO health_measurements(patient_id,metric,value,unit,measured_at,source) VALUES(?,'steps',381,'steps',UTC_TIMESTAMP(),'patient_entered'),(?,'steps',987,'steps',UTC_TIMESTAMP(),'clinician_verified'),(?,'steps',789,'steps',UTC_TIMESTAMP(),'patient_entered')",
    [uid, uid, oid],
  );
  const root = "/api/v1/demo-owner-lists";
  for (const [kind, ownStatus, otherStatus, title] of [
    ["healthgoals", "ACTIVE", "ARCHIVED", "Fictional health goal"],
    ["descriptivegoals", "ARCHIVED", "ACTIVE", "Fictional descriptive goal"],
    [
      "measurementreminders",
      "ENABLED",
      "DISABLED",
      "Fictional measurement reminder",
    ],
    [
      "measurements",
      "RECORDED",
      "RECORDED",
      "Fictional patient-entered measurement",
    ],
  ]) {
    const query = {
      kind,
      status: ownStatus,
      q: title,
      limit: 1,
      sort: "oldest",
      from: day,
      to: day,
    };
    const one = await a.get(root).query(query);
    assert.equal(one.status, 200, JSON.stringify(one.body));
    assert.equal(one.body.data.meta.total, 1);
    assert.equal(one.body.data.items[0].title, title);
    assert.equal(one.body.data.items[0].status, ownStatus);
    assert.deepEqual(Object.keys(one.body.data.items[0]).sort(), [
      "id",
      "observedAt",
      "status",
      "title",
    ]);
    const foreign = await b.get(root).query({ ...query, status: otherStatus });
    assert.equal(foreign.body.data.meta.total, 1);
    assert.notEqual(foreign.body.data.items[0].id, one.body.data.items[0].id);
    assert.equal(
      (await a.get(root).query({ kind, status: "REVIEWED" })).status,
      400,
    );
    assert.equal((await doctor.get(root).query({ kind })).status, 403);
  }
});

test("family, passport-share and pharmacy-checkout lists expose only own redacted metadata", async () => {
  const a = request.agent(app),
    b = request.agent(app);
  const uid = await account(a, "patient"),
    oid = await account(b, "patient");
  const day = todayIST();
  const family = async (owner: number) =>
    (
      await execute(
        pool,
        "INSERT INTO family_profiles(owner_id,name,relationship,age_band,is_demo) VALUES(?,'Demo private dependent','other','adult',TRUE)",
        [owner],
      )
    ).insertId;
  const mine = await family(uid),
    theirs = await family(oid);
  await execute(
    pool,
    "INSERT INTO demo_family_schedule_markers(family_id,created_by,kind,planned_date,status) VALUES(?,?,'medicine',?,'PLANNED'),(?,?,'vaccination',?,'RECORDED')",
    [mine, uid, day, theirs, oid, day],
  );
  const hash = () => randomUUID().replaceAll("-", "").repeat(2);
  await execute(
    pool,
    "INSERT INTO passport_shares(patient_id,label,token_hash,expires_at,revoked_at,is_demo) VALUES(?,'Demo private label',?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY),NULL,TRUE),(?,'Demo private label',?,DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 DAY),NULL,TRUE),(?,'Demo private label',?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY),UTC_TIMESTAMP(),TRUE),(?,'Foreign private label',?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY),NULL,TRUE)",
    [uid, hash(), uid, hash(), uid, hash(), oid, hash()],
  );
  await execute(
    pool,
    "INSERT INTO demo_pharmacy_checkouts(patient_id,checkout_key,illustrative_total_paise) VALUES(?,?,2500),(?,?,5000)",
    [uid, randomUUID(), oid, randomUUID()],
  );
  const root = "/api/v1/demo-owner-lists";
  for (const [kind, ownStatus, title] of [
    ["familyprofiles", "RECORDED", "Fictional family profile"],
    ["familymarkers", "PLANNED", "Fictional family schedule marker"],
    ["passportshares", "ACTIVE", "Fictional passport sharing record"],
    ["passportshares", "EXPIRED", "Fictional passport sharing record"],
    ["passportshares", "REVOKED", "Fictional passport sharing record"],
    ["pharmacycheckouts", "RECORDED", "Fictional pharmacy checkout"],
  ]) {
    const own = await a
      .get(root)
      .query({ kind, status: ownStatus, sort: "recent", limit: 1 });
    assert.equal(own.status, 200);
    assert.equal(own.body.data.meta.total, 1);
    assert.equal(own.body.data.items[0].title, title);
    assert.deepEqual(Object.keys(own.body.data.items[0]).sort(), [
      "id",
      "observedAt",
      "status",
      "title",
    ]);
    const foreign = await b.get(root).query({ kind, status: ownStatus });
    assert.ok(
      foreign.body.data.items.every(
        (x: { id: number }) => x.id !== own.body.data.items[0].id,
      ),
    );
    assert.equal((await doctor.get(root).query({ kind })).status, 403);
    assert.equal(
      (await a.get(root).query({ kind, status: "NO_SHOW" })).status,
      400,
    );
  }
  const all = await a
    .get(root)
    .query({ kind: "passportshares", sort: "oldest", limit: 1, page: 2 });
  assert.equal(all.body.data.meta.total, 3);
  assert.equal(all.body.data.meta.hasMore, true);
  assert.equal(all.body.data.items.length, 1);
});

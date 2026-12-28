import { after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, execute, rows } from "../src/db/database.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic fixture only");
const app = createApp(),
  origin = config.CLIENT_URL,
  owner = request.agent(app),
  delegate = request.agent(app),
  other = request.agent(app),
  base = "/api/v1/demo-booking-review";
const post = (a: typeof owner, path: string, body: unknown) =>
  a.post(path).set("Origin", origin).send(body);
async function patient(a: typeof owner) {
  const email = "review-" + randomUUID() + "@demo.invalid",
    pw = "synthetic-booking-review-regression!",
    hash = await bcrypt.hash(pw, 10);
  const r = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',TRUE,UTC_TIMESTAMP())",
    [email, hash, "Demo booking review patient"],
  );
  assert.equal(
    (await post(a, "/api/v1/auth/login", { email, password: pw })).status,
    200,
  );
  return { id: r.insertId, email };
}
after(async () => pool.end());
test("exact reviewed booking, expiry/selection race, owner attachment and actual calendar", async () => {
  const p = await patient(owner);
  await patient(other);
  const d = await patient(delegate);
  const [doctor] = await rows<{ id: number }>(
    pool,
    "SELECT d.id FROM doctors d JOIN users u ON u.id=d.user_id WHERE u.email='doctor@demo.invalid' AND d.is_demo=TRUE AND d.consultation_fee_paise=0",
  );
  assert.ok(doctor);
  const slot = async (offset: number) => {
    const start =
      new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10) +
      " 05:00:00";
    const end = start.slice(0, 11) + "05:30:00";
    return (
      await execute(
        pool,
        "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,?)",
        [doctor.id, start, end],
      )
    ).insertId;
  };
  const a = await slot(91),
    b = await slot(92),
    c = await slot(93),
    dslot = await slot(94);
  const requestBody = {
    slotId: a,
    consultationType: "in_person",
    scope: "self",
    attachmentKind: "training_checklist",
  };
  const r = await post(owner, base + "/preview", requestBody);
  assert.equal(r.status, 201);
  assert.equal(r.body.data.slotId, a);
  assert.equal(r.body.data.feePaise, 0);
  assert.equal(r.body.data.family, null);
  const rid = r.body.data.reviewId;
  assert.equal(
    (
      await post(other, base + "/" + rid + "/confirm", {
        confirmedTraining: true,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await post(owner, base + "/" + rid + "/confirm", {
        confirmedTraining: false,
      })
    ).status,
    400,
  );
  const attempts = await Promise.all([
    post(owner, base + "/" + rid + "/confirm", { confirmedTraining: true }),
    post(owner, base + "/" + rid + "/confirm", { confirmedTraining: true }),
  ]);
  assert.deepEqual(attempts.map((x) => x.status).sort(), [201, 409]);
  const aid = attempts.find((x) => x.status === 201)!.body.data.appointmentId;
  assert.equal(
    (await owner.get(base + "/appointments/" + aid)).body.data.attachmentKind,
    "training_checklist",
  );
  assert.equal((await other.get(base + "/appointments/" + aid)).status, 404);
  assert.equal(
    (await other.get(base + "/appointments/" + aid + "/attachment.txt")).status,
    404,
  );
  const attached = await owner.get(
    base + "/appointments/" + aid + "/attachment.txt",
  );
  assert.equal(attached.status, 200);
  assert.match(attached.text, /Fictional workflow checklist/);
  assert.match(attached.headers["cache-control"], /no-store/);
  assert.equal(
    (await owner.get("/api/v1/appointments/" + aid + "/calendar.ics")).status,
    200,
  );
  const [appointment] = await rows<{ patientId: number }>(
    pool,
    "SELECT patient_id AS patientId FROM appointments WHERE id=?",
    [aid],
  );
  assert.equal(Number(appointment?.patientId), p.id);
  const expired = await post(owner, base + "/preview", {
    ...requestBody,
    slotId: b,
  });
  assert.equal(expired.status, 201);
  await execute(
    pool,
    "UPDATE demo_booking_reviews SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND) WHERE review_id=?",
    [expired.body.data.reviewId],
  );
  assert.equal(
    (
      await post(owner, base + "/" + expired.body.data.reviewId + "/confirm", {
        confirmedTraining: true,
      })
    ).status,
    409,
  );
  const changed = await post(owner, base + "/preview", {
    ...requestBody,
    slotId: c,
  });
  assert.equal(changed.status, 201);
  await execute(
    pool,
    "UPDATE appointment_slots SET starts_at=DATE_ADD(starts_at,INTERVAL 5 MINUTE),ends_at=DATE_ADD(ends_at,INTERVAL 5 MINUTE) WHERE id=?",
    [c],
  );
  assert.equal(
    (
      await post(owner, base + "/" + changed.body.data.reviewId + "/confirm", {
        confirmedTraining: true,
      })
    ).status,
    409,
  );
  const f = await post(owner, "/api/v1/family", {
    name: "Demo review member",
    relationship: "sibling",
    ageBand: "adult",
  });
  assert.equal(f.status, 201);
  const fid = f.body.data.id,
    path = "/api/v1/demo-family-schedule/members/" + fid;
  const grant = await post(owner, path + "/delegates", {
    delegateEmail: d.email,
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
    confirmedTraining: true,
  });
  assert.equal(grant.status, 201);
  const family = await post(delegate, base + "/preview", {
    slotId: dslot,
    consultationType: "in_person",
    scope: "family",
    familyId: fid,
    attachmentKind: "schedule_context",
  });
  assert.equal(family.status, 201);
  assert.equal(family.body.data.family.access, "DELEGATE");
  const confirmed = await post(
    delegate,
    base + "/" + family.body.data.reviewId + "/confirm",
    { confirmedTraining: true },
  );
  assert.equal(confirmed.status, 201);
  const familyAid = confirmed.body.data.appointmentId;
  assert.equal(
    (await owner.get(base + "/appointments/" + familyAid)).status,
    404,
  );
  assert.equal(
    (await delegate.get(base + "/appointments/" + familyAid)).body.data.family
      .name,
    "Demo review member",
  );
  assert.equal(
    (
      await owner
        .patch(path + "/delegates/" + grant.body.data.id + "/revoke")
        .set("Origin", origin)
        .send({})
    ).status,
    200,
  );
  const redacted = await delegate.get(base + "/appointments/" + familyAid);
  assert.equal(redacted.status, 200);
  assert.equal(redacted.body.data.family, null);
  assert.equal(redacted.body.data.familyAccessRevoked, true);
  const again = await post(owner, path + "/delegates", {
    delegateEmail: d.email,
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
    confirmedTraining: true,
  });
  assert.equal(again.status, 201);
  const sharedStart = new Date(Date.now() + 95 * 86400000)
    .toISOString()
    .slice(0, 10);
  const s1 = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,?)",
      [doctor.id, sharedStart + " 05:00:00", sharedStart + " 05:30:00"],
    )
  ).insertId;
  const s2 = (
    await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,?)",
      [doctor.id, sharedStart + " 05:15:00", sharedStart + " 05:45:00"],
    )
  ).insertId;
  const one = await post(delegate, base + "/preview", {
    slotId: s1,
    consultationType: "in_person",
    scope: "family",
    familyId: fid,
    attachmentKind: "none",
  });
  const two = await post(delegate, base + "/preview", {
    slotId: s2,
    consultationType: "in_person",
    scope: "self",
    attachmentKind: "none",
  });
  assert.equal(one.status, 201);
  assert.equal(two.status, 201);
  const overlap = await Promise.all([
    post(delegate, base + "/" + one.body.data.reviewId + "/confirm", {
      confirmedTraining: true,
    }),
    post(delegate, base + "/" + two.body.data.reviewId + "/confirm", {
      confirmedTraining: true,
    }),
  ]);
  assert.deepEqual(overlap.map((x) => x.status).sort(), [201, 409]);
  const [count] = await rows<{ n: number }>(
    pool,
    "SELECT COUNT(*) n FROM appointments WHERE patient_id=? AND slot_id IN (?,?) AND active_slot IS NOT NULL",
    [d.id, s1, s2],
  );
  assert.equal(Number(count?.n), 1);
});

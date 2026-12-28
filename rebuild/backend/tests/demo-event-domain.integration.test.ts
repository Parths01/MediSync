import { after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { execute, pool, rows } from "../src/db/database.js";
import { runOwnerEventCheck } from "../src/messaging/demo-event-delivery.js";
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
  doctor = request.agent(app),
  other = request.agent(app),
  pharmacy = request.agent(app),
  lab = request.agent(app),
  support = request.agent(app),
  events = "/api/v1/demo-event-delivery";
const post = (a: typeof owner, path: string, body: unknown) =>
  a.post(path).set("Origin", origin).send(body);
const patch = (a: typeof owner, path: string, body: unknown) =>
  a.patch(path).set("Origin", origin).send(body);
async function synthetic(agent: typeof owner, role: string) {
  const password = "fictional-event-local-test-only!",
    email = "event-" + randomUUID() + "@demo.invalid";
  const hash = await bcrypt.hash(password, 10);
  const u = await execute(
    pool,
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
    [email, hash, "Demo event scope fixture", role],
  );
  assert.equal(
    (await post(agent, "/api/v1/auth/login", { email, password })).status,
    200,
  );
  return { id: u.insertId, email, password };
}
async function seedLogin(agent: typeof owner, role: string) {
  if (!process.env.DEMO_PASSWORD)
    throw Error("Synthetic seed password required");
  const r = await post(agent, "/api/v1/auth/login", {
    email: role + "@demo.invalid",
    password: process.env.DEMO_PASSWORD,
  });
  assert.equal(r.status, 200, role + " login status");
  return Number(r.body.data.id);
}
const count = async (uid: number, title: string) =>
  Number(
    (
      await rows<{ n: number }>(
        pool,
        "SELECT COUNT(*) n FROM notification_events WHERE user_id=? AND title=?",
        [uid, title],
      )
    )[0]?.n ?? 0,
  );
after(async () => pool.end());
test("actual opted-in synthetic appointment, prescription, message, pharmacy, lab, support and security events route once and remain private", async () => {
  const o = await synthetic(owner, "patient"),
    d = await synthetic(doctor, "doctor"),
    x = await synthetic(other, "patient");
  const pharmacistId = await seedLogin(pharmacy, "pharmacist"),
    labUserId = await seedLogin(lab, "lab_technician");
  await seedLogin(support, "support_executive");
  const [specialty] = await rows<{ id: number }>(
    pool,
    "SELECT id FROM specialties ORDER BY id LIMIT 1",
  );
  assert.ok(specialty);
  const provider = await execute(
    pool,
    "INSERT INTO doctors(user_id,specialty_id,city,is_demo,verified) VALUES(?,?,'Pune',TRUE,FALSE)",
    [d.id, specialty.id],
  );
  const slotIds: number[] = [];
  for (const n of [1, 2, 3]) {
    const day = todayIST(Date.now() + 40 * 86400000),
      a = new Date(day + "T" + String(9 + n).padStart(2, "0") + ":00:00+05:30");
    const slot = await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,?,?)",
      [
        provider.insertId,
        a.toISOString().slice(0, 19).replace("T", " "),
        new Date(a.getTime() + 20 * 60000)
          .toISOString()
          .slice(0, 19)
          .replace("T", " "),
      ],
    );
    slotIds.push(slot.insertId);
  }
  assert.equal(
    (await patch(owner, events + "/preference", { enabled: true })).status,
    200,
  );
  const book = async (slotId: number) => {
    const r = await post(owner, "/api/v1/appointments", {
      slotId,
      consultationType: "in_person",
      reason: "Demo administrative workflow only",
    });
    assert.equal(r.status, 201);
    return Number(r.body.data.id);
  };
  const aid = await book(slotIds[0]!);
  const status = async (id: number, state: string) =>
    assert.equal(
      (
        await patch(doctor, "/api/v1/appointments/" + id + "/status", {
          status: state,
        })
      ).status,
      200,
    );
  const directConfirm = await count(o.id, "Appointment updated");
  await status(aid, "CONFIRMED");
  assert.equal(await count(o.id, "Appointment updated"), directConfirm);
  assert.equal(
    (
      await patch(owner, "/api/v1/appointments/" + aid + "/reschedule", {
        slotId: slotIds[1],
      })
    ).status,
    200,
  );
  assert.equal(await count(o.id, "Appointment reschedule requested"), 0);
  assert.equal(await count(d.id, "Appointment reschedule requested"), 1); // unopted counterpart retains direct notice
  await status(aid, "CONFIRMED");
  assert.equal(
    (await patch(owner, "/api/v1/appointments/" + aid + "/cancel", {})).status,
    200,
  );
  assert.equal(await count(o.id, "Appointment cancelled"), 0);
  const a2 = await book(slotIds[2]!);
  await status(a2, "CONFIRMED");
  await status(a2, "CHECKED_IN");
  await status(a2, "IN_PROGRESS");
  assert.equal(
    (
      await post(doctor, "/api/v1/appointment-messages/" + a2, {
        message: "Fictional administrative message only",
      })
    ).status,
    201,
  );
  assert.equal(await count(o.id, "Demo appointment message"), 0);
  const draft = await post(doctor, "/api/v1/prescription-drafts/" + a2, {
    label: "Demo event draft",
    demoItem: "Demo fictional item",
    instructions: "Demo educational exercise",
  });
  assert.equal(draft.status, 201);
  const sharePath =
    "/api/v1/prescription-drafts/" + a2 + "/" + draft.body.data.id + "/share";
  assert.equal((await patch(doctor, sharePath, {})).status, 200);
  assert.equal((await patch(doctor, sharePath, {})).status, 409);
  assert.equal(await count(o.id, "Demo draft shared"), 0);
  const [catalog] = await rows<{ pharmacyId: number; medicineId: number }>(
    pool,
    "SELECT c.pharmacy_id AS pharmacyId,c.medicine_id AS medicineId FROM pharmacy_catalog c JOIN medicines m ON m.id=c.medicine_id AND m.is_demo=TRUE AND m.prescription_required=FALSE JOIN organizations org ON org.id=c.pharmacy_id AND org.is_demo=TRUE JOIN organization_members om ON om.organization_id=org.id WHERE om.user_id=? ORDER BY c.pharmacy_id,c.medicine_id LIMIT 1",
    [pharmacistId],
  );
  assert.ok(catalog);
  const order = await post(owner, "/api/v1/orders", {
    ...catalog,
    quantity: 1,
  });
  assert.equal(order.status, 201);
  assert.equal(
    (
      await patch(
        pharmacy,
        "/api/v1/orders/" + order.body.data.id + "/status",
        { status: "REVIEWED" },
      )
    ).status,
    200,
  );
  assert.equal(await count(o.id, "Demo pharmacy request created"), 0);
  assert.equal(await count(o.id, "Demo request updated"), 0);
  const [lc] = await rows<{ labId: number; testId: number }>(
    pool,
    "SELECT c.lab_id AS labId,c.test_id AS testId FROM lab_catalog c JOIN lab_tests l ON l.id=c.test_id AND l.is_demo=TRUE JOIN organizations org ON org.id=c.lab_id AND org.is_demo=TRUE JOIN organization_members om ON om.organization_id=org.id WHERE om.user_id=? ORDER BY c.lab_id,c.test_id LIMIT 1",
    [labUserId],
  );
  assert.ok(lc);
  const booking = await post(owner, "/api/v1/lab-bookings", {
    ...lc,
    requestedDate: todayIST(Date.now() + 86400000),
  });
  assert.equal(booking.status, 201);
  const rid = Number(booking.body.data.id);
  assert.equal(
    (
      await patch(lab, "/api/v1/lab-bookings/" + rid + "/status", {
        status: "REVIEWED",
      })
    ).status,
    200,
  );
  const report = await post(lab, "/api/v1/lab-bookings/" + rid + "/report", {
    title: "Demo event report",
    summary: "Fictional metadata only",
  });
  assert.equal(report.status, 201);
  assert.equal(
    (
      await patch(
        lab,
        "/api/v1/lab-bookings/" +
          rid +
          "/report/" +
          report.body.data.id +
          "/share",
        {},
      )
    ).status,
    200,
  );
  assert.equal(await count(o.id, "Demo lab metadata shared"), 0);
  const ticket = await post(owner, "/api/v1/support", {
    subject: "Demo event shared support",
    message: "Fictional administrative metadata",
    shareWithSupport: true,
  });
  assert.equal(ticket.status, 201);
  const tid = Number(ticket.body.data.id);
  assert.equal(
    (
      await patch(support, "/api/v1/support-workflow/" + tid, {
        action: "claim",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await patch(support, "/api/v1/support/" + tid + "/status", {
        status: "IN_PROGRESS",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await post(support, "/api/v1/support/" + tid + "/messages", {
        message: "Demo support response only",
      })
    ).status,
    201,
  );
  assert.equal(await count(o.id, "Support ticket updated"), 0);
  assert.equal(await count(o.id, "Support reply available"), 0);
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await post(request.agent(app), "/api/v1/auth/login", {
          email: o.email,
          password: "wrong-fictional-test-password",
        })
      ).status,
      401,
    );
  assert.equal(
    Number(
      (
        await rows<{ n: number }>(
          pool,
          "SELECT COUNT(*) n FROM demo_security_alerts WHERE user_id=? AND kind='REPEATED_FAILED_SIGNIN'",
          [o.id],
        )
      )[0]?.n,
    ),
    1,
  );
  assert.equal(await count(o.id, "Repeated demo sign-in failures"), 0);
  const history = (await owner.get(events)).body.data.items;
  const expected: Record<string, number> = {
    APPOINTMENT_CONFIRMED: 3,
    APPOINTMENT_RESCHEDULED: 1,
    APPOINTMENT_CANCELLED: 1,
    NEW_MESSAGE: 2,
    PRESCRIPTION_SHARED: 1,
    PHARMACY_REQUEST_UPDATED: 2,
    LAB_REPORT_SHARED: 1,
    SUPPORT_TICKET_UPDATED: 1,
    SECURITY_ALERT: 1,
  };
  for (const [kind, n] of Object.entries(expected))
    assert.equal(
      history.filter(
        (r: { event: string; status: string }) =>
          r.event === kind && r.status === "PENDING",
      ).length,
      n,
      kind,
    );
  assert.equal((await other.get(events)).body.data.items.length, 0);
  assert.equal(
    JSON.stringify(history).includes("Fictional administrative message only"),
    false,
  );
  const now = Date.now() + 2000;
  await runOwnerEventCheck(o.id, now);
  await runOwnerEventCheck(o.id, now + 2000);
  const delivered = (await owner.get(events)).body.data.items;
  for (const [kind, n] of Object.entries(expected))
    assert.equal(
      delivered.filter(
        (r: { event: string; status: string; attempts: number }) =>
          r.event === kind && r.status === "DELIVERED" && r.attempts === 1,
      ).length,
      n,
      kind,
    );
  assert.equal(
    Number(
      (
        await rows<{ n: number }>(
          pool,
          "SELECT COUNT(*) n FROM demo_event_outbox WHERE user_id=? AND status='DELIVERED'",
          [o.id],
        )
      )[0]?.n,
    ),
    Object.values(expected).reduce((a, b) => a + b, 0),
  );
  assert.equal(
    Number(
      (
        await rows<{ n: number }>(
          pool,
          "SELECT COUNT(*) n FROM demo_event_outbox WHERE user_id=?",
          [x.id],
        )
      )[0]?.n,
    ),
    0,
  );
});

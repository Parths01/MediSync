import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { randomUUID } from "node:crypto";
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
  admin = request.agent(app),
  patient = request.agent(app),
  origin = config.CLIENT_URL,
  base = "/api/v1",
  api = base + "/demo-hospital-admin";
const tag = randomUUID().slice(0, 8),
  day = (n = 0) =>
    new Date(Date.now() + 5.5 * 3600000 + n * 86400000)
      .toISOString()
      .slice(0, 10);
before(async () => {
  for (const [a, role] of [
    [admin, "hospital_admin"],
    [patient, "patient"],
  ] as const) {
    assert.equal(
      (
        await a
          .post(base + "/auth/login")
          .set("Origin", origin)
          .send({
            email: role + "@demo.invalid",
            password: process.env.DEMO_PASSWORD,
          })
      ).status,
      200,
    );
  }
});
after(() => pool.end());
test("scoped branch department workforce, operational gates, maintenance and overlapping training room schedule", async () => {
  assert.equal((await patient.get(api + "/organizations")).status, 403);
  const orgs = await admin.get(api + "/organizations");
  const hid = orgs.body.data.find(
      (o: { name: string }) => o.name === "Demo City Hospital",
    ).id,
    root = api + "/" + hid;
  assert.equal((await admin.get(api + "/900000001")).status, 404);
  const snapshot = await admin.get(root);
  assert.equal(snapshot.status, 200);
  const staff = snapshot.body.data.staff.find(
    (x: { role: string }) => x.role === "doctor",
  );
  assert.ok(staff);
  async function create(path: string, body: unknown) {
    const response = await admin
      .post(root + path)
      .set("Origin", origin)
      .send(body);
    assert.equal(response.status, 201);
    return Number(response.body.data.id);
  }
  const branch = await create("/branches", {
      label: "Demo Branch " + tag,
      city: "Pune",
    }),
    department = await create("/departments", {
      branchId: branch,
      label: "Demo Department " + tag,
      type: "administration",
    });
  assert.equal(
    (
      await admin
        .patch(root + "/staff-assignments/" + staff.id)
        .set("Origin", origin)
        .send({ branchId: branch, departmentId: department })
    ).status,
    200,
  );
  assert.equal(
    (
      await admin
        .patch(root + "/departments/" + department + "/archive")
        .set("Origin", origin)
        .send({ confirmArchive: true })
    ).status,
    409,
  );
  assert.equal(
    (
      await admin
        .patch(root + "/hours")
        .set("Origin", origin)
        .send({ day: 0, closed: false, opensAt: "09:00", closesAt: "17:00" })
    ).status,
    200,
  );
  assert.equal(
    (
      await admin
        .patch(root + "/hours")
        .set("Origin", origin)
        .send({ day: 0, closed: false, opensAt: "17:00", closesAt: "09:00" })
    ).status,
    400,
  );
  const closed = {
    appointmentsOpen: false,
    trainingIntakeOpen: false,
    staffSchedulingOpen: false,
  };
  assert.equal(
    (
      await admin
        .patch(root + "/settings")
        .set("Origin", origin)
        .send(closed)
    ).status,
    200,
  );
  try {
    const [dr] = await rows<{ id: number }>(
      pool,
      "SELECT id FROM doctors WHERE user_id=? AND organization_id=?",
      [staff.id, hid],
    );
    assert.ok(dr);
    const sl = await execute(
      pool,
      "INSERT INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 69 DAY),DATE_ADD(UTC_TIMESTAMP(),INTERVAL 69 DAY)+INTERVAL 30 MINUTE)",
      [dr.id],
    );
    assert.equal(
      (
        await patient
          .post(base + "/appointments")
          .set("Origin", origin)
          .send({
            slotId: sl.insertId,
            consultationType: "in_person",
            reason: "Demo closed gate test",
          })
      ).status,
      409,
    );
    const [bed] = await rows<{ id: number }>(
      pool,
      "SELECT b.id FROM hospital_beds b JOIN hospital_wards w ON w.id=b.ward_id WHERE w.hospital_id=? LIMIT 1",
      [hid],
    );
    assert.ok(bed);
    assert.equal(
      (
        await patient
          .post(base + "/hospital-intake")
          .set("Origin", origin)
          .send({
            hospitalId: hid,
            bedId: bed.id,
            requestedDate: day(5),
            notes: "Demo training gate test",
          })
      ).status,
      409,
    );
    assert.equal(
      (
        await admin
          .post(base + "/operational-tools/hospital/shifts")
          .set("Origin", origin)
          .send({
            organizationId: hid,
            staffId: staff.id,
            shiftDate: day(66),
            startTime: "12:00",
            endTime: "13:00",
          })
      ).status,
      409,
    );
  } finally {
    assert.equal(
      (
        await admin
          .patch(root + "/settings")
          .set("Origin", origin)
          .send({
            appointmentsOpen: true,
            trainingIntakeOpen: true,
            staffSchedulingOpen: true,
          })
      ).status,
      200,
    );
  }
  const equipment = await execute(
    pool,
    "INSERT INTO demo_hospital_equipment(hospital_id,label,category) VALUES(?,?,'office')",
    [hid, "Demo Equipment " + tag],
  );
  const maintenance = await create("/maintenance", {
    equipmentId: equipment.insertId,
    plannedDate: day(5),
  });
  assert.equal(
    (
      await admin
        .patch(
          base +
            "/operational-tools/hospital/equipment/" +
            equipment.insertId +
            "/status",
        )
        .set("Origin", origin)
        .send({ status: "RETIRED" })
    ).status,
    409,
  );
  assert.equal(
    (
      await admin
        .patch(root + "/maintenance/" + maintenance)
        .set("Origin", origin)
        .send({ status: "COMPLETED" })
    ).status,
    200,
  );
  assert.equal(
    (
      await admin
        .patch(root + "/maintenance/" + maintenance)
        .set("Origin", origin)
        .send({ status: "CANCELLED" })
    ).status,
    409,
  );
  const room = await create("/rooms", {
      branchId: branch,
      label: "Demo Room " + tag,
    }),
    session = await create("/room-sessions", {
      roomId: room,
      date: day(7),
      startsAt: "10:00",
      endsAt: "11:00",
    });
  assert.equal(
    (
      await admin
        .post(root + "/room-sessions")
        .set("Origin", origin)
        .send({
          roomId: room,
          date: day(7),
          startsAt: "10:30",
          endsAt: "11:30",
        })
    ).status,
    409,
  );
  assert.equal(
    (
      await admin
        .patch(root + "/room-sessions/" + session)
        .set("Origin", origin)
        .send({ status: "COMPLETED" })
    ).status,
    409,
  );
  assert.equal(
    (
      await admin
        .patch(root + "/rooms/" + room + "/archive")
        .set("Origin", origin)
        .send({ confirmArchive: true })
    ).status,
    409,
  );
  const current = await admin.get(root);
  const b = current.body.data.branches.find(
    (x: { id: number }) => x.id === branch,
  );
  assert.equal(Number(b.activeStaffCount), 1);
  assert.equal(Number(b.departmentCount), 1);
  assert.equal(Number(b.roomCount), 1);
  assert.ok(
    current.body.data.roomSessions.some(
      (x: { id: number; status: string }) =>
        x.id === session && x.status === "PLANNED",
    ),
  );
  assert.ok(
    !JSON.stringify(current.body.data).includes("Demo closed gate test"),
  );
  assert.equal(
    (
      await admin
        .patch(root + "/room-sessions/" + session)
        .set("Origin", origin)
        .send({ status: "CANCELLED" })
    ).status,
    200,
  );
  assert.equal(
    (
      await admin
        .delete(root + "/staff-assignments/" + staff.id)
        .set("Origin", origin)
    ).status,
    200,
  );
  for (const [kind, rid] of [
    ["rooms", room],
    ["departments", department],
    ["branches", branch],
  ] as const) {
    assert.equal(
      (
        await admin
          .patch(root + "/" + kind + "/" + rid + "/archive")
          .set("Origin", origin)
          .send({ confirmArchive: true })
      ).status,
      200,
    );
  }
  assert.equal(
    (await admin.get(root)).body.data.branches.find(
      (x: { id: number }) => x.id === branch,
    ).status,
    "ARCHIVED",
  );
});

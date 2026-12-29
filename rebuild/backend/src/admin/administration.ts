import { enqueueDemoEvent } from "../messaging/demo-event-delivery.js";
import { Router } from "express";
import { z } from "zod";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { config } from "../config/config.js";
import { fail, send } from "../http/errors.js";
import { id, date } from "../http/validation.js";
import { listQuery, scopedPage } from "../http/scoped-pagination.js";
export const waitlist = Router(),
  queue = Router(),
  auditSummary = Router();
for (const r of [waitlist, queue, auditSummary]) r.use(requireAuth);
const coordRoles = [
  "patient",
  "doctor",
  "hospital_admin",
  "receptionist",
] as const;
function requireDemo(u: User) {
  if (!u.isDemo || !config.ENABLE_DEMO_DATA)
    fail(403, "Synthetic administrative workflow only");
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND is_active=TRUE AND is_demo=TRUE AND role=? FOR UPDATE",
        [u.id, u.role],
      )
    ).length
  )
    fail(403, "Account inactive");
}
async function lockReviewerMembership(tx: Sql, u: User, orgId: number | null) {
  if (u.role === "hospital_admin" || u.role === "receptionist") {
    if (
      !(
        await rows(
          tx,
          "SELECT m.user_id FROM organization_members m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=? AND m.organization_id=? AND o.type='hospital' AND o.is_demo=TRUE FOR SHARE",
          [u.id, orgId],
        )
      ).length
    )
      fail(404, "Scoped administrative request not found");
  }
}
function scope(u: User, patient: string) {
  if (u.role === "patient") return { where: patient + "=?", args: [u.id] };
  if (u.role === "doctor") return { where: "d.user_id=?", args: [u.id] };
  return {
    where:
      "EXISTS(SELECT 1 FROM organization_members m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=? AND o.id=d.organization_id AND o.type='hospital' AND o.is_demo=TRUE)",
    args: [u.id],
  };
}
const visible =
  "p.is_active=TRUE AND p.is_demo=TRUE AND p.role='patient' AND du.is_active=TRUE AND du.is_demo=TRUE AND du.role='doctor' AND d.is_demo=TRUE";
const waitFrom =
  " FROM demo_appointment_waitlist w JOIN users p ON p.id=w.patient_id JOIN doctors d ON d.id=w.doctor_id JOIN users du ON du.id=d.user_id";
const queueFrom =
  " FROM demo_appointment_queue q JOIN appointments a ON a.id=q.appointment_id JOIN users p ON p.id=a.patient_id JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id JOIN users du ON du.id=d.user_id";
async function audit(
  tx: Sql,
  u: User,
  action: string,
  type: string,
  resource: number,
) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,?,?)",
    [u.id, action, type, String(resource)],
  );
}
function istDay(offset = 0) {
  return new Date(Date.now() + 5.5 * 3600000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
}
waitlist.get("/", async (req, res) => {
  const u = current(req, ...coordRoles);
  requireDemo(u);
  const s = scope(u, "w.patient_id");
  const data = await rows(
    pool,
    `SELECT w.id,d.id AS doctorId,du.display_name AS doctorName,DATE_FORMAT(w.requested_date,'%Y-%m-%d') AS requestedDate,w.status,CONCAT(DATE_FORMAT(w.created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt ${waitFrom} WHERE ${visible} AND ${s.where} ORDER BY w.created_at DESC,w.id DESC LIMIT 100`,
    s.args,
  );
  send(res, data);
});
waitlist.get("/page", async (req, res) => {
  const u = current(req, ...coordRoles);
  requireDemo(u);
  if (config.NODE_ENV === "production") fail(403, "Synthetic workspace only");
  const q = listQuery.parse(req.query);
  if (
    q.status &&
    !["all", "WAITING", "REVIEWED", "DECLINED", "CANCELLED"].includes(q.status)
  )
    fail(400, "Unsupported list status");
  const s = scope(u, "w.patient_id");
  const data = await transaction(async (tx) => {
    await active(tx, u);
    return scopedPage(
      tx,
      `SELECT w.id,d.id AS doctorId,du.display_name AS title,du.display_name AS doctorName,DATE_FORMAT(w.requested_date,'%Y-%m-%d') AS requestedDate,w.status,w.created_at AS observedAt ${waitFrom} WHERE ${visible} AND ${s.where}`,
      s.args,
      q,
      "x.id,x.title,x.doctorId,x.doctorName,x.requestedDate,x.status,CONCAT(DATE_FORMAT(x.observedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS observedAt",
    );
  });
  send(res, data);
});
waitlist.post("/", async (req, res) => {
  const u = current(req, "patient");
  requireDemo(u);
  const b = z
    .object({ doctorId: id, requestedDate: date })
    .strict()
    .parse(req.body);
  if (b.requestedDate < istDay() || b.requestedDate > istDay(90))
    fail(400, "Requested date must be within the next 90 IST days");
  const result = await transaction(async (tx) => {
    await active(tx, u);
    if (
      !(
        await rows(
          tx,
          "SELECT d.id FROM doctors d JOIN users u ON u.id=d.user_id WHERE d.id=? AND d.is_demo=TRUE AND u.is_active=TRUE AND u.is_demo=TRUE AND u.role='doctor' FOR SHARE",
          [b.doctorId],
        )
      ).length
    )
      fail(404, "Synthetic provider not found");
    const r = await execute(
      tx,
      "INSERT INTO demo_appointment_waitlist(patient_id,doctor_id,requested_date) VALUES(?,?,?)",
      [u.id, b.doctorId, b.requestedDate],
    );
    await audit(tx, u, "create", "demo_waitlist", r.insertId);
    return r.insertId;
  });
  send(
    res,
    { id: result },
    "Demo waitlist request recorded; no booking or automatic reservation",
    201,
  );
});
waitlist.patch("/:id/status", async (req, res) => {
  const u = current(req, ...coordRoles);
  requireDemo(u);
  const target = id.parse(req.params.id);
  const b = z
      .object({ status: z.enum(["REVIEWED", "DECLINED", "CANCELLED"]) })
      .strict()
      .parse(req.body),
    s = scope(u, "w.patient_id");
  await transaction(async (tx) => {
    await active(tx, u);
    const [r] = await rows<{
      status: string;
      requestedDate: string;
      patientId: number;
      orgId: number | null;
    }>(
      tx,
      `SELECT w.status,w.patient_id AS patientId,d.organization_id AS orgId,DATE_FORMAT(w.requested_date,'%Y-%m-%d') AS requestedDate ${waitFrom} WHERE w.id=? AND ${visible} AND ${s.where} FOR UPDATE`,
      [target, ...s.args],
    );
    if (!r) fail(404, "Waitlist request not found");
    await lockReviewerMembership(tx, u, r.orgId);
    const allowed =
      u.role === "patient"
        ? b.status === "CANCELLED" && ["WAITING", "REVIEWED"].includes(r.status)
        : r.status === "WAITING" && ["REVIEWED", "DECLINED"].includes(b.status);
    if (!allowed) fail(409, "Invalid administrative waitlist transition");
    if (b.status === "REVIEWED" && r.requestedDate < istDay())
      fail(409, "Requested date has passed");
    await execute(
      tx,
      "UPDATE demo_appointment_waitlist SET status=? WHERE id=?",
      [b.status, target],
    );
    await audit(
      tx,
      u,
      "status_" + b.status.toLowerCase(),
      "demo_waitlist",
      target,
    );
    await enqueueDemoEvent(
      tx,
      Number(r.patientId),
      "WAITLIST_STATUS",
      target + ":" + b.status,
    );
  });
  send(res, null, "Demo waitlist status updated; no appointment reserved");
});
queue.get("/", async (req, res) => {
  const u = current(req, ...coordRoles);
  requireDemo(u);
  const s = scope(u, "a.patient_id");
  send(
    res,
    await rows(
      pool,
      `SELECT q.id,a.id AS appointmentId,d.id AS doctorId,du.display_name AS doctorName,CONCAT(DATE_FORMAT(sl.starts_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS startsAt,q.status,CONCAT(DATE_FORMAT(q.created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt ${queueFrom} WHERE ${visible} AND ${s.where} ORDER BY (q.status IN ('WAITING','CALLED')) DESC, CASE WHEN q.status IN ('WAITING','CALLED') THEN q.created_at END ASC,q.created_at DESC,q.id DESC LIMIT 100`,
      s.args,
    ),
  );
});
queue.post("/", async (req, res) => {
  const u = current(req, "patient");
  requireDemo(u);
  const b = z.object({ appointmentId: id }).strict().parse(req.body);
  const result = await transaction(async (tx) => {
    await active(tx, u);
    const [a] = await rows<{ status: string }>(
      tx,
      `SELECT a.status FROM appointments a JOIN users p ON p.id=a.patient_id JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id JOIN users du ON du.id=d.user_id WHERE a.id=? AND a.patient_id=? AND ${visible} FOR UPDATE`,
      [b.appointmentId, u.id],
    );
    if (!a) fail(404, "Own synthetic appointment not found");
    if (!["CONFIRMED", "CHECKED_IN"].includes(a.status))
      fail(409, "Queue requires a confirmed or checked-in demo appointment");
    if (
      (
        await rows(
          tx,
          "SELECT id FROM demo_appointment_queue WHERE appointment_id=? AND status='COMPLETED' FOR UPDATE",
          [b.appointmentId],
        )
      ).length
    )
      fail(409, "This appointment's administrative exercise is complete");
    const r = await execute(
      tx,
      "INSERT INTO demo_appointment_queue(appointment_id) VALUES(?)",
      [b.appointmentId],
    );
    await audit(tx, u, "join", "demo_queue", r.insertId);
    return r.insertId;
  });
  send(
    res,
    { id: result },
    "Demo administrative queue joined; no appointment status or care guarantee",
    201,
  );
});
queue.patch("/:id/status", async (req, res) => {
  const u = current(req, ...coordRoles);
  requireDemo(u);
  const target = id.parse(req.params.id);
  const b = z
      .object({ status: z.enum(["CALLED", "COMPLETED", "CANCELLED"]) })
      .strict()
      .parse(req.body),
    s = scope(u, "a.patient_id");
  await transaction(async (tx) => {
    await active(tx, u);
    const [r] = await rows<{
      status: string;
      appointmentStatus: string;
      patientId: number;
      orgId: number | null;
    }>(
      tx,
      `SELECT q.status,a.patient_id AS patientId,d.organization_id AS orgId,a.status AS appointmentStatus ${queueFrom} WHERE q.id=? AND ${visible} AND ${s.where} FOR UPDATE`,
      [target, ...s.args],
    );
    if (!r) fail(404, "Queue entry not found");
    await lockReviewerMembership(tx, u, r.orgId);
    const allowed =
      u.role === "patient"
        ? r.status === "WAITING" && b.status === "CANCELLED"
        : (r.status === "WAITING" &&
            ["CALLED", "CANCELLED"].includes(b.status)) ||
          (r.status === "CALLED" &&
            ["COMPLETED", "CANCELLED"].includes(b.status));
    if (!allowed) fail(409, "Invalid administrative queue transition");
    if (
      b.status === "CALLED" &&
      !["CONFIRMED", "CHECKED_IN", "IN_PROGRESS"].includes(r.appointmentStatus)
    )
      fail(409, "Appointment no longer eligible for queue call");
    await execute(tx, "UPDATE demo_appointment_queue SET status=? WHERE id=?", [
      b.status,
      target,
    ]);
    await audit(
      tx,
      u,
      "status_" + b.status.toLowerCase(),
      "demo_queue",
      target,
    );
    await enqueueDemoEvent(
      tx,
      Number(r.patientId),
      "QUEUE_STATUS",
      target + ":" + b.status,
    );
  });
  send(
    res,
    null,
    "Demo queue status updated; no clinical or appointment status changed",
  );
});
auditSummary.get("/", async (req, res) => {
  const u = current(req, "super_admin");
  requireDemo(u);
  const { periodDays } = z
    .object({
      periodDays: z.enum(["7", "30", "90"]).default("30").transform(Number),
    })
    .strict()
    .parse(req.query);
  const start = new Date(
    Date.parse(istDay() + "T00:00:00+05:30") - (periodDays - 1) * 86400000,
  )
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
  const onlyDemo =
    " JOIN users u ON u.id=a.actor_id AND u.is_demo=TRUE WHERE a.created_at>=? AND a.created_at<=UTC_TIMESTAMP()";
  const groups = await rows<{
    resourceType: string;
    action: string;
    count: number;
  }>(
    pool,
    "SELECT a.resource_type AS resourceType,a.action,COUNT(*) AS count FROM audit_logs a" +
      onlyDemo +
      " GROUP BY a.resource_type,a.action ORDER BY count DESC,a.resource_type,a.action LIMIT 500",
    [start],
  );
  const daily = await rows<{ date: string; count: number }>(
    pool,
    "SELECT DATE_FORMAT(DATE_ADD(a.created_at,INTERVAL 330 MINUTE),'%Y-%m-%d') AS date,COUNT(*) AS count FROM audit_logs a" +
      onlyDemo +
      " GROUP BY date ORDER BY date",
    [start],
  );
  const loginEvents = await rows<{ event: string; count: number }>(
    pool,
    "SELECT h.event,COUNT(*) AS count FROM login_history h JOIN users u ON u.id=h.user_id AND u.is_demo=TRUE WHERE h.created_at>=? AND h.created_at<=UTC_TIMESTAMP() GROUP BY h.event ORDER BY h.event",
    [start],
  );
  const numeric = <T extends { count: number }>(list: T[]) =>
    list.map((x) => ({ ...x, count: Number(x.count) }));
  send(res, {
    periodDays,
    groups: numeric(groups),
    daily: numeric(daily),
    loginEvents: numeric(loginEvents),
  });
});

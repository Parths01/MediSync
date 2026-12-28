import { Router } from "express";
import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { transaction, rows, execute, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id, date } from "../http/validation.js";

export const providerCalendar = Router(),
  demoCheckin = Router();
providerCalendar.use(requireAuth);
demoCheckin.use(requireAuth);
const dayMs = 86400000;
function demo(u: User) {
  if (!config.ENABLE_DEMO_DATA || !u.isDemo || config.NODE_ENV === "production")
    fail(403, "Synthetic calendar and check-in exercise only");
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role=? AND is_active=TRUE AND is_demo=TRUE FOR UPDATE",
        [u.id, u.role],
      )
    ).length
  )
    fail(403, "Account inactive");
}
async function ownDoctor(tx: Sql, u: User) {
  await active(tx, u);
  const [d] = await rows<{ id: number }>(
    tx,
    "SELECT id FROM doctors WHERE user_id=? AND is_demo=TRUE FOR UPDATE",
    [u.id],
  );
  if (!d) fail(404, "Own synthetic provider not found");
  return Number(d.id);
}
async function audit(
  tx: Sql,
  u: User,
  action: string,
  resource: string,
  rid: number,
) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,?,?)",
    [u.id, action, resource, String(rid)],
  );
}
const iso = (expr: string) =>
  `CONCAT(DATE_FORMAT(${expr},'%Y-%m-%dT%H:%i:%s'),'Z')`;
providerCalendar.get("/", async (req, res) => {
  const u = current(req, "doctor");
  demo(u);
  const q = z.object({ from: date, to: date }).strict().parse(req.query);
  const start = Date.parse(q.from),
    end = Date.parse(q.to);
  if (end < start || end - start > 30 * dayMs)
    fail(400, "Choose an inclusive IST range of at most 31 days");
  const data = await transaction(async (tx) => {
    const doctorId = await ownDoctor(tx, u);
    const slots = await rows<{
      id: number;
      date: string;
      startsAt: string;
      endsAt: string;
      enabled: number;
      appointmentStatus: string | null;
      consultationType: string | null;
    }>(
      tx,
      `SELECT sl.id,DATE_FORMAT(DATE_ADD(sl.starts_at,INTERVAL 330 MINUTE),'%Y-%m-%d') AS date,${iso("sl.starts_at")} AS startsAt,${iso("sl.ends_at")} AS endsAt,sl.enabled,CASE WHEN p.id IS NOT NULL THEN a.status ELSE NULL END AS appointmentStatus,CASE WHEN p.id IS NOT NULL THEN a.consultation_type ELSE NULL END AS consultationType FROM appointment_slots sl LEFT JOIN appointments a ON a.active_slot=sl.id LEFT JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE AND p.role='patient' WHERE sl.doctor_id=? AND sl.starts_at>=DATE_SUB(?,INTERVAL 330 MINUTE) AND sl.starts_at<DATE_SUB(DATE_ADD(?,INTERVAL 1 DAY),INTERVAL 330 MINUTE) ORDER BY sl.starts_at,sl.id LIMIT 2001 FOR SHARE`,
      [doctorId, q.from, q.to],
    );
    if (slots.length > 2000)
      fail(409, "Calendar too dense; select a smaller date range");
    const leaves = await rows<{ from: string; to: string }>(
      tx,
      "SELECT DATE_FORMAT(start_date,'%Y-%m-%d') AS `from`,DATE_FORMAT(end_date,'%Y-%m-%d') AS `to` FROM demo_provider_leaves WHERE doctor_id=? AND status='ACTIVE' AND start_date<=? AND end_date>=? ORDER BY start_date LIMIT 32 FOR SHARE",
      [doctorId, q.to, q.from],
    );
    const dates = new Set<string>();
    for (const l of leaves)
      for (
        let d = Math.max(start, Date.parse(l.from));
        d <= Math.min(end, Date.parse(l.to));
        d += dayMs
      )
        dates.add(new Date(d).toISOString().slice(0, 10));
    await audit(tx, u, "read", "demo_provider_calendar", doctorId);
    return {
      from: q.from,
      to: q.to,
      slots: slots.map((s) => ({
        ...s,
        id: Number(s.id),
        enabled: Boolean(s.enabled),
      })),
      leaveDates: [...dates].sort(),
    };
  });
  send(res, data);
});
providerCalendar.patch("/slots/:id", async (req, res) => {
  const u = current(req, "doctor");
  demo(u);
  const sid = id.parse(req.params.id),
    b = z.object({ enabled: z.boolean() }).strict().parse(req.body);
  const data = await transaction(async (tx) => {
    const doctorId = await ownDoctor(tx, u);
    const [slot] = await rows<{ future: number }>(
      tx,
      "SELECT starts_at>UTC_TIMESTAMP() AS future FROM appointment_slots WHERE id=? AND doctor_id=? FOR UPDATE",
      [sid, doctorId],
    );
    if (!slot) fail(404, "Own synthetic slot not found");
    if (
      !b.enabled &&
      (
        await rows(
          tx,
          "SELECT id FROM appointments WHERE active_slot=? FOR UPDATE",
          [sid],
        )
      ).length
    )
      fail(409, "Active booking prevents disabling slot");
    if (b.enabled) {
      if (Number(slot.future) !== 1) fail(409, "Past slots cannot be enabled");
      if (
        (
          await rows(
            tx,
            "SELECT l.id FROM demo_provider_leaves l JOIN appointment_slots sl ON sl.doctor_id=l.doctor_id WHERE sl.id=? AND l.status='ACTIVE' AND sl.starts_at<DATE_SUB(DATE_ADD(l.end_date,INTERVAL 1 DAY),INTERVAL 330 MINUTE) AND sl.ends_at>DATE_SUB(l.start_date,INTERVAL 330 MINUTE) FOR SHARE",
            [sid],
          )
        ).length
      )
        fail(409, "Demo leave prevents enabling slot");
    }
    await execute(
      tx,
      "UPDATE appointment_slots SET enabled=? WHERE id=? AND doctor_id=?",
      [b.enabled, sid, doctorId],
    );
    await audit(
      tx,
      u,
      b.enabled ? "enable" : "disable",
      "demo_calendar_slot",
      sid,
    );
    return { id: sid, enabled: b.enabled };
  });
  send(res, data, "Synthetic slot updated");
});

const tokenShape = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const confirm = z.object({ confirmedDemo: z.literal(true) }).strict();
// Domain-separated subkey: neither JWTs nor other account-action tokens can
// be accepted in this one-time check-in context.
const digest = (raw: string) =>
  createHmac(
    "sha256",
    createHmac("sha256", config.JWT_REFRESH_SECRET)
      .update("medisync:demo-checkin:v1:key")
      .digest(),
  )
    .update(raw)
    .digest("hex");
type Appointment = {
  appointmentId: number;
  slotId: number;
  patientId: number;
  providerId: number;
  organizationId: number | null;
  status: string;
  eligible: number;
  expiry: string;
};
const appointmentSql = `SELECT a.id AS appointmentId,a.slot_id AS slotId,a.patient_id AS patientId,d.user_id AS providerId,d.organization_id AS organizationId,a.status,(sl.enabled=TRUE AND UTC_TIMESTAMP()>=DATE_SUB(sl.starts_at,INTERVAL 30 MINUTE) AND UTC_TIMESTAMP()<sl.ends_at AND DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE))=DATE(DATE_ADD(sl.starts_at,INTERVAL 330 MINUTE))) AS eligible,${iso("LEAST(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 10 MINUTE),sl.ends_at,DATE_SUB(DATE_ADD(DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE)),INTERVAL 1 DAY),INTERVAL 330 MINUTE))")} AS expiry FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE AND p.role='patient' JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.is_active=TRUE AND du.role='doctor'`;
async function getAppointment(tx: Sql, aid: number, ownerId?: number) {
  const [a] = await rows<Appointment>(
    tx,
    appointmentSql +
      " WHERE a.id=?" +
      (ownerId === undefined ? "" : " AND a.patient_id=?") +
      " FOR UPDATE",
    ownerId === undefined ? [aid] : [aid, ownerId],
  );
  if (!a) fail(404, "Eligible synthetic appointment not found");
  return a;
}
function requireWindow(a: Appointment) {
  if (a.status !== "CONFIRMED" || Number(a.eligible) !== 1)
    fail(409, "Confirmed appointment outside the demo check-in window");
}
demoCheckin.post("/appointments/:id/token", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  confirm.parse(req.body);
  const aid = id.parse(req.params.id);
  const result = await transaction(async (tx) => {
    await active(tx, u);
    const a = await getAppointment(tx, aid, u.id);
    requireWindow(a);
    const token = randomBytes(32).toString("base64url"),
      hash = digest(token);
    const expiry = a.expiry.replace("T", " ").replace("Z", "");
    const existing = await rows(
      tx,
      "SELECT appointment_id FROM demo_checkin_tokens WHERE appointment_id=? FOR UPDATE",
      [aid],
    );
    if (existing.length)
      await execute(
        tx,
        "UPDATE demo_checkin_tokens SET slot_id=?,token_hash=?,expires_at=?,consumed_at=NULL,revoked_at=NULL,created_at=UTC_TIMESTAMP() WHERE appointment_id=?",
        [a.slotId, hash, expiry, aid],
      );
    else
      await execute(
        tx,
        "INSERT INTO demo_checkin_tokens(appointment_id,slot_id,token_hash,expires_at) VALUES(?,?,?,?)",
        [aid, a.slotId, hash, expiry],
      );
    await audit(tx, u, "issue", "demo_checkin_appointment", aid);
    return { token, expiresAt: a.expiry };
  });
  res.set("Cache-Control", "no-store");
  send(res, result, "One-time synthetic check-in token issued");
});
demoCheckin.patch("/appointments/:id/revoke", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  z.object({}).strict().parse(req.body);
  const aid = id.parse(req.params.id);
  await transaction(async (tx) => {
    await active(tx, u);
    if (
      !(
        await rows(
          tx,
          "SELECT a.id FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE WHERE a.id=? AND a.patient_id=? FOR UPDATE",
          [aid, u.id],
        )
      ).length
    )
      fail(404, "Own synthetic appointment not found");
    await execute(
      tx,
      "UPDATE demo_checkin_tokens SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE appointment_id=? AND consumed_at IS NULL",
      [aid],
    );
    await audit(tx, u, "revoke", "demo_checkin_appointment", aid);
  });
  send(res, { revoked: true }, "Synthetic check-in token revoked");
});
demoCheckin.post("/consume", async (req, res) => {
  const u = current(req, "doctor", "receptionist");
  demo(u);
  const b = z
    .object({ token: tokenShape, confirmedDemo: z.literal(true) })
    .strict()
    .parse(req.body);
  const hash = digest(b.token);
  const result = await transaction(async (tx) => {
    await active(tx, u);
    // Non-locking digest lookup first; lock appointment before token as issue,
    // revoke and reschedule do, then recheck digest and validity under lock.
    const [lookup] = await rows<{ appointmentId: number }>(
      tx,
      "SELECT appointment_id AS appointmentId FROM demo_checkin_tokens WHERE token_hash=?",
      [hash],
    );
    if (!lookup) fail(404, "Valid synthetic token not found");
    const aid = Number(lookup.appointmentId),
      a = await getAppointment(tx, aid);
    if (u.role === "doctor") {
      if (Number(a.providerId) !== u.id)
        fail(404, "Valid synthetic token not found");
    } else if (
      a.organizationId === null ||
      !(
        await rows(
          tx,
          "SELECT m.user_id FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.type='hospital' AND o.is_demo=TRUE WHERE m.user_id=? AND m.organization_id=? FOR UPDATE",
          [u.id, a.organizationId],
        )
      ).length
    )
      fail(404, "Valid synthetic token not found");
    const [v] = await rows<{ slotId: number }>(
      tx,
      "SELECT slot_id AS slotId FROM demo_checkin_tokens WHERE appointment_id=? AND token_hash=? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP() FOR UPDATE",
      [aid, hash],
    );
    if (!v || Number(v.slotId) !== Number(a.slotId))
      fail(404, "Valid synthetic token not found");
    requireWindow(a);
    const consume = await execute(
      tx,
      "UPDATE demo_checkin_tokens SET consumed_at=UTC_TIMESTAMP() WHERE appointment_id=? AND token_hash=? AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP()",
      [aid, hash],
    );
    if (consume.affectedRows !== 1)
      fail(409, "Synthetic token no longer valid");
    const update = await execute(
      tx,
      "UPDATE appointments SET status='CHECKED_IN' WHERE id=? AND slot_id=? AND status='CONFIRMED'",
      [aid, a.slotId],
    );
    if (update.affectedRows !== 1) fail(409, "Synthetic appointment changed");
    await audit(tx, u, "consume", "demo_checkin_appointment", aid);
    return { appointmentId: aid, status: "CHECKED_IN" };
  });
  res.set("Cache-Control", "no-store");
  send(
    res,
    result,
    "Synthetic check-in exercise recorded; no real arrival or care implied",
  );
});

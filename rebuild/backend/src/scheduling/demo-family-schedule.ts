import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { transaction, rows, execute, type Sql } from "../db/database.js";
import { ApiError, fail, send } from "../http/errors.js";
import { id, date } from "../http/validation.js";
import { todayIST } from "../patients/patient-extended.js";
import { bookOwnAppointment } from "./appointments.js";
export const demoFamilySchedule = Router();
demoFamilySchedule.use(requireAuth);
const numericId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const grantInput = z
  .object({
    delegateEmail: z
      .string()
      .trim()
      .max(255)
      .regex(/^[A-Za-z0-9._+-]+@demo\.invalid$/i)
      .transform((x) => x.toLowerCase()),
    expiresAt: z.iso.datetime({ offset: true }),
    confirmedTraining: z.literal(true),
  })
  .strict();
const bookingInput = z
  .object({
    slotId: numericId,
    consultationType: z.enum(["in_person", "online"]),
    confirmedTraining: z.literal(true),
  })
  .strict();
const markerInput = z
  .object({
    kind: z.enum(["vaccination", "medicine"]),
    plannedDate: date,
    confirmedTraining: z.literal(true),
  })
  .strict();
const markerStatus = z
  .object({ status: z.enum(["RECORDED", "CANCELLED"]) })
  .strict();
const stamp = (c: string) =>
  `CONCAT(DATE_FORMAT(${c},'%Y-%m-%dT%H:%i:%s'),'Z')`;
type Family = {
  id: number;
  ownerId: number;
  name: string;
  relationship: string;
  ageBand: string;
};
type Grant = {
  id: number;
  delegateDisplayName: string;
  expiresAt: string;
  revokedAt: string | null;
};
type Marker = {
  id: number;
  kind: "vaccination" | "medicine";
  plannedDate: string;
  status: "PLANNED" | "RECORDED" | "CANCELLED";
};
const grantSelect = `SELECT g.id,u.display_name AS delegateDisplayName,${stamp("g.expires_at")} AS expiresAt,${stamp("g.revoked_at")} AS revokedAt FROM demo_family_grants g JOIN users u ON u.id=g.delegate_id AND u.is_demo=TRUE AND u.role='patient'`;
const markerSelect =
  "SELECT id,kind,DATE_FORMAT(planned_date,'%Y-%m-%d') AS plannedDate,status FROM demo_family_schedule_markers";
const grantView = (g: Grant) => ({ ...g, id: Number(g.id) });
const markerView = (m: Marker) => ({ ...m, id: Number(m.id) });
function demo(u: User) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Fictional family scheduling only");
}
async function active(tx: Sql, uid: number, write: boolean) {
  return (
    (
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND is_active=TRUE AND is_demo=TRUE AND role='patient'" +
          (write ? " FOR UPDATE" : " FOR SHARE"),
        [uid],
      )
    ).length === 1
  );
}
// Lock the actor/owner (and explicit delegate target if granting) in numeric
// order, then verify the same family and grant under lock. Never act on a
// grant or owner inferred from the initial nonlocking discovery.
export async function familyBookingAccess(
  tx: Sql,
  u: User,
  fid: number,
  write = true,
  ownerOnly = false,
  additional?: number,
) {
  const [hint] = await rows<{ ownerId: number }>(
    tx,
    "SELECT owner_id AS ownerId FROM family_profiles WHERE id=? AND is_demo=TRUE",
    [fid],
  );
  if (!hint || (ownerOnly && Number(hint.ownerId) !== u.id))
    fail(404, "Fictional family member unavailable");
  const ownerId = Number(hint.ownerId);
  for (const uid of [
    ...new Set([
      u.id,
      ownerId,
      ...(additional === undefined ? [] : [additional]),
    ]),
  ].sort((a, b) => a - b))
    if (!(await active(tx, uid, write)))
      fail(404, "Fictional family member or active delegate unavailable");
  const lock = write ? " FOR UPDATE" : " FOR SHARE";
  const [f] = await rows<Family>(
    tx,
    "SELECT id,owner_id AS ownerId,name,relationship,age_band AS ageBand FROM family_profiles WHERE id=? AND owner_id=? AND is_demo=TRUE" +
      lock,
    [fid, ownerId],
  );
  if (!f) fail(404, "Fictional family member unavailable");
  if (ownerId === u.id)
    return {
      family: f,
      grantId: null as number | null,
      grantExpiresAt: null as string | null,
      access: "OWNER" as "OWNER" | "DELEGATE",
    };
  const [g] = await rows<{ id: number; expiresAt: string }>(
    tx,
    `SELECT id,${stamp("expires_at")} AS expiresAt FROM demo_family_grants WHERE family_id=? AND delegate_id=? AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP() ORDER BY id DESC LIMIT 1` +
      lock,
    [fid, u.id],
  );
  if (!g || ownerOnly) fail(404, "Fictional family member unavailable");
  return {
    family: f,
    grantId: Number(g.id),
    grantExpiresAt: g.expiresAt,
    access: "DELEGATE" as const,
  };
}
async function requireCurrentGrant(tx: Sql, grantId: number | null) {
  if (
    grantId !== null &&
    !(
      await rows(
        tx,
        "SELECT id FROM demo_family_grants WHERE id=? AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP() FOR SHARE",
        [grantId],
      )
    ).length
  )
    fail(404, "Fictional family member unavailable");
}
async function audit(
  tx: Sql,
  u: User,
  action: string,
  type: string,
  rid: number,
) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,?,?)",
    [u.id, action, type, String(rid)],
  );
}
async function memberView(tx: Sql, u: User, fid: number) {
  const a = await familyBookingAccess(tx, u, fid, false);
  const grants =
    a.access === "OWNER"
      ? await rows<Grant>(
          tx,
          grantSelect +
            " WHERE g.family_id=? ORDER BY g.id DESC LIMIT 100 FOR SHARE",
          [fid],
        )
      : [];
  // Do not expose a delegate's ordinary appointment to the owner or anyone
  // else after the exact grant that authorized linkage expires or is revoked.
  const bookings = await rows<{
    appointmentId: number;
    actorId: number;
    startsAt: string;
    endsAt: string;
    status: string;
  }>(
    tx,
    `SELECT a.id AS appointmentId,a.patient_id AS actorId,${stamp("sl.starts_at")} AS startsAt,${stamp("sl.ends_at")} AS endsAt,a.status FROM demo_family_bookings b JOIN appointments a ON a.id=b.appointment_id JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.is_active=TRUE JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE AND p.role='patient' LEFT JOIN demo_family_grants g ON g.id=b.grant_id AND g.family_id=b.family_id AND g.delegate_id=a.patient_id WHERE b.family_id=? AND ((b.grant_id IS NULL AND a.patient_id=?) OR (g.id IS NOT NULL AND g.revoked_at IS NULL AND g.expires_at>UTC_TIMESTAMP())) ORDER BY sl.starts_at DESC,a.id DESC LIMIT 100 FOR SHARE`,
    [fid, a.family.ownerId],
  );
  const markers = await rows<Marker>(
    tx,
    markerSelect +
      " WHERE family_id=? ORDER BY planned_date DESC,id DESC LIMIT 100 FOR SHARE",
    [fid],
  );
  await requireCurrentGrant(tx, a.grantId);
  return {
    familyId: fid,
    name: a.family.name,
    relationship: a.family.relationship,
    ageBand: a.family.ageBand,
    access: a.access,
    grantExpiresAt: a.grantExpiresAt,
    grants: grants.map(grantView),
    bookings: bookings.map((b) => ({
      appointmentId: Number(b.appointmentId),
      createdBySelf: Number(b.actorId) === u.id,
      startsAt: b.startsAt,
      endsAt: b.endsAt,
      status: b.status,
    })),
    markers: markers.map(markerView),
  };
}
demoFamilySchedule.get("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  z.object({}).strict().parse(req.query);
  const members = await transaction(async (tx) => {
    if (!(await active(tx, u.id, false))) fail(403, "Demo patient unavailable");
    const found = await rows<{ id: number }>(
      tx,
      "SELECT f.id FROM family_profiles f JOIN users owner ON owner.id=f.owner_id AND owner.is_demo=TRUE AND owner.is_active=TRUE AND owner.role='patient' WHERE f.is_demo=TRUE AND (f.owner_id=? OR EXISTS(SELECT 1 FROM demo_family_grants g WHERE g.family_id=f.id AND g.delegate_id=? AND g.revoked_at IS NULL AND g.expires_at>UTC_TIMESTAMP())) ORDER BY f.id DESC LIMIT 50",
      [u.id, u.id],
    );
    return found.map((x) => Number(x.id));
  });
  const data = [];
  // Each member rechecked under its own transaction; a revoked/expired grant
  // between discovery and access is omitted, never returned.
  for (const fid of members) {
    try {
      data.push(await transaction((tx) => memberView(tx, u, fid)));
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
    }
  }
  send(res, { members: data });
});
demoFamilySchedule.post("/members/:id/delegates", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const fid = id.parse(req.params.id),
    b = grantInput.parse(req.body);
  const expiration = Date.parse(b.expiresAt);
  if (
    !Number.isFinite(expiration) ||
    expiration <= Date.now() ||
    expiration > Date.now() + 30 * 86400000
  )
    fail(400, "Choose a fictional access expiry within 30 days");
  const data = await transaction(async (tx) => {
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM family_profiles WHERE id=? AND owner_id=? AND is_demo=TRUE",
          [fid, u.id],
        )
      ).length
    )
      fail(404, "Fictional family member unavailable");
    const [target] = await rows<{ id: number }>(
      tx,
      "SELECT id FROM users WHERE email=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE",
      [b.delegateEmail],
    );
    if (!target || Number(target.id) === u.id)
      fail(404, "Existing active synthetic patient delegate unavailable");
    const delegateId = Number(target.id);
    await familyBookingAccess(tx, u, fid, true, true, delegateId);
    // Revalidate exact email now that account row is locked.
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM users WHERE id=? AND email=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE FOR SHARE",
          [delegateId, b.delegateEmail],
        )
      ).length
    )
      fail(404, "Existing active synthetic patient delegate unavailable");
    if (
      (
        await rows(
          tx,
          "SELECT id FROM demo_family_grants WHERE family_id=? AND delegate_id=? AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP() FOR UPDATE",
          [fid, delegateId],
        )
      ).length
    )
      fail(409, "A current fictional delegate grant already exists");
    const [count] = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) AS n FROM demo_family_grants WHERE family_id=?",
      [fid],
    );
    if (Number(count?.n ?? 0) >= 100)
      fail(409, "Fictional grant history limit reached");
    const exp = new Date(expiration)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
    const r = await execute(
      tx,
      "INSERT INTO demo_family_grants(family_id,delegate_id,expires_at) VALUES(?,?,?)",
      [fid, delegateId, exp],
    );
    await audit(tx, u, "grant", "demo_family_grant", r.insertId);
    const [g] = await rows<Grant>(
      tx,
      grantSelect + " WHERE g.id=? AND g.family_id=?",
      [r.insertId, fid],
    );
    if (!g) fail(503, "Fictional grant unavailable");
    return grantView(g);
  });
  send(
    res,
    data,
    "Fictional schedule access granted; no guardian or medical authority",
    201,
  );
});
demoFamilySchedule.patch(
  "/members/:id/delegates/:grantId/revoke",
  async (req, res) => {
    const u = current(req, "patient");
    demo(u);
    const fid = id.parse(req.params.id),
      gid = id.parse(req.params.grantId);
    z.object({}).strict().parse(req.body);
    await transaction(async (tx) => {
      await familyBookingAccess(tx, u, fid, true, true);
      const r = await execute(
        tx,
        "UPDATE demo_family_grants SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE id=? AND family_id=?",
        [gid, fid],
      );
      if (!r.affectedRows) fail(404, "Fictional delegate grant unavailable");
      await audit(tx, u, "revoke", "demo_family_grant", gid);
    });
    send(res, { revoked: true }, "Fictional family scope revoked");
  },
);
export async function bookFamilyAppointment(
  tx: Sql,
  u: User,
  fid: number,
  b: { slotId: number; consultationType: "in_person" | "online" },
) {
  const a = await familyBookingAccess(tx, u, fid);
  const existing = await rows(
    tx,
    "SELECT appointment_id FROM demo_family_bookings WHERE family_id=? ORDER BY appointment_id LIMIT 100 FOR UPDATE",
    [fid],
  );
  if (existing.length >= 100)
    fail(409, "Fictional family booking history limit reached");
  // The authenticated actor is always the actual patient account on this
  // synthetic appointment; family linkage never changes clinical ownership.
  if (
    !(
      await rows(
        tx,
        "SELECT sl.id FROM appointment_slots sl JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.role='doctor' AND du.is_demo=TRUE AND du.is_active=TRUE WHERE sl.id=? FOR UPDATE",
        [b.slotId],
      )
    ).length
  )
    fail(404, "Synthetic provider slot unavailable");
  const appointmentId = await bookOwnAppointment(tx, u, {
    slotId: b.slotId,
    consultationType: b.consultationType,
    reason: "Demo fictional family scheduling exercise",
  });
  await execute(
    tx,
    "INSERT INTO demo_family_bookings(appointment_id,family_id,grant_id) VALUES(?,?,?)",
    [appointmentId, fid, a.grantId],
  );
  await requireCurrentGrant(tx, a.grantId);
  await audit(tx, u, "link_booking", "demo_family_booking", appointmentId);
  return { appointmentId, status: "PENDING" };
}

demoFamilySchedule.post("/members/:id/bookings", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const fid = id.parse(req.params.id),
    b = bookingInput.parse(req.body);
  const data = await transaction((tx) => bookFamilyAppointment(tx, u, fid, b));
  send(
    res,
    data,
    "Own synthetic appointment linked to fictional family schedule; no real guardian claim",
    201,
  );
});
demoFamilySchedule.post("/members/:id/markers", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const fid = id.parse(req.params.id),
    b = markerInput.parse(req.body);
  if (
    b.plannedDate < todayIST() ||
    b.plannedDate > todayIST(Date.now() + 365 * 86400000)
  )
    fail(400, "Choose a fictional schedule date within 365 days");
  const data = await transaction(async (tx) => {
    const a = await familyBookingAccess(tx, u, fid);
    const [n] = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) AS n FROM demo_family_schedule_markers WHERE family_id=?",
      [fid],
    );
    if (Number(n?.n ?? 0) >= 100)
      fail(409, "Fictional family marker limit reached");
    const r = await execute(
      tx,
      "INSERT INTO demo_family_schedule_markers(family_id,created_by,grant_id,kind,planned_date) VALUES(?,?,?,?,?)",
      [fid, u.id, a.grantId, b.kind, b.plannedDate],
    );
    await requireCurrentGrant(tx, a.grantId);
    await audit(tx, u, "create", "demo_family_marker", r.insertId);
    return {
      id: r.insertId,
      kind: b.kind,
      plannedDate: b.plannedDate,
      status: "PLANNED",
    };
  });
  send(
    res,
    data,
    "Fictional schedule marker; no medication or vaccination advice",
    201,
  );
});
demoFamilySchedule.patch(
  "/members/:id/markers/:markerId/status",
  async (req, res) => {
    const u = current(req, "patient");
    demo(u);
    const fid = id.parse(req.params.id),
      mid = id.parse(req.params.markerId),
      b = markerStatus.parse(req.body);
    const data = await transaction(async (tx) => {
      const a = await familyBookingAccess(tx, u, fid);
      const [m] = await rows<Marker>(
        tx,
        markerSelect + " WHERE id=? AND family_id=? FOR UPDATE",
        [mid, fid],
      );
      if (!m) fail(404, "Fictional marker unavailable");
      if (
        m.status !== "PLANNED" ||
        (b.status === "RECORDED" && m.plannedDate > todayIST())
      )
        fail(409, "Invalid fictional marker transition");
      await execute(
        tx,
        "UPDATE demo_family_schedule_markers SET status=? WHERE id=? AND family_id=?",
        [b.status, mid, fid],
      );
      await requireCurrentGrant(tx, a.grantId);
      await audit(tx, u, b.status.toLowerCase(), "demo_family_marker", mid);
      return markerView({ ...m, status: b.status });
    });
    send(res, data, "Fictional marker updated; no record of real treatment");
  },
);

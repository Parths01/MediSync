import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { current, requireAuth, type AuthRequest, type Role } from "../accounts/auth.js";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
const id = z.uuid();
const empty = z.object({}).strict();
const name = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .regex(/^[\p{L}\p{M}\p{N} .'-]+$/u);
const city = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[\p{L}\p{M} .'-]+$/u);
const eligible =
  "u.is_active=TRUE AND u.is_demo=FALSE AND u.email_verified_at IS NOT NULL AND u.role='doctor'";
const iso = (col: string) =>
  `CONCAT(DATE_FORMAT(${col},'%Y-%m-%dT%H:%i:%s'),'Z')`;
const listingFields = `p.id,p.public_name AS publicName,p.city,p.status,${iso("p.reviewed_at")} AS reviewedAt`;
const bookingFields = `b.id,b.slot_id AS slotId,p.id AS providerId,p.public_name AS publicName,p.city,${iso("s.starts_at")} AS startsAt,${iso("s.ends_at")} AS endsAt,b.status,${iso("b.created_at")} AS createdAt,(p.status='APPROVED' AND EXISTS(SELECT 1 FROM users u WHERE u.id=p.user_id AND ${eligible})) AS providerAvailable`;
const joinBooking =
  "scheduling_bookings b JOIN scheduling_slots s ON s.id=b.slot_id JOIN scheduling_providers p ON p.id=s.provider_id";
const audit = (tx: Sql, action: string, actorId: number, resourceId: string) =>
  execute(
    tx,
    "INSERT INTO scheduling_audit(action,actor_id,resource_id) VALUES(?,?,?)",
    [action, actorId, resourceId],
  );
function requireRole(req: AuthRequest, ...role: Role[]) {
  const u = current(req);
  if (u.isDemo || !u.emailVerified || !role.includes(u.role))
    fail(403, "Restricted scheduling role required");
  return u;
}
async function actorLock(tx: Sql, req: AuthRequest, ...role: Role[]) {
  const u = requireRole(req, ...role);
  const [active] = await rows(
    tx,
    `SELECT u.id FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.id=? AND u.role=? AND u.is_active=TRUE AND u.is_demo=FALSE AND u.email_verified_at IS NOT NULL AND s.id=? AND s.generation=? AND s.revoked_at IS NULL AND s.expiry>UTC_TIMESTAMP() AND s.created_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY) FOR UPDATE`,
    [u.id, u.role, req.sid, req.generation],
  );
  if (!active) fail(401, "Authentication required");
  return u;
}
async function ownerProvider(tx: Sql, uid: number, approved = false) {
  const [p] = await rows<{ id: string; status: string }>(
    tx,
    "SELECT id,status FROM scheduling_providers WHERE user_id=? FOR UPDATE",
    [uid],
  );
  if (!p || (approved && p.status !== "APPROVED"))
    fail(403, "Approved provider listing required");
  return p;
}
async function slotLock(tx: Sql, slotId: string) {
  const [slot] = await rows<{
    id: string;
    providerId: string;
    startsAt: string;
    endsAt: string;
    enabled: number;
    status: string;
    eligible: number;
  }>(
    tx,
    `SELECT s.id,s.provider_id AS providerId,${iso("s.starts_at")} AS startsAt,${iso("s.ends_at")} AS endsAt,s.enabled,p.status,(${eligible}) AS eligible FROM scheduling_slots s JOIN scheduling_providers p ON p.id=s.provider_id JOIN users u ON u.id=p.user_id WHERE s.id=? FOR UPDATE`,
    [slotId],
  );
  if (!slot) fail(404, "Slot not found");
  return slot;
}
async function reserveSlot(
  tx: Sql,
  slotId: string,
  patientId: number,
  priorId?: string,
  providerId?: string,
) {
  const slot = await slotLock(tx, slotId);
  if (
    !slot.enabled ||
    slot.status !== "APPROVED" ||
    !slot.eligible ||
    Date.parse(slot.startsAt) <= Date.now() ||
    (providerId && slot.providerId !== providerId)
  )
    fail(409, "The selected slot is not available");
  const [busy] = await rows(
    tx,
    `SELECT b.id FROM ${joinBooking} WHERE b.status='BOOKED' AND (b.slot_id=? OR (b.patient_id=? AND s.starts_at<STR_TO_DATE(?,'%Y-%m-%dT%H:%i:%sZ') AND s.ends_at>STR_TO_DATE(?,'%Y-%m-%dT%H:%i:%sZ'))) AND (? IS NULL OR b.id<>?) FOR UPDATE`,
    [
      slotId,
      patientId,
      slot.endsAt,
      slot.startsAt,
      priorId ?? null,
      priorId ?? null,
    ],
  );
  if (busy) fail(409, "The slot or your selected time is reserved");
  return slot;
}
function scheduleStart(input: string) {
  const ms = Date.parse(input);
  if (
    !Number.isFinite(ms) ||
    ms % 1800000 !== 0 ||
    ms <= Date.now() + 300000 ||
    ms > Date.now() + 90 * 86400000
  )
    fail(
      400,
      "Choose a future UTC half-hour within 90 days (at least five minutes from now)",
    );
  return [
    new Date(ms).toISOString().slice(0, 19).replace("T", " "),
    new Date(ms + 1800000).toISOString().slice(0, 19).replace("T", " "),
  ] as const;
}
export const productionScheduling = Router();
productionScheduling.get("/providers", async (_req, res) =>
  send(
    res,
    await rows(
      pool,
      `SELECT p.id,p.public_name AS publicName,p.city FROM scheduling_providers p JOIN users u ON u.id=p.user_id WHERE p.status='APPROVED' AND ${eligible} ORDER BY p.city,p.public_name,p.id LIMIT 100`,
    ),
  ),
);
productionScheduling.get("/providers/:id/slots", async (req, res) => {
  const provider = id.parse(req.params.id);
  const [p] = await rows(
    pool,
    `SELECT p.id FROM scheduling_providers p JOIN users u ON u.id=p.user_id WHERE p.id=? AND p.status='APPROVED' AND ${eligible}`,
    [provider],
  );
  if (!p) fail(404, "Provider unavailable");
  send(
    res,
    await rows(
      pool,
      `SELECT s.id,${iso("s.starts_at")} AS startsAt,${iso("s.ends_at")} AS endsAt FROM scheduling_slots s JOIN scheduling_providers p ON p.id=s.provider_id JOIN users u ON u.id=p.user_id WHERE p.id=? AND p.status='APPROVED' AND ${eligible} AND s.enabled=TRUE AND s.starts_at>UTC_TIMESTAMP() AND NOT EXISTS(SELECT 1 FROM scheduling_bookings b WHERE b.active_slot=s.id) ORDER BY s.starts_at LIMIT 100`,
      [provider],
    ),
  );
});
productionScheduling.use(requireAuth);
productionScheduling.get("/me/provider", async (req, res) => {
  const u = requireRole(req, "doctor");
  const [p] = await rows(
    pool,
    `SELECT ${listingFields} FROM scheduling_providers p WHERE p.user_id=?`,
    [u.id],
  );
  send(res, p ?? null);
});
productionScheduling.post("/me/provider", async (req, res) => {
  const body = z.object({ publicName: name, city }).strict().parse(req.body);
  const listing = await transaction(async (tx) => {
    const u = await actorLock(tx, req, "doctor");
    const key = randomUUID();
    await execute(
      tx,
      "INSERT INTO scheduling_providers(id,user_id,public_name,city) VALUES(?,?,?,?)",
      [key, u.id, body.publicName, body.city],
    );
    await audit(tx, "LISTING_REQUESTED", u.id, key);
    return { id: key, ...body, status: "PENDING", reviewedAt: null };
  });
  send(res, listing, "Awaiting independent operator review", 201);
});
productionScheduling.get("/admin/providers", async (req, res) => {
  requireRole(req, "super_admin");
  send(
    res,
    await rows(
      pool,
      `SELECT ${listingFields},p.evidence_ref AS evidenceRef FROM scheduling_providers p ORDER BY p.created_at DESC LIMIT 100`,
    ),
  );
});
productionScheduling.patch("/admin/providers/:id", async (req, res) => {
  const key = id.parse(req.params.id),
    b = z
      .object({
        decision: z.enum(["APPROVE", "REJECT", "SUSPEND"]),
        evidenceRef: z.string().regex(/^[A-Z0-9][A-Z0-9_-]{5,79}$/),
      })
      .strict()
      .parse(req.body);
  const status =
    b.decision === "APPROVE"
      ? "APPROVED"
      : b.decision === "REJECT"
        ? "REJECTED"
        : "SUSPENDED";
  await transaction(async (tx) => {
    const u = await actorLock(tx, req, "super_admin");
    const [p] = await rows<{ status: string; eligible: number }>(
      tx,
      `SELECT p.status,(${eligible}) AS eligible FROM scheduling_providers p JOIN users u ON u.id=p.user_id WHERE p.id=? FOR UPDATE`,
      [key],
    );
    if (!p) fail(404, "Listing not found");
    if (
      p.status === status ||
      (status === "APPROVED" && !p.eligible) ||
      (status === "SUSPENDED" && p.status !== "APPROVED") ||
      (status === "REJECTED" && p.status !== "PENDING")
    )
      fail(409, "Review transition unavailable");
    await execute(
      tx,
      "UPDATE scheduling_providers SET status=?,evidence_ref=?,reviewed_by=?,reviewed_at=UTC_TIMESTAMP() WHERE id=?",
      [status, b.evidenceRef, u.id, key],
    );
    await audit(tx, "LISTING_" + status, u.id, key);
  });
  send(
    res,
    { id: key, status },
    "Operator decision recorded; no external credential verification",
  );
});
productionScheduling.get("/me/slots", async (req, res) => {
  const u = requireRole(req, "doctor");
  send(
    res,
    (
      await rows<Record<string, unknown>>(
        pool,
        `SELECT s.id,${iso("s.starts_at")} AS startsAt,${iso("s.ends_at")} AS endsAt,s.enabled,EXISTS(SELECT 1 FROM scheduling_bookings b WHERE b.active_slot=s.id) AS booked FROM scheduling_slots s JOIN scheduling_providers p ON p.id=s.provider_id WHERE p.user_id=? AND s.ends_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 90 DAY) ORDER BY s.starts_at DESC LIMIT 100`,
        [u.id],
      )
    ).map((x) => ({
      ...x,
      enabled: Boolean(x.enabled),
      booked: Boolean(x.booked),
    })),
  );
});
productionScheduling.post("/me/slots", async (req, res) => {
  const b = z.object({ startsAt: z.iso.datetime() }).strict().parse(req.body),
    [start, end] = scheduleStart(b.startsAt);
  const key = await transaction(async (tx) => {
    const u = await actorLock(tx, req, "doctor"),
      p = await ownerProvider(tx, u.id, true);
    const key = randomUUID();
    await execute(
      tx,
      "INSERT INTO scheduling_slots(id,provider_id,starts_at,ends_at) VALUES(?,?,?,?)",
      [key, p.id, start, end],
    );
    await audit(tx, "SLOT_CREATED", u.id, key);
    return key;
  });
  send(
    res,
    {
      id: key,
      startsAt: b.startsAt,
      endsAt: new Date(Date.parse(b.startsAt) + 1800000).toISOString(),
      enabled: true,
      booked: false,
    },
    "Availability added",
    201,
  );
});
productionScheduling.patch("/me/slots/:id", async (req, res) => {
  const key = id.parse(req.params.id),
    b = z.object({ enabled: z.boolean() }).strict().parse(req.body);
  await transaction(async (tx) => {
    const u = await actorLock(tx, req, "doctor"),
      p = await ownerProvider(tx, u.id, b.enabled),
      slot = await slotLock(tx, key);
    if (slot.providerId !== p.id) fail(404, "Slot not found");
    if (Date.parse(slot.startsAt) <= Date.now())
      fail(409, "Past slot cannot change");
    const [busy] = await rows(
      tx,
      "SELECT id FROM scheduling_bookings WHERE active_slot=? FOR UPDATE",
      [key],
    );
    if (busy) fail(409, "Cancel the booking before changing availability");
    if (Boolean(slot.enabled) === b.enabled) return;
    await execute(tx, "UPDATE scheduling_slots SET enabled=? WHERE id=?", [
      b.enabled,
      key,
    ]);
    await audit(tx, b.enabled ? "SLOT_ENABLED" : "SLOT_DISABLED", u.id, key);
  });
  send(res, { id: key, enabled: b.enabled });
});
productionScheduling.get("/me/bookings", async (req, res) => {
  const u = requireRole(req, "patient", "doctor");
  send(
    res,
    (
      await rows<Record<string, unknown>>(
        pool,
        `SELECT ${bookingFields} FROM ${joinBooking} WHERE ${u.role === "patient" ? "b.patient_id" : "p.user_id"}=? AND (s.ends_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 90 DAY) OR b.status='BOOKED' AND s.ends_at>UTC_TIMESTAMP()) ORDER BY s.starts_at DESC,b.created_at DESC LIMIT 100`,
        [u.id],
      )
    ).map((x) => ({ ...x, providerAvailable: Boolean(x.providerAvailable) })),
  );
});
productionScheduling.post("/me/bookings", async (req, res) => {
  const b = z.object({ slotId: id }).strict().parse(req.body);
  const key = await transaction(async (tx) => {
    const u = await actorLock(tx, req, "patient");
    await reserveSlot(tx, b.slotId, u.id);
    const key = randomUUID();
    await execute(
      tx,
      "INSERT INTO scheduling_bookings(id,slot_id,patient_id) VALUES(?,?,?)",
      [key, b.slotId, u.id],
    );
    await audit(tx, "BOOKING_CREATED", u.id, key);
    return key;
  });
  send(
    res,
    { id: key, status: "BOOKED" },
    "Time reserved; coordination only",
    201,
  );
});
async function bookingLock(
  tx: Sql,
  key: string,
  u: { id: number; role: Role },
) {
  const [b] = await rows<{
    id: string;
    slotId: string;
    providerId: string;
    status: string;
    startsAt: string;
  }>(
    tx,
    `SELECT b.id,b.slot_id AS slotId,p.id AS providerId,b.status,${iso("s.starts_at")} AS startsAt FROM ${joinBooking} WHERE b.id=? AND ${u.role === "patient" ? "b.patient_id" : "p.user_id"}=? FOR UPDATE`,
    [key, u.id],
  );
  if (!b) fail(404, "Booking not found");
  return b;
}
productionScheduling.patch("/me/bookings/:id/cancel", async (req, res) => {
  const key = id.parse(req.params.id);
  empty.parse(req.body ?? {});
  await transaction(async (tx) => {
    const u = await actorLock(tx, req, "patient", "doctor"),
      b = await bookingLock(tx, key, u);
    if (b.status !== "BOOKED" || Date.parse(b.startsAt) <= Date.now())
      fail(409, "Booking cannot be cancelled");
    await execute(
      tx,
      "UPDATE scheduling_bookings SET status='CANCELLED' WHERE id=?",
      [key],
    );
    await audit(tx, "BOOKING_CANCELLED", u.id, key);
  });
  send(res, { id: key, status: "CANCELLED" });
});
productionScheduling.patch("/me/bookings/:id/reschedule", async (req, res) => {
  const key = id.parse(req.params.id),
    body = z.object({ slotId: id }).strict().parse(req.body);
  await transaction(async (tx) => {
    const u = await actorLock(tx, req, "patient"),
      b = await bookingLock(tx, key, u);
    if (
      b.status !== "BOOKED" ||
      Date.parse(b.startsAt) <= Date.now() ||
      b.slotId === body.slotId
    )
      fail(409, "Booking cannot be rescheduled");
    await reserveSlot(tx, body.slotId, u.id, key, b.providerId);
    await execute(tx, "UPDATE scheduling_bookings SET slot_id=? WHERE id=?", [
      body.slotId,
      key,
    ]);
    await audit(tx, "BOOKING_RESCHEDULED", u.id, key);
  });
  send(res, { id: key, slotId: body.slotId, status: "BOOKED" });
});
productionScheduling.get("/admin/audit-summary", async (req, res) => {
  requireRole(req, "super_admin");
  send(
    res,
    await rows(
      pool,
      "SELECT action,COUNT(*) AS count FROM scheduling_audit WHERE created_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY) GROUP BY action ORDER BY action",
    ),
  );
});

import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import {
  current,
  requireAuth,
  type AuthRequest,
  type Role,
} from "../accounts/auth.js";
import { execute, rows, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
import { listQuery, scopedPage } from "../http/scoped-pagination.js";

export const canonicalEmergencyMetadata = Router();
const page = listQuery
  .pick({ page: true, limit: true })
  .extend({ sort: z.enum(["recent", "oldest"]).default("recent") });
const ambulanceQuery = page
  .extend({
    organizationId: id.optional(),
    status: z.enum(["RECORDED", "REVIEWED", "CANCELLED"]).optional(),
  })
  .strict();
const telemedicineQuery = page
  .extend({
    appointmentId: id.optional(),
    status: z
      .enum([
        "PENDING",
        "CONFIRMED",
        "CHECKED_IN",
        "IN_PROGRESS",
        "COMPLETED",
        "CANCELLED",
        "NO_SHOW",
      ])
      .optional(),
  })
  .strict();
const bloodQuery = page
  .extend({
    organizationId: id,
    status: z.enum(["RECORDED", "ARCHIVED"]).optional(),
  })
  .strict();
const bloodBody = z
  .object({
    organizationId: id,
    scenario: z.enum(["CATALOG_LAYOUT", "LABEL_FORMAT", "PAPERWORK_REVIEW"]),
    confirmFictional: z.literal(true),
  })
  .strict();
const archiveBody = z
  .object({ organizationId: id, confirmArchive: z.literal(true) })
  .strict();
const iso = (c: string) => `CONCAT(DATE_FORMAT(${c},'%Y-%m-%dT%H:%i:%s'),'Z')`;
function actor(req: AuthRequest, ...roles: Role[]) {
  const u = current(req, ...roles);
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic educational workspace only");
  return u;
}
async function active(tx: Sql, uid: number, role: Role, write = false) {
  if (
    !(
      await rows(
        tx,
        `SELECT id FROM users WHERE id=? AND role=? AND is_active=TRUE AND is_demo=TRUE ${write ? "FOR UPDATE" : "FOR SHARE"}`,
        [uid, role],
      )
    ).length
  )
    fail(403, "Synthetic account unavailable");
}
async function hospital(tx: Sql, uid: number, hid: number, write = false) {
  if (
    !(
      await rows(
        tx,
        `SELECT o.id FROM organizations o JOIN organization_members m ON m.organization_id=o.id
 WHERE o.id=? AND m.user_id=? AND o.is_demo=TRUE AND o.type='hospital' ${write ? "FOR UPDATE" : "FOR SHARE"}`,
        [hid, uid],
      )
    ).length
  )
    fail(404, "Synthetic hospital workspace not found");
}
async function audit(
  tx: Sql,
  uid: number,
  action: string,
  resource: string,
  rid = 0,
) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,?,?)",
    [uid, action, resource, String(rid)],
  );
}
canonicalEmergencyMetadata.get("/ambulances", requireAuth, async (req, res) => {
  const u = actor(req, "patient", "ambulance_operator"),
    q = ambulanceQuery.parse(req.query);
  const data = await transaction(async (tx) => {
    await active(tx, u.id, u.role);
    // Exercise records only. Not ambulance locations, availability, dispatch, response times or fleet.
    const ownerScope =
      u.role === "patient"
        ? "e.patient_id=?"
        : "EXISTS(SELECT 1 FROM organization_members m WHERE m.organization_id=o.id AND m.user_id=?)";
    const source = `SELECT e.id,e.organization_id AS organizationId,e.scenario,e.status,
    ${iso("e.created_at")} AS createdAt,${iso("e.updated_at")} AS updatedAt,e.created_at AS observedAt
   FROM demo_emergency_exercises e JOIN organizations o ON o.id=e.organization_id AND o.type='ambulance' AND o.is_demo=TRUE
   JOIN users p ON p.id=e.patient_id AND p.role='patient' AND p.is_demo=TRUE AND p.is_active=TRUE
   WHERE e.is_demo=TRUE AND ${ownerScope} ${q.organizationId !== undefined ? "AND o.id=?" : ""}`;
    const result = await scopedPage(
      tx,
      source,
      [u.id, ...(q.organizationId !== undefined ? [q.organizationId] : [])],
      q,
      "x.id,x.organizationId,x.scenario,x.status,x.createdAt,x.updatedAt",
    );
    await audit(tx, u.id, "read", "demo_ambulance_exercise_metadata");
    return { ...result, service: "TRAINING_EXERCISES_ONLY" as const };
  });
  send(res, data);
});
canonicalEmergencyMetadata.get(
  "/telemedicine",
  requireAuth,
  async (req, res) => {
    const u = actor(req, "patient", "doctor"),
      q = telemedicineQuery.parse(req.query);
    const data = await transaction(async (tx) => {
      await active(tx, u.id, u.role);
      // The persistent data is synthetic online appointment metadata; local canvas signaling is transient.
      const ownerScope =
        u.role === "patient" ? "a.patient_id=?" : "d.user_id=?";
      const source = `SELECT a.id,a.status,${iso("s.starts_at")} AS startsAt,${iso("s.ends_at")} AS endsAt,
   ${iso("a.created_at")} AS createdAt,a.created_at AS observedAt FROM appointments a
   JOIN appointment_slots s ON s.id=a.slot_id
   JOIN doctors d ON d.id=s.doctor_id AND d.is_demo=TRUE
   JOIN users p ON p.id=a.patient_id AND p.role='patient' AND p.is_demo=TRUE AND p.is_active=TRUE
   JOIN users provider ON provider.id=d.user_id AND provider.role='doctor' AND provider.is_demo=TRUE AND provider.is_active=TRUE
   WHERE a.consultation_type='online' AND ${ownerScope}
    AND (d.organization_id IS NULL OR EXISTS(SELECT 1 FROM organizations o WHERE o.id=d.organization_id AND o.is_demo=TRUE AND o.type='hospital'))
    ${q.appointmentId !== undefined ? "AND a.id=?" : ""}`;
      const result = await scopedPage(
        tx,
        source,
        [u.id, ...(q.appointmentId !== undefined ? [q.appointmentId] : [])],
        q,
        "x.id,x.status,x.startsAt,x.endsAt,x.createdAt",
      );
      await audit(tx, u.id, "read", "demo_online_appointment_metadata");
      return {
        ...result,
        service: "ONLINE_APPOINTMENT_REHEARSALS_ONLY" as const,
      };
    });
    send(res, data);
  },
);
canonicalEmergencyMetadata.get(
  "/blood-banks",
  requireAuth,
  async (req, res) => {
    const u = actor(req, "hospital_admin"),
      q = bloodQuery.parse(req.query);
    const data = await transaction(async (tx) => {
      await active(tx, u.id, u.role);
      await hospital(tx, u.id, q.organizationId);
      const source = `SELECT b.id,b.hospital_id AS organizationId,b.scenario,b.status,
    ${iso("b.created_at")} AS createdAt,${iso("b.archived_at")} AS archivedAt,b.created_at AS observedAt
    FROM demo_blood_bank_rehearsals b WHERE b.hospital_id=?`;
      const result = await scopedPage(
        tx,
        source,
        [q.organizationId],
        q,
        "x.id,x.organizationId,x.scenario,x.status,x.createdAt,x.archivedAt",
      );
      await audit(tx, u.id, "read", "demo_blood_bank_rehearsal_metadata");
      return { ...result, service: "ADMINISTRATIVE_REHEARSAL_ONLY" as const };
    });
    send(res, data);
  },
);
canonicalEmergencyMetadata.post(
  "/blood-banks",
  requireAuth,
  async (req, res) => {
    const u = actor(req, "hospital_admin"),
      b = bloodBody.parse(req.body);
    const result = await transaction(async (tx) => {
      await active(tx, u.id, u.role, true);
      await hospital(tx, u.id, b.organizationId, true);
      const r = await execute(
        tx,
        "INSERT INTO demo_blood_bank_rehearsals(hospital_id,created_by,scenario) VALUES(?,?,?)",
        [b.organizationId, u.id, b.scenario],
      );
      await audit(tx, u.id, "create", "demo_blood_bank_rehearsal", r.insertId);
      return {
        id: r.insertId,
        organizationId: b.organizationId,
        scenario: b.scenario,
        status: "RECORDED",
        simulationOnly: true,
      };
    });
    send(res, result, "Fictional administrative rehearsal recorded only", 201);
  },
);
canonicalEmergencyMetadata.patch(
  "/blood-banks/:id/archive",
  requireAuth,
  async (req, res) => {
    const u = actor(req, "hospital_admin"),
      rid = id.parse(req.params.id),
      b = archiveBody.parse(req.body);
    const result = await transaction(async (tx) => {
      await active(tx, u.id, u.role, true);
      await hospital(tx, u.id, b.organizationId, true);
      const [r] = await rows<{ status: string; scenario: string }>(
        tx,
        "SELECT status,scenario FROM demo_blood_bank_rehearsals WHERE id=? AND hospital_id=? FOR UPDATE",
        [rid, b.organizationId],
      );
      if (!r) fail(404, "Fictional administrative rehearsal not found");
      if (r.status !== "RECORDED")
        fail(409, "Fictional rehearsal already archived");
      await execute(
        tx,
        "UPDATE demo_blood_bank_rehearsals SET status='ARCHIVED',archived_by=?,archived_at=UTC_TIMESTAMP() WHERE id=? AND hospital_id=?",
        [u.id, rid, b.organizationId],
      );
      await audit(tx, u.id, "archive", "demo_blood_bank_rehearsal", rid);
      return {
        id: rid,
        organizationId: b.organizationId,
        scenario: r.scenario,
        status: "ARCHIVED",
        simulationOnly: true,
      };
    });
    send(res, result, "Fictional administrative rehearsal archived");
  },
);

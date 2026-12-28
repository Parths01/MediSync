import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type AuthRequest } from "../accounts/auth.js";
import { execute, rows, transaction, type Sql } from "../db/database.js";
import { id } from "../http/validation.js";
import { fail, send } from "../http/errors.js";
import { listQuery, scopedPage } from "../http/scoped-pagination.js";

// Canonical patient-owned synthetic metadata only. Content remains outside this API.
export const demoOwnerMetadata = Router();
const page = listQuery.pick({ page: true, limit: true }).extend({
  sort: z.enum(["recent", "oldest"]).default("recent"),
});
const appointmentQuery = page.extend({ appointmentId: id.optional() }).strict();
const documentQuery = page.extend({ recordId: id.optional() }).strict();
const messageQuery = page
  .extend({
    kind: z.enum(["appointment", "support"]).default("appointment"),
    threadId: id.optional(),
    direction: z.enum(["sent", "received"]).optional(),
  })
  .strict();
const iso = (column: string) =>
  `CONCAT(DATE_FORMAT(${column},'%Y-%m-%dT%H:%i:%s'),'Z')`;
function actor(req: AuthRequest) {
  const u = current(req, "patient");
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Fictional patient metadata only");
  return u;
}
async function active(tx: Sql, uid: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE FOR SHARE",
        [uid],
      )
    ).length
  )
    fail(403, "Fictional patient unavailable");
}
async function audit(tx: Sql, uid: number, resource: string) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'read',?,'0')",
    [uid, resource],
  );
}
const appointmentJoins = `JOIN appointments a ON a.id=r.appointment_id
  JOIN appointment_slots sl ON sl.id=a.slot_id
  JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE
  JOIN users provider ON provider.id=d.user_id AND provider.role='doctor' AND provider.is_demo=TRUE AND provider.is_active=TRUE`;
const appointmentScope = `a.patient_id=? AND r.is_demo=TRUE AND
  (d.organization_id IS NULL OR EXISTS(SELECT 1 FROM organizations o WHERE o.id=d.organization_id AND o.type='hospital' AND o.is_demo=TRUE))`;
for (const [path, table, resource] of [
  ["/consultations", "consultation_demo_notes", "demo_consultation_metadata"],
  ["/prescriptions", "prescription_demo_drafts", "demo_prescription_metadata"],
] as const) {
  demoOwnerMetadata.get(path, requireAuth, async (req, res) => {
    const u = actor(req),
      q = appointmentQuery.parse(req.query);
    const data = await transaction(async (tx) => {
      await active(tx, u.id);
      // Sharing makes this metadata visible to the appointment owner. A doctor's
      // unrelated drafts or patient-to-provider consent records grant no access.
      const source = `SELECT r.id,r.appointment_id AS appointmentId,r.status,
        ${iso("r.created_at")} AS createdAt,${iso("r.shared_at")} AS sharedAt,
        r.shared_at AS observedAt FROM ${table} r ${appointmentJoins}
        WHERE ${appointmentScope} AND r.author_id=provider.id AND r.status='SHARED' AND r.shared_at IS NOT NULL
        ${q.appointmentId !== undefined ? "AND a.id=?" : ""}`;
      const result = await scopedPage(
        tx,
        source,
        [u.id, ...(q.appointmentId !== undefined ? [q.appointmentId] : [])],
        q,
        "x.id,x.appointmentId,x.status,x.createdAt,x.sharedAt",
      );
      await audit(tx, u.id, resource);
      return result;
    });
    send(res, data);
  });
}
demoOwnerMetadata.get("/documents", requireAuth, async (req, res) => {
  const u = actor(req),
    q = documentQuery.parse(req.query);
  const data = await transaction(async (tx) => {
    await active(tx, u.id);
    const source = `SELECT a.id,a.record_id AS recordId,a.size_bytes AS sizeBytes,
      ${iso("a.created_at")} AS createdAt,a.created_at AS observedAt
      FROM record_demo_attachments a JOIN medical_records r ON r.id=a.record_id
      WHERE a.owner_id=? AND r.patient_id=a.owner_id AND r.created_by=a.owner_id
      AND r.category='patient_note' AND a.is_demo=TRUE ${q.recordId !== undefined ? "AND a.record_id=?" : ""}`;
    const result = await scopedPage(
      tx,
      source,
      [u.id, ...(q.recordId !== undefined ? [q.recordId] : [])],
      q,
      "x.id,x.recordId,x.sizeBytes,x.createdAt",
    );
    await audit(tx, u.id, "demo_document_metadata");
    return result;
  });
  send(res, data);
});
demoOwnerMetadata.get("/messages", requireAuth, async (req, res) => {
  const u = actor(req),
    q = messageQuery.parse(req.query);
  const data = await transaction(async (tx) => {
    await active(tx, u.id);
    const appt = q.kind === "appointment";
    const scope = appt
      ? `FROM appointment_messages r ${appointmentJoins}
      WHERE ${appointmentScope} AND ((r.sender_role='patient' AND r.sender_id=a.patient_id)
        OR (r.sender_role='doctor' AND r.sender_id=provider.id))`
      : `FROM support_messages r JOIN support_tickets t ON t.id=r.ticket_id
        JOIN support_demo_scope sc ON sc.ticket_id=t.id AND sc.is_demo=TRUE
        JOIN users sender ON sender.id=r.sender_id AND sender.is_demo=TRUE AND sender.is_active=TRUE
        WHERE t.user_id=? AND ((r.sender_role='owner' AND r.sender_id=t.user_id)
        OR (r.sender_role='support' AND sender.role='support_executive'))`;
    const thread = appt ? "r.appointment_id" : "r.ticket_id";
    const sender = appt ? "patient" : "owner";
    const direction = `CASE WHEN r.sender_role='${sender}' THEN 'sent' ELSE 'received' END`;
    const source = `SELECT r.id,${thread} AS threadId,'${q.kind}' AS kind,${direction} AS direction,
      ${iso("r.created_at")} AS createdAt,r.created_at AS observedAt ${scope}
      ${q.threadId !== undefined ? `AND ${thread}=?` : ""}
      ${q.direction !== undefined ? `AND ${direction}=?` : ""}`;
    const result = await scopedPage(
      tx,
      source,
      [
        u.id,
        ...(q.threadId !== undefined ? [q.threadId] : []),
        ...(q.direction !== undefined ? [q.direction] : []),
      ],
      q,
      "x.id,x.threadId,x.kind,x.direction,x.createdAt",
    );
    await audit(tx, u.id, "demo_message_metadata");
    return result;
  });
  send(res, data);
});

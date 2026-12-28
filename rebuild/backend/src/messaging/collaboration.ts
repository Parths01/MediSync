import { notifyDemoEventOrLegacy } from "./demo-event-delivery.js";
import { Router } from "express";
import { z } from "zod";
import { createHash } from "node:crypto";
import { rows, execute, transaction, type Sql } from "../db/database.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { fail, send } from "../http/errors.js";
import { id, text } from "../http/validation.js";
export const appointmentMessages = Router(),
  consultationNotes = Router(),
  prescriptionDrafts = Router(),
  labReports = Router(),
  supportExtended = Router(),
  recordAttachments = Router();
const stamp = (alias: string, col: string) =>
  `CONCAT(DATE_FORMAT(${alias}.${col},'%Y-%m-%dT%H:%i:%s'),'Z')`;
function demo(u: User) {
  if (!config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic collaboration is available only in demo accounts");
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND is_active=TRUE FOR UPDATE",
        [u.id],
      )
    ).length
  )
    fail(403, "Account inactive");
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
async function notify(tx: Sql, uid: number, title: string, body: string) {
  await execute(
    tx,
    "INSERT INTO notification_events(user_id,title,body) VALUES(?,?,?)",
    [uid, title, body],
  );
}
type Appointment = {
  id: number;
  patientId: number;
  doctorUserId: number;
  status: string;
};
async function appointmentAccess(
  tx: Sql,
  u: User,
  appointmentId: number,
  lockParticipants = false,
): Promise<Appointment> {
  demo(u);
  if (!["patient", "doctor"].includes(u.role)) fail(403, "Access denied");
  const query = `SELECT a.id,a.patient_id AS patientId,d.user_id AS doctorUserId,a.status FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id JOIN users patient ON patient.id=a.patient_id JOIN users provider ON provider.id=d.user_id WHERE a.id=? AND ${u.role === "patient" ? "a.patient_id=?" : "d.user_id=?"} AND d.is_demo=TRUE AND patient.is_demo=TRUE AND provider.is_demo=TRUE AND patient.is_active=TRUE AND provider.is_active=TRUE`;
  const params = [appointmentId, u.id];
  let [a] = await rows<Appointment>(
    tx,
    query + (lockParticipants ? "" : " FOR SHARE"),
    params,
  );
  if (!a) fail(404, "Appointment not found");
  if (lockParticipants) {
    // Both chat participants lock same account rows in ascending ID order, preventing reciprocal lock inversion.
    const accountIds = Array.from(
      new Set([Number(a.patientId), Number(a.doctorUserId)]),
    ).sort((x, y) => x - y);
    for (const accountId of accountIds) {
      if (
        !(
          await rows(
            tx,
            "SELECT id FROM users WHERE id=? AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
            [accountId],
          )
        ).length
      )
        fail(404, "Appointment participant unavailable");
    }
    [a] = await rows<Appointment>(tx, query + " FOR SHARE", params);
    if (
      !a ||
      !accountIds.includes(Number(a.patientId)) ||
      !accountIds.includes(Number(a.doctorUserId))
    )
      fail(404, "Appointment not found");
  }
  return a;
}
for (const r of [
  appointmentMessages,
  consultationNotes,
  prescriptionDrafts,
  labReports,
  supportExtended,
  recordAttachments,
])
  r.use(requireAuth);
appointmentMessages.get("/:appointmentId", async (req, res) => {
  const u = current(req, "patient", "doctor"),
    aid = id.parse(req.params.appointmentId);
  const data = await transaction(async (tx) => {
    await appointmentAccess(tx, u, aid);
    const data = await rows(
      tx,
      `SELECT m.id,m.sender_role AS senderRole,u.display_name AS senderName,m.body,${stamp("m", "created_at")} AS createdAt FROM appointment_messages m JOIN users u ON u.id=m.sender_id WHERE m.appointment_id=? AND m.is_demo=TRUE ORDER BY m.id DESC LIMIT 250`,
      [aid],
    );
    await audit(tx, u, "read", "demo_appointment_messages", aid);
    return data.reverse();
  });
  send(res, data);
});
appointmentMessages.post("/:appointmentId", async (req, res) => {
  const u = current(req, "patient", "doctor"),
    aid = id.parse(req.params.appointmentId),
    b = z
      .object({ message: text(2000) })
      .strict()
      .parse(req.body);
  const r = await transaction(async (tx) => {
    const a = await appointmentAccess(tx, u, aid, true);
    if (
      ![
        "PENDING",
        "CONFIRMED",
        "CHECKED_IN",
        "IN_PROGRESS",
        "COMPLETED",
      ].includes(a.status)
    )
      fail(409, "Appointment chat is closed");
    const r = await execute(
      tx,
      "INSERT INTO appointment_messages(appointment_id,sender_id,sender_role,body) VALUES(?,?,?,?)",
      [aid, u.id, u.role, b.message],
    );
    await audit(tx, u, "create", "demo_appointment_message", r.insertId);
    await notifyDemoEventOrLegacy(
      tx,
      u.role === "patient" ? a.doctorUserId : a.patientId,
      "NEW_MESSAGE",
      "appointment:" + r.insertId,
      "Demo appointment message",
      "Open the synthetic appointment thread. No clinical communication implied.",
    );
    return r;
  });
  send(res, { id: r.insertId }, "Synthetic message saved", 201);
});
const demoTitle = z
  .string()
  .trim()
  .min(5)
  .max(160)
  .regex(/^demo\b/i, "Use fictional label beginning with Demo");
const noteBody = z.object({ title: demoTitle, summary: text(2000) }).strict();
const draftBody = z
  .object({
    label: demoTitle,
    demoItem: demoTitle,
    instructions: z
      .string()
      .trim()
      .min(5)
      .max(1000)
      .regex(
        /^demo\b/i,
        "Fictional instructions must begin Demo; no actual dosing/treatment",
      ),
  })
  .strict();
const clinicalStage = (status: string) =>
  ["IN_PROGRESS", "COMPLETED"].includes(status);
for (const [router, table, proj, body, resource] of [
  [
    consultationNotes,
    "consultation_demo_notes",
    "r.title,r.summary",
    noteBody,
    "demo_consultation_note",
  ],
  [
    prescriptionDrafts,
    "prescription_demo_drafts",
    "r.label,r.demo_item AS demoItem,r.instructions",
    draftBody,
    "demo_prescription_draft",
  ],
] as const) {
  router.get("/:appointmentId", async (req, res) => {
    const u = current(req, "patient", "doctor"),
      aid = id.parse(req.params.appointmentId);
    const data = await transaction(async (tx) => {
      await appointmentAccess(tx, u, aid);
      const historyTable =
        table === "consultation_demo_notes"
          ? "demo_consultation_revisions"
          : "demo_prescription_revisions";
      const data = await rows(
        tx,
        `SELECT r.id,${proj},r.status,COALESCE((SELECT MAX(h.revision) FROM ${historyTable} h WHERE h.draft_id=r.id),1) AS revision,${stamp("r", "created_at")} AS createdAt FROM ${table} r WHERE r.appointment_id=? AND r.is_demo=TRUE${u.role === "patient" ? " AND r.status='SHARED'" : " AND r.author_id=?"} ORDER BY r.id LIMIT 100`,
        u.role === "patient" ? [aid] : [aid, u.id],
      );
      await audit(tx, u, "read", resource, aid);
      return data;
    });
    send(res, data);
  });
  router.post("/:appointmentId", async (req, res) => {
    const u = current(req, "doctor"),
      aid = id.parse(req.params.appointmentId),
      b = body.parse(req.body);
    const r = await transaction(async (tx) => {
      const a = await appointmentAccess(tx, u, aid, true);
      if (!clinicalStage(a.status))
        fail(
          409,
          "Start or complete the synthetic consultation before drafting",
        );
      const r =
        table === "consultation_demo_notes" && "title" in b
          ? await execute(
              tx,
              "INSERT INTO consultation_demo_notes(appointment_id,author_id,title,summary) VALUES(?,?,?,?)",
              [aid, u.id, b.title, b.summary],
            )
          : table === "prescription_demo_drafts" && "label" in b
            ? await execute(
                tx,
                "INSERT INTO prescription_demo_drafts(appointment_id,author_id,label,demo_item,instructions) VALUES(?,?,?,?,?)",
                [aid, u.id, b.label, b.demoItem, b.instructions],
              )
            : fail(400, "Invalid draft");
      await audit(tx, u, "create", resource, r.insertId);
      return r;
    });
    send(
      res,
      { id: r.insertId },
      "Synthetic draft saved; no diagnosis or official prescription",
      201,
    );
  });
  router.patch("/:appointmentId/:id/share", async (req, res) => {
    const u = current(req, "doctor"),
      aid = id.parse(req.params.appointmentId),
      rid = id.parse(req.params.id);
    const expected = z
      .object({ expectedRevision: z.number().int().min(1).max(100).optional() })
      .strict()
      .parse(req.body ?? {});
    await transaction(async (tx) => {
      const a = await appointmentAccess(tx, u, aid, true);
      if (!clinicalStage(a.status))
        fail(409, "Synthetic consultation not in review stage");
      const [r] = await rows<{ status: string }>(
        tx,
        `SELECT status FROM ${table} WHERE id=? AND appointment_id=? AND author_id=? AND is_demo=TRUE FOR UPDATE`,
        [rid, aid, u.id],
      );
      if (!r) fail(404, "Draft not found");
      if (r.status !== "DRAFT") fail(409, "Draft already shared");
      const tableHistory =
        table === "consultation_demo_notes"
          ? "demo_consultation_revisions"
          : "demo_prescription_revisions";
      const [v] = await rows<{ revision: number }>(
        tx,
        `SELECT revision FROM ${tableHistory} WHERE draft_id=? ORDER BY revision DESC LIMIT 1 FOR SHARE`,
        [rid],
      );
      const revision = Number(v?.revision ?? 1);
      if ((expected.expectedRevision ?? 1) !== revision)
        fail(409, "Draft changed; review the latest revision before sharing");
      await execute(
        tx,
        `UPDATE ${table} SET status='SHARED',shared_at=UTC_TIMESTAMP() WHERE id=?`,
        [rid],
      );
      await audit(tx, u, "share", resource, rid);
      if (table === "prescription_demo_drafts") {
        await notifyDemoEventOrLegacy(
          tx,
          a.patientId,
          "PRESCRIPTION_SHARED",
          rid + ":" + revision,
          "Demo draft shared",
          "Educational note only; not a diagnosis, prescription or treatment recommendation.",
        );
      } else {
        await notify(
          tx,
          a.patientId,
          "Demo draft shared",
          "Educational note only; not a diagnosis, prescription or treatment recommendation.",
        );
      }
    });
    send(res, null, "Synthetic draft shared; no official clinical document");
  });
}
async function labAccess(tx: Sql, u: User, requestId: number) {
  demo(u);
  if (!["patient", "lab_technician"].includes(u.role))
    fail(403, "Access denied");
  const [r] = await rows<{ patientId: number; labId: number; status: string }>(
    tx,
    `SELECT r.patient_id AS patientId,r.lab_id AS labId,r.status FROM lab_requests r JOIN users p ON p.id=r.patient_id JOIN organizations o ON o.id=r.lab_id WHERE r.id=? AND r.is_demo=TRUE AND p.is_demo=TRUE AND p.is_active=TRUE AND o.type='laboratory' AND o.is_demo=TRUE AND ${u.role === "patient" ? "r.patient_id=?" : "EXISTS(SELECT 1 FROM organization_members m WHERE m.organization_id=o.id AND m.user_id=?)"} FOR SHARE`,
    [requestId, u.id],
  );
  if (!r) fail(404, "Lab request not found");
  if (
    u.role === "lab_technician" &&
    !(
      await rows(
        tx,
        "SELECT user_id FROM organization_members WHERE organization_id=? AND user_id=? FOR SHARE",
        [r.labId, u.id],
      )
    ).length
  )
    fail(404, "Lab request not found");
  return r;
}
labReports.get("/:id/report", async (req, res) => {
  const u = current(req, "patient", "lab_technician"),
    rid = id.parse(req.params.id);
  const data = await transaction(async (tx) => {
    await labAccess(tx, u, rid);
    const data = await rows(
      tx,
      `SELECT r.id,r.title,r.summary,r.status,${stamp("r", "created_at")} AS createdAt FROM lab_demo_reports r WHERE r.request_id=? AND r.is_demo=TRUE${u.role === "patient" ? " AND r.status='SHARED'" : " AND (r.status='SHARED' OR r.author_id=?)"} ORDER BY r.id LIMIT 100`,
      u.role === "patient" ? [rid] : [rid, u.id],
    );
    await audit(tx, u, "read", "demo_lab_report", rid);
    return data;
  });
  send(res, data);
});
labReports.post("/:id/report", async (req, res) => {
  const u = current(req, "lab_technician"),
    rid = id.parse(req.params.id),
    b = noteBody.parse(req.body);
  const r = await transaction(async (tx) => {
    await active(tx, u);
    const request = await labAccess(tx, u, rid);
    if (request.status !== "REVIEWED")
      fail(409, "Review the synthetic lab request first");
    const r = await execute(
      tx,
      "INSERT INTO lab_demo_reports(request_id,author_id,title,summary) VALUES(?,?,?,?)",
      [rid, u.id, b.title, b.summary],
    );
    await audit(tx, u, "create", "demo_lab_report", r.insertId);
    return r;
  });
  send(
    res,
    { id: r.insertId },
    "Synthetic report metadata saved; no clinical measurement or result",
    201,
  );
});
labReports.patch("/:id/report/:reportId/share", async (req, res) => {
  const u = current(req, "lab_technician"),
    rid = id.parse(req.params.id),
    reportId = id.parse(req.params.reportId);
  await transaction(async (tx) => {
    await active(tx, u);
    const request = await labAccess(tx, u, rid);
    if (request.status !== "REVIEWED")
      fail(409, "Review the demo request first");
    const [r] = await rows<{ status: string }>(
      tx,
      "SELECT status FROM lab_demo_reports WHERE id=? AND request_id=? AND author_id=? AND is_demo=TRUE FOR UPDATE",
      [reportId, rid, u.id],
    );
    if (!r) fail(404, "Report draft not found");
    if (r.status !== "DRAFT") fail(409, "Report metadata already shared");
    await execute(
      tx,
      "UPDATE lab_demo_reports SET status='SHARED',shared_at=UTC_TIMESTAMP() WHERE id=?",
      [reportId],
    );
    await audit(tx, u, "share", "demo_lab_report", reportId);
    await notifyDemoEventOrLegacy(
      tx,
      request.patientId,
      "LAB_REPORT_SHARED",
      String(reportId),
      "Demo lab metadata shared",
      "Synthetic educational text only, not a clinical laboratory result.",
    );
  });
  send(res, null, "Synthetic metadata shared");
});
async function supportAccess(tx: Sql, u: User, ticketId: number) {
  if (
    u.role === "support_executive" &&
    u.isDemo &&
    config.ENABLE_DEMO_DATA &&
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND is_active=TRUE AND is_demo=TRUE AND role='support_executive' FOR UPDATE",
        [u.id],
      )
    ).length
  )
    fail(403, "Account inactive");
  const [r] = await rows<{ ownerId: number; status: string; shared: boolean }>(
    tx,
    "SELECT t.user_id AS ownerId,t.status,sc.ticket_id IS NOT NULL AS shared FROM support_tickets t JOIN users owner ON owner.id=t.user_id LEFT JOIN support_demo_scope sc ON sc.ticket_id=t.id LEFT JOIN demo_support_ticket_operations op ON op.ticket_id=t.id WHERE t.id=? AND owner.is_active=TRUE AND (t.user_id=? OR (? AND owner.is_demo=TRUE AND sc.ticket_id IS NOT NULL AND (op.assigned_worker_id IS NULL OR op.assigned_worker_id=?))) FOR UPDATE",
    [
      ticketId,
      u.id,
      u.role === "support_executive" && u.isDemo && config.ENABLE_DEMO_DATA,
      u.id,
    ],
  );
  if (!r) fail(404, "Support ticket not found");
  return r;
}
supportExtended.get("/demo-queue", async (req, res) => {
  const u = current(req, "support_executive");
  demo(u);
  const data = await transaction(async (tx) => {
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM users WHERE id=? AND is_active=TRUE AND is_demo=TRUE AND role='support_executive' FOR UPDATE",
          [u.id],
        )
      ).length
    )
      fail(403, "Account inactive");
    const data = await rows(
      tx,
      `SELECT t.id,t.subject,t.message,t.status,${stamp("t", "created_at")} AS createdAt,TRUE AS sharedWithSupport FROM support_tickets t JOIN support_demo_scope sc ON sc.ticket_id=t.id JOIN users owner ON owner.id=t.user_id AND owner.is_demo=TRUE AND owner.is_active=TRUE LEFT JOIN demo_support_ticket_operations op ON op.ticket_id=t.id WHERE op.assigned_worker_id IS NULL OR op.assigned_worker_id=? ORDER BY t.id DESC LIMIT 100 FOR SHARE`,
      [u.id],
    );
    await audit(tx, u, "read", "demo_support_queue", 0);
    return data;
  });
  send(res, data);
});
supportExtended.patch("/:id/status", async (req, res) => {
  const u = current(req, "support_executive");
  demo(u);
  const tid = id.parse(req.params.id),
    next = z
      .object({ status: z.enum(["IN_PROGRESS", "RESOLVED"]) })
      .strict()
      .parse(req.body).status;
  await transaction(async (tx) => {
    await active(tx, u);
    const r = await supportAccess(tx, u, tid);
    if (!r.shared || Number(r.ownerId) === u.id)
      fail(404, "Shared synthetic support ticket not found");
    if (!(
      (r.status === "OPEN" && next === "IN_PROGRESS") ||
      (r.status === "IN_PROGRESS" && next === "RESOLVED")
    ))
      fail(409, "Invalid ticket transition");
    await execute(tx, "UPDATE support_tickets SET status=? WHERE id=?", [
      next,
      tid,
    ]);
    if (next === "RESOLVED")
      await execute(
        tx,
        "INSERT INTO demo_support_ticket_resolutions(ticket_id,resolved_at) VALUES(?,UTC_TIMESTAMP())",
        [tid],
      );
    await audit(tx, u, "update_status", "demo_support_ticket", tid);
    await notifyDemoEventOrLegacy(
      tx,
      r.ownerId,
      "SUPPORT_TICKET_UPDATED",
      tid + ":" + next,
      "Support ticket updated",
      "Review the synthetic support ticket status.",
    );
  });
  send(res, null, "Synthetic support ticket updated");
});
supportExtended.patch("/:id/revoke-share", async (req, res) => {
  const u = current(req),
    tid = id.parse(req.params.id);
  demo(u);
  await transaction(async (tx) => {
    await active(tx, u);
    const r = await supportAccess(tx, u, tid);
    if (Number(r.ownerId) !== u.id || !r.shared)
      fail(404, "Shared ticket not found");
    await execute(tx, "DELETE FROM support_demo_scope WHERE ticket_id=?", [
      tid,
    ]);
    await audit(tx, u, "revoke_share", "demo_support_ticket", tid);
  });
  send(res, null, "Demo support access revoked; existing messages retained");
});
supportExtended.get("/:id/messages", async (req, res) => {
  const u = current(req),
    tid = id.parse(req.params.id);
  const data = await transaction(async (tx) => {
    await supportAccess(tx, u, tid);
    const data = await rows(
      tx,
      `SELECT m.id,m.sender_role AS senderRole,m.body,${stamp("m", "created_at")} AS createdAt FROM support_messages m WHERE m.ticket_id=? ORDER BY m.id DESC LIMIT 250`,
      [tid],
    );
    await audit(tx, u, "read", "support_messages", tid);
    return data.reverse();
  });
  send(res, data);
});
supportExtended.post("/:id/messages", async (req, res) => {
  const u = current(req),
    tid = id.parse(req.params.id),
    b = z
      .object({ message: text(2000) })
      .strict()
      .parse(req.body);
  const r = await transaction(async (tx) => {
    await active(tx, u);
    const t = await supportAccess(tx, u, tid);
    if (t.status === "RESOLVED") fail(409, "Support ticket is resolved");
    const role = Number(t.ownerId) === u.id ? "owner" : "support";
    const r = await execute(
      tx,
      "INSERT INTO support_messages(ticket_id,sender_id,sender_role,body) VALUES(?,?,?,?)",
      [tid, u.id, role, b.message],
    );
    await audit(tx, u, "create", "support_message", r.insertId);
    if (role === "support")
      await notifyDemoEventOrLegacy(
        tx,
        t.ownerId,
        "NEW_MESSAGE",
        "support:" + r.insertId,
        "Support reply available",
        "Read the ticket conversation.",
      );
    return r;
  });
  send(res, { id: r.insertId }, "Support message saved", 201);
});
async function recordAccess(tx: Sql, u: User, recordId: number) {
  demo(u);
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM medical_records WHERE id=? AND patient_id=? AND category='patient_note' FOR SHARE",
        [recordId, u.id],
      )
    ).length
  )
    fail(404, "Personal note not found");
}
const fileName = z
  .string()
  .regex(
    /^Demo-[A-Za-z0-9_-]{1,80}\.txt$/,
    "Use a safe synthetic Demo- filename ending .txt",
  );
recordAttachments.get("/:id/attachments", async (req, res) => {
  const u = current(req, "patient"),
    rid = id.parse(req.params.id);
  const data = await transaction(async (tx) => {
    await recordAccess(tx, u, rid);
    const data = await rows(
      tx,
      `SELECT a.id,a.file_name AS fileName,a.size_bytes AS sizeBytes,a.sha256,${stamp("a", "created_at")} AS createdAt FROM record_demo_attachments a WHERE a.record_id=? AND a.owner_id=? AND a.is_demo=TRUE ORDER BY a.id LIMIT 100`,
      [rid, u.id],
    );
    await audit(tx, u, "read", "demo_attachment_metadata", rid);
    return data;
  });
  send(res, data);
});
recordAttachments.post("/:id/attachments", async (req, res) => {
  const u = current(req, "patient"),
    rid = id.parse(req.params.id),
    b = z
      .object({ fileName, content: z.string().min(1).max(8192) })
      .strict()
      .parse(req.body);
  const size = Buffer.byteLength(b.content, "utf8");
  if (size < 1 || size > 8192) fail(400, "Synthetic text must be 1–8192 bytes");
  const checksum = createHash("sha256").update(b.content).digest("hex");
  const r = await transaction(async (tx) => {
    await active(tx, u);
    await recordAccess(tx, u, rid);
    const r = await execute(
      tx,
      "INSERT INTO record_demo_attachments(record_id,owner_id,file_name,content_text,size_bytes,sha256) VALUES(?,?,?,?,?,?)",
      [rid, u.id, b.fileName, b.content, size, checksum],
    );
    await audit(tx, u, "create", "demo_record_attachment", r.insertId);
    return r;
  });
  send(
    res,
    { id: r.insertId, sizeBytes: size, sha256: checksum },
    "Synthetic text attachment stored; no clinical document upload",
    201,
  );
});
recordAttachments.get(
  "/:recordId/attachments/:id/download",
  async (req, res) => {
    const u = current(req, "patient"),
      rid = id.parse(req.params.recordId),
      aid = id.parse(req.params.id);
    const a = await transaction(async (tx) => {
      await recordAccess(tx, u, rid);
      const [a] = await rows<{
        fileName: string;
        content: string;
        sha256: string;
      }>(
        tx,
        "SELECT file_name AS fileName,content_text AS content,sha256 FROM record_demo_attachments WHERE id=? AND record_id=? AND owner_id=? AND is_demo=TRUE",
        [aid, rid, u.id],
      );
      if (!a) fail(404, "Attachment not found");
      if (
        !fileName.safeParse(a.fileName).success ||
        createHash("sha256").update(a.content).digest("hex") !== a.sha256
      )
        fail(503, "Attachment integrity check failed");
      await audit(tx, u, "download", "demo_record_attachment", aid);
      return a;
    });
    res.set("Cache-Control", "no-store");
    res.set("Content-Disposition", `attachment; filename="${a.fileName}"`);
    res.set("X-Content-Type-Options", "nosniff");
    res.type("text/plain").send(a.content);
  },
);

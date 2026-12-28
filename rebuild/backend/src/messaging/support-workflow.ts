import { Router } from "express";
import { z } from "zod";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { transaction, rows, execute, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
import { listQuery, scopedPage } from "../http/scoped-pagination.js";

export const supportWorkflow = Router(),
  adminOperations = Router();
supportWorkflow.use(requireAuth);
adminOperations.use(requireAuth);
const priority = z.enum(["LOW", "NORMAL", "HIGH"]);
const escalation = z.enum([
  "workflow_blocker",
  "account_access",
  "policy_question",
]);
const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("claim") }).strict(),
  z.object({ action: z.literal("release") }).strict(),
  z.object({ action: z.literal("set_priority"), priority }).strict(),
  z.object({ action: z.literal("escalate"), escalation }).strict(),
  z.object({ action: z.literal("clear_escalation") }).strict(),
]);
type Ticket = {
  ticketId: number;
  ownerId: number;
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  priority: z.infer<typeof priority>;
  escalation: z.infer<typeof escalation> | null;
  assignedWorkerId: number | null;
  updatedAt: string;
};
const selection =
  "SELECT t.id AS ticketId,t.user_id AS ownerId,t.status,COALESCE(op.priority,'NORMAL') AS priority,op.escalation,op.assigned_worker_id AS assignedWorkerId,CONCAT(DATE_FORMAT(GREATEST(t.updated_at,COALESCE(op.updated_at,t.updated_at)),'%Y-%m-%dT%H:%i:%s'),'Z') AS updatedAt";
const scoped =
  " FROM support_tickets t JOIN support_demo_scope sc ON sc.ticket_id=t.id AND sc.is_demo=TRUE JOIN users owner ON owner.id=t.user_id AND owner.is_active=TRUE AND owner.is_demo=TRUE LEFT JOIN demo_support_ticket_operations op ON op.ticket_id=t.id";
function demo(u: User) {
  if (!config.ENABLE_DEMO_DATA || !u.isDemo || config.NODE_ENV === "production")
    fail(403, "Synthetic support workflow only");
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role=? AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
        [u.id, u.role],
      )
    ).length
  )
    fail(403, "Account inactive");
}
async function audit(tx: Sql, u: User, action: string, ticketId: number) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,'demo_support_operations',?)",
    [u.id, action, String(ticketId)],
  );
}
function metadata(t: Ticket, u: User) {
  const assigned =
    t.assignedWorkerId === null ? null : Number(t.assignedWorkerId);
  return {
    ticketId: Number(t.ticketId),
    status: t.status,
    priority: t.priority,
    assignment:
      assigned === null ? "UNASSIGNED" : assigned === u.id ? "MINE" : "OTHER",
    escalation: t.escalation,
    updatedAt: t.updatedAt,
  };
}
function adminMetadata(t: Ticket, u: User) {
  return {
    ...metadata(t, u),
    assignedWorkerId:
      t.assignedWorkerId === null ? null : Number(t.assignedWorkerId),
  };
}
async function ticket(tx: Sql, tid: number): Promise<Ticket> {
  // Scope and owner existence are checked inside the same transaction as the
  // ticket lock. Consent revocation serializes with claim/assignment.
  const [t] = await rows<Ticket>(
    tx,
    selection + scoped + " WHERE t.id=? FOR UPDATE",
    [tid],
  );
  if (!t) fail(404, "Shared synthetic support ticket not found");
  return t;
}
function canRead(t: Ticket, u: User) {
  return (
    Number(t.ownerId) === u.id ||
    (u.role === "support_executive" &&
      (t.assignedWorkerId === null || Number(t.assignedWorkerId) === u.id))
  );
}
async function ensureOperations(tx: Sql, tid: number) {
  await execute(
    tx,
    "INSERT INTO demo_support_ticket_operations(ticket_id) VALUES(?) ON DUPLICATE KEY UPDATE ticket_id=ticket_id",
    [tid],
  );
}
supportWorkflow.get("/queue", async (req, res) => {
  const u = current(req, "support_executive");
  demo(u);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const found = await rows<Ticket>(
      tx,
      selection +
        scoped +
        " ORDER BY t.updated_at DESC,t.id DESC LIMIT 100 FOR SHARE",
    );
    await audit(tx, u, "read_queue", 0);
    return found.map((t) => metadata(t, u));
  });
  send(res, data);
});
// Metadata-only scalable queue; ticket bodies and owner identity remain in the
// separately authorized per-ticket workflow.
supportWorkflow.get("/queue/page", async (req, res) => {
  const u = current(req, "support_executive");
  demo(u);
  const q = listQuery
    .extend({
      priority: priority.optional(),
      assignment: z.enum(["UNASSIGNED", "MINE", "OTHER"]).optional(),
      escalation: escalation.optional(),
    })
    .strict()
    .parse(req.query);
  if (
    q.status &&
    !["all", "OPEN", "IN_PROGRESS", "RESOLVED"].includes(q.status)
  )
    fail(400, "Unsupported queue status");
  const data = await transaction(async (tx) => {
    await active(tx, u);
    let source =
      "SELECT t.id,CONCAT('Ticket #',t.id) AS title,t.status,GREATEST(t.updated_at,COALESCE(op.updated_at,t.updated_at)) AS observedAt,COALESCE(op.priority,'NORMAL') AS priority,op.escalation,CASE WHEN op.assigned_worker_id IS NULL THEN 'UNASSIGNED' WHEN op.assigned_worker_id=? THEN 'MINE' ELSE 'OTHER' END AS assignment" +
      scoped +
      " WHERE TRUE";
    const args: unknown[] = [u.id];
    if (q.priority) {
      source += " AND COALESCE(op.priority,'NORMAL')=?";
      args.push(q.priority);
    }
    if (q.assignment === "UNASSIGNED") {
      source += " AND op.assigned_worker_id IS NULL";
    } else if (q.assignment === "MINE") {
      source += " AND op.assigned_worker_id=?";
      args.push(u.id);
    } else if (q.assignment === "OTHER") {
      source += " AND op.assigned_worker_id<>?";
      args.push(u.id);
    }
    if (q.escalation) {
      source += " AND op.escalation=?";
      args.push(q.escalation);
    }
    const page = await scopedPage(
      tx,
      source,
      args,
      q,
      "x.id,x.title,x.status,CONCAT(DATE_FORMAT(x.observedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS observedAt,x.priority,x.escalation,x.assignment",
    );
    await audit(tx, u, "read_queue", 0);
    return page;
  });
  send(res, data);
});
supportWorkflow.get("/:id", async (req, res) => {
  const u = current(req);
  demo(u);
  const tid = id.parse(req.params.id);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const t = await ticket(tx, tid);
    if (!canRead(t, u)) fail(404, "Shared synthetic support ticket not found");
    await audit(tx, u, "read", tid);
    return metadata(t, u);
  });
  send(res, data);
});
supportWorkflow.patch("/:id", async (req, res) => {
  const u = current(req, "support_executive");
  demo(u);
  const tid = id.parse(req.params.id),
    b = change.parse(req.body);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const t = await ticket(tx, tid);
    const assignee =
      t.assignedWorkerId === null ? null : Number(t.assignedWorkerId);
    if (b.action === "claim") {
      if (Number(t.ownerId) === u.id) fail(409, "Cannot claim own ticket");
      if (assignee !== null) fail(409, "Ticket already assigned");
      if (t.status === "RESOLVED") fail(409, "Ticket is resolved");
    } else {
      if (assignee !== u.id)
        fail(404, "Assigned synthetic support ticket not found");
      if (t.status === "RESOLVED" && b.action !== "release")
        fail(409, "Ticket is resolved");
    }
    await ensureOperations(tx, tid);
    switch (b.action) {
      case "claim":
        await execute(
          tx,
          "UPDATE demo_support_ticket_operations SET assigned_worker_id=? WHERE ticket_id=?",
          [u.id, tid],
        );
        break;
      case "release":
        await execute(
          tx,
          "UPDATE demo_support_ticket_operations SET assigned_worker_id=NULL WHERE ticket_id=?",
          [tid],
        );
        break;
      case "set_priority":
        await execute(
          tx,
          "UPDATE demo_support_ticket_operations SET priority=? WHERE ticket_id=?",
          [b.priority, tid],
        );
        break;
      case "escalate":
        await execute(
          tx,
          "UPDATE demo_support_ticket_operations SET escalation=? WHERE ticket_id=?",
          [b.escalation, tid],
        );
        break;
      case "clear_escalation":
        await execute(
          tx,
          "UPDATE demo_support_ticket_operations SET escalation=NULL WHERE ticket_id=?",
          [tid],
        );
        break;
    }
    await audit(tx, u, b.action, tid);
    return metadata(await ticket(tx, tid), u);
  });
  send(res, data, "Synthetic workflow metadata updated");
});
adminOperations.get("/support", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const tickets = await rows<Ticket>(
      tx,
      selection +
        scoped +
        " ORDER BY t.updated_at DESC,t.id DESC LIMIT 100 FOR SHARE",
    );
    const workers = await rows<{ id: number; displayName: string }>(
      tx,
      "SELECT id,display_name AS displayName FROM users WHERE role='support_executive' AND is_demo=TRUE AND is_active=TRUE ORDER BY id LIMIT 100 FOR SHARE",
    );
    await audit(tx, u, "admin_read_queue", 0);
    return {
      tickets: tickets.map((t) => adminMetadata(t, u)),
      workers: workers.map((w) => ({
        id: Number(w.id),
        displayName: w.displayName,
      })),
    };
  });
  send(res, data);
});
adminOperations.patch("/support/:id/assignment", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const tid = id.parse(req.params.id),
    b = z
      .object({
        workerId: z
          .number()
          .int()
          .positive()
          .max(Number.MAX_SAFE_INTEGER)
          .nullable(),
      })
      .strict()
      .parse(req.body);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    if (
      b.workerId !== null &&
      !(
        await rows(
          tx,
          "SELECT id FROM users WHERE id=? AND role='support_executive' AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
          [b.workerId],
        )
      ).length
    )
      fail(404, "Active synthetic support worker not found");
    const t = await ticket(tx, tid);
    if (b.workerId === Number(t.ownerId))
      fail(409, "Cannot assign ticket to its owner");
    if (t.status === "RESOLVED" && b.workerId !== null)
      fail(409, "Ticket is resolved");
    await ensureOperations(tx, tid);
    await execute(
      tx,
      "UPDATE demo_support_ticket_operations SET assigned_worker_id=? WHERE ticket_id=?",
      [b.workerId, tid],
    );
    await audit(tx, u, "admin_assign", tid);
    return adminMetadata(await ticket(tx, tid), u);
  });
  send(res, data, "Synthetic assignment updated");
});
adminOperations.get("/summary", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const [counts] = await rows<Record<string, number | string>>(
      tx,
      `SELECT
   (SELECT COUNT(*) FROM users WHERE is_demo=TRUE AND is_active=TRUE) AS users,
   (SELECT COUNT(*) FROM users WHERE is_demo=TRUE AND is_active=TRUE AND role='patient') AS patients,
   (SELECT COUNT(*) FROM doctors d JOIN users du ON du.id=d.user_id WHERE d.is_demo=TRUE AND du.is_demo=TRUE AND du.is_active=TRUE) AS doctors,
   (SELECT COUNT(*) FROM organizations WHERE is_demo=TRUE) AS organizations,
   (SELECT COUNT(*) FROM appointments a JOIN users p ON p.id=a.patient_id JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id JOIN users du ON du.id=d.user_id WHERE p.is_demo=TRUE AND p.is_active=TRUE AND d.is_demo=TRUE AND du.is_demo=TRUE AND du.is_active=TRUE) AS appointments,
   (SELECT COUNT(*) FROM support_tickets t JOIN users owner ON owner.id=t.user_id WHERE owner.is_demo=TRUE AND owner.is_active=TRUE) AS supportTickets,
   (SELECT COUNT(*) ${scoped}) AS sharedTickets,
   (SELECT COUNT(*) ${scoped} WHERE op.assigned_worker_id IS NOT NULL) AS assignedTickets,
   (SELECT COUNT(*) ${scoped} WHERE op.escalation IS NOT NULL) AS escalatedTickets`,
    );
    if (!counts) fail(503, "Synthetic summary unavailable");
    const receipts = await rows<{
      datasetId: string;
      rowCount: number;
      mappedCount: number;
      createdAt: string;
    }>(
      tx,
      "SELECT d.dataset_id AS datasetId,d.row_count AS rowCount,(SELECT COUNT(*) FROM demo_dataset_entities e WHERE e.dataset_id=d.dataset_id) AS mappedCount,CONCAT(DATE_FORMAT(d.created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt FROM demo_dataset_imports d ORDER BY d.created_at DESC,d.dataset_id LIMIT 50",
    );
    const safe = [];
    for (const r of receipts) {
      const entities = await rows<{ entityType: string; count: number }>(
        tx,
        "SELECT entity_type AS entityType,COUNT(*) AS count FROM demo_dataset_entities WHERE dataset_id=? GROUP BY entity_type ORDER BY entity_type LIMIT 50",
        [r.datasetId],
      );
      safe.push({
        datasetId: r.datasetId,
        rowCount: Number(r.rowCount),
        mappedCount: Number(r.mappedCount),
        createdAt: r.createdAt,
        entities: entities.map((e) => ({
          entityType: e.entityType,
          count: Number(e.count),
        })),
      });
    }
    await audit(tx, u, "admin_summary", 0);
    return {
      counts: Object.fromEntries(
        Object.entries(counts).map(([k, v]) => [k, Number(v)]),
      ),
      receipts: safe,
    };
  });
  send(res, data);
});

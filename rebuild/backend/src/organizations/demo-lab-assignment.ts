import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { transaction, rows, execute, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import {
  literalContains,
  organizationPage,
} from "./organization-pagination.js";
import { id } from "../http/validation.js";

export const demoLabAssignment = Router();
demoLabAssignment.use(requireAuth);
const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("claim") }).strict(),
  z.object({ action: z.literal("release") }).strict(),
  z
    .object({
      action: z.literal("transfer"),
      technicianId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    })
    .strict(),
]);
type Action = "REGISTER" | "CLAIM" | "TRANSFER" | "RELEASE";
function demo(u: User) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic laboratory assignment only");
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='lab_technician' AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
        [u.id],
      )
    ).length
  )
    fail(403, "Demo technician account unavailable");
}
async function scope(tx: Sql, u: User, org: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT m.user_id FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.type='laboratory' AND o.is_demo=TRUE WHERE m.user_id=? AND m.organization_id=? FOR SHARE",
        [u.id, org],
      )
    ).length
  )
    fail(404, "Synthetic laboratory membership unavailable");
}
async function validTech(tx: Sql, org: number, tech: number) {
  return (
    (
      await rows(
        tx,
        "SELECT m.user_id FROM organization_members m JOIN users u ON u.id=m.user_id AND u.role='lab_technician' AND u.is_demo=TRUE AND u.is_active=TRUE JOIN organizations o ON o.id=m.organization_id AND o.type='laboratory' AND o.is_demo=TRUE WHERE m.organization_id=? AND m.user_id=? FOR SHARE",
        [org, tech],
      )
    ).length === 1
  );
}
async function event(
  tx: Sql,
  u: User,
  rid: number,
  action: Action,
  previous: number | null,
  next: number | null,
) {
  await execute(
    tx,
    "INSERT INTO demo_lab_assignment_events(request_id,actor_id,previous_technician_id,next_technician_id,action) VALUES(?,?,?,?,?)",
    [rid, u.id, previous, next, action],
  );
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,'demo_lab_assignment',?)",
    [u.id, action.toLowerCase(), String(rid)],
  );
}
type Sample = {
  requestId: number;
  organizationId: number;
  stage: string;
  rawTechnicianId: number | null;
  updatedAt: string | null;
};
const select =
  "SELECT s.request_id AS requestId,r.lab_id AS organizationId,s.stage,a.assigned_technician_id AS rawTechnicianId,CONCAT(DATE_FORMAT(a.updated_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS updatedAt FROM demo_lab_samples s JOIN lab_requests r ON r.id=s.request_id AND r.is_demo=TRUE AND r.status='REVIEWED' JOIN users p ON p.id=r.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE JOIN lab_tests t ON t.id=r.test_id AND t.is_demo=TRUE LEFT JOIN demo_lab_sample_assignments a ON a.request_id=s.request_id";
async function sample(tx: Sql, u: User, rid: number) {
  const [s] = await rows<Sample>(
    tx,
    select + " WHERE s.request_id=? FOR UPDATE",
    [rid],
  );
  if (!s) fail(404, "Reviewed synthetic sample unavailable");
  await scope(tx, u, Number(s.organizationId));
  return s;
}
async function metadata(tx: Sql, u: User, s: Sample) {
  const raw = s.rawTechnicianId === null ? null : Number(s.rawTechnicianId);
  const actual =
    raw !== null && (await validTech(tx, Number(s.organizationId), raw))
      ? raw
      : null;
  return {
    requestId: Number(s.requestId),
    stage: s.stage,
    assignedTechnicianId: actual,
    assignment:
      actual === null ? "UNASSIGNED" : actual === u.id ? "MINE" : "OTHER",
    updatedAt: s.updatedAt,
  };
}
// Used by the existing sample start/stage transaction after actor/request/
// membership locking. Every new sample gets an explicit assignment event.
export async function registerLabAssignment(
  tx: Sql,
  u: User,
  rid: number,
  org: number,
  tech: number = u.id,
) {
  if (!(await validTech(tx, org, tech)))
    fail(404, "Active synthetic lab technician unavailable");
  await execute(
    tx,
    "INSERT INTO demo_lab_sample_assignments(request_id,assigned_technician_id) VALUES(?,?)",
    [rid, tech],
  );
  await event(tx, u, rid, "REGISTER", null, tech);
}
export async function requireCurrentLabAssignee(
  tx: Sql,
  u: User,
  rid: number,
  org: number,
) {
  const [a] = await rows<{ assignedTechnicianId: number | null }>(
    tx,
    "SELECT assigned_technician_id AS assignedTechnicianId FROM demo_lab_sample_assignments WHERE request_id=? FOR UPDATE",
    [rid],
  );
  if (
    !a ||
    a.assignedTechnicianId === null ||
    Number(a.assignedTechnicianId) !== u.id ||
    !(await validTech(tx, org, u.id))
  )
    fail(
      409,
      "Claim or transfer the synthetic sample before advancing its stage",
    );
}
demoLabAssignment.get("/", async (req, res) => {
  const u = current(req, "lab_technician");
  demo(u);
  const { organizationId: org } = z
    .object({ organizationId: id })
    .strict()
    .parse(req.query);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    await scope(tx, u, org);
    const technicians = await rows<{ id: number; displayName: string }>(
      tx,
      "SELECT u.id,u.display_name AS displayName FROM organization_members m JOIN users u ON u.id=m.user_id AND u.role='lab_technician' AND u.is_demo=TRUE AND u.is_active=TRUE WHERE m.organization_id=? ORDER BY u.id LIMIT 100 FOR SHARE",
      [org],
    );
    const samples = await rows<Sample>(
      tx,
      select +
        " WHERE r.lab_id=? ORDER BY s.request_id DESC LIMIT 100 FOR SHARE",
      [org],
    );
    const assignments = [];
    for (const s of samples) assignments.push(await metadata(tx, u, s));
    return {
      organizationId: org,
      technicians: technicians.map((x) => ({
        id: Number(x.id),
        displayName: x.displayName,
      })),
      assignments,
    };
  });
  send(res, data);
});
demoLabAssignment.get("/samples", async (req, res) => {
  const u = current(req, "lab_technician");
  demo(u);
  const q = organizationPage
    .extend({
      stage: z
        .enum([
          "REGISTERED",
          "RECEIVED",
          "PROCESSING",
          "COMPLETED",
          "CANCELLED",
        ])
        .optional(),
    })
    .strict()
    .parse(req.query);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    await scope(tx, u, q.organizationId);
    let filter = " WHERE r.lab_id=?";
    const values: (string | number)[] = [q.organizationId];
    if (q.stage) {
      filter += " AND s.stage=?";
      values.push(q.stage);
    }
    if (q.search) {
      filter +=
        " AND (s.sample_reference LIKE ? ESCAPE '!' OR CAST(s.request_id AS CHAR) LIKE ? ESCAPE '!')";
      const term = literalContains(q.search);
      values.push(term, term);
    }
    const [count] = await rows<{ total: number }>(
      tx,
      "SELECT COUNT(*) AS total" +
        select.slice(select.indexOf(" FROM ")) +
        filter,
      values,
    );
    const samples = await rows<Sample>(
      tx,
      select +
        filter +
        (q.sort === "oldest"
          ? " ORDER BY s.request_id ASC"
          : " ORDER BY s.request_id DESC") +
        " LIMIT ? OFFSET ?",
      [...values, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const assignments = [];
    for (const s of samples) assignments.push(await metadata(tx, u, s));
    return {
      organizationId: q.organizationId,
      page: q.page,
      pageSize: q.pageSize,
      total: Number(count?.total ?? 0),
      assignments,
    };
  });
  send(res, data);
});
demoLabAssignment.patch("/samples/:id", async (req, res) => {
  const u = current(req, "lab_technician");
  demo(u);
  const rid = id.parse(req.params.id),
    b = change.parse(req.body);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const s = await sample(tx, u, rid);
    if (["COMPLETED", "CANCELLED"].includes(s.stage))
      fail(409, "Terminal synthetic sample cannot be reassigned");
    const org = Number(s.organizationId),
      previous = s.rawTechnicianId === null ? null : Number(s.rawTechnicianId);
    const actual =
      previous !== null && (await validTech(tx, org, previous))
        ? previous
        : null;
    let next: number | null, action: Action;
    if (b.action === "claim") {
      if (actual !== null) fail(409, "Synthetic sample already assigned");
      next = u.id;
      action = "CLAIM";
    } else {
      if (actual !== u.id)
        fail(
          409,
          "Only the current assigned technician can transfer or release",
        );
      if (b.action === "release") {
        next = null;
        action = "RELEASE";
      } else {
        if (b.technicianId === u.id) fail(409, "Select a different technician");
        if (!(await validTech(tx, org, b.technicianId)))
          fail(404, "Active synthetic lab technician unavailable");
        next = b.technicianId;
        action = "TRANSFER";
      }
    }
    await execute(
      tx,
      "INSERT INTO demo_lab_sample_assignments(request_id,assigned_technician_id) VALUES(?,?) ON DUPLICATE KEY UPDATE assigned_technician_id=VALUES(assigned_technician_id),updated_at=UTC_TIMESTAMP()",
      [rid, next],
    );
    await event(tx, u, rid, action, previous, next);
    return metadata(tx, u, await sample(tx, u, rid));
  });
  send(res, data, "Synthetic assignment updated");
});
demoLabAssignment.get("/samples/:id/history", async (req, res) => {
  const u = current(req, "lab_technician");
  demo(u);
  const rid = id.parse(req.params.id);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    await sample(tx, u, rid);
    const found = await rows<{
      action: Action;
      previousTechnicianId: number | null;
      nextTechnicianId: number | null;
      createdAt: string;
    }>(
      tx,
      "SELECT action,previous_technician_id AS previousTechnicianId,next_technician_id AS nextTechnicianId,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt FROM demo_lab_assignment_events WHERE request_id=? ORDER BY id DESC LIMIT 100",
      [rid],
    );
    return found.reverse().map((e) => ({
      ...e,
      previousTechnicianId:
        e.previousTechnicianId === null ? null : Number(e.previousTechnicianId),
      nextTechnicianId:
        e.nextTechnicianId === null ? null : Number(e.nextTechnicianId),
    }));
  });
  send(res, data);
});

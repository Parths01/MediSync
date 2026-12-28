import { assertDemoHospitalGate } from "./demo-hospital-policy.js";
import { Router } from "express";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { config } from "../config/config.js";
import { current, requireAuth, type AuthRequest, type User } from "../accounts/auth.js";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
import { todayIST } from "../patients/patient-extended.js";
import {
  registerLabAssignment,
  requireCurrentLabAssignee,
} from "./demo-lab-assignment.js";
export const operationalTools = Router();
operationalTools.use(requireAuth);
type ServiceRole = "pharmacist" | "lab_technician" | "hospital_admin";
type OrgType = "pharmacy" | "laboratory" | "hospital";
function actor(req: AuthRequest, role: ServiceRole) {
  const u = current(req, role);
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic administrative workspace required");
  return u;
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
    fail(403, "Demo staff account unavailable");
}
async function orgScope(tx: Sql, u: User, orgId: number, type: OrgType) {
  if (
    !(
      await rows(
        tx,
        "SELECT m.organization_id FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.type=? AND o.is_demo=TRUE WHERE m.user_id=? AND m.organization_id=? FOR SHARE",
        [type, u.id, orgId],
      )
    ).length
  )
    fail(404, "Synthetic organization membership unavailable");
}
const memberships =
  " JOIN organizations o ON o.id=m.organization_id AND o.is_demo=TRUE ";
async function orgs(u: User, type: OrgType) {
  return rows(
    pool,
    `SELECT o.id,o.name FROM organization_members m${memberships}WHERE m.user_id=? AND o.type=? ORDER BY o.id LIMIT 100`,
    [u.id, type],
  );
}
const stamp = (a: string, c: string) =>
  `CONCAT(DATE_FORMAT(${a}.${c},'%Y-%m-%dT%H:%i:%s'),'Z')`;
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
const date = z.string().date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const blank = z.object({}).strict();
const today = () => todayIST();
const future = (days: number) => todayIST(Date.now() + days * 86400000);
operationalTools.get("/pharmacy", async (req, res) => {
  const u = actor(req, "pharmacist"),
    organizations = await orgs(u, "pharmacy");
  const catalog = await rows(
    pool,
    `SELECT c.pharmacy_id AS organizationId,c.medicine_id AS medicineId,d.name FROM pharmacy_catalog c JOIN medicines d ON d.id=c.medicine_id AND d.is_demo=TRUE AND d.prescription_required=FALSE JOIN organization_members m ON m.organization_id=c.pharmacy_id ${memberships}WHERE m.user_id=? AND o.type='pharmacy' ORDER BY c.pharmacy_id,d.name LIMIT 200`,
    [u.id],
  );
  const batches = await rows(
    pool,
    `SELECT b.id,b.pharmacy_id AS organizationId,b.medicine_id AS medicineId,d.name AS medicineName,b.batch_label AS batchLabel,b.quantity,DATE_FORMAT(b.expiry_date,'%Y-%m-%d') AS expiryDate,${stamp("b", "updated_at")} AS updatedAt FROM demo_pharmacy_batches b JOIN medicines d ON d.id=b.medicine_id AND d.is_demo=TRUE AND d.prescription_required=FALSE JOIN organization_members m ON m.organization_id=b.pharmacy_id ${memberships}WHERE m.user_id=? AND o.type='pharmacy' ORDER BY b.id DESC LIMIT 200`,
    [u.id],
  );
  send(res, { organizations, catalog, batches });
});
const batchInput = z
  .object({
    organizationId: id,
    medicineId: id,
    batchLabel: z.string().regex(/^DEMO-BATCH-[A-Z0-9][A-Z0-9-]{0,23}$/),
    quantity: z.number().int().min(0).max(10000),
    expiryDate: date.nullable(),
  })
  .strict();
operationalTools.post("/pharmacy/batches", async (req, res) => {
  const u = actor(req, "pharmacist"),
    b = batchInput.parse(req.body);
  if (
    b.expiryDate !== null &&
    (b.expiryDate < today() || b.expiryDate > future(730))
  )
    fail(400, "Synthetic expiry metadata must be today through two years");
  const inserted = await transaction(async (tx) => {
    await active(tx, u);
    await orgScope(tx, u, b.organizationId, "pharmacy");
    if (
      !(
        await rows(
          tx,
          "SELECT c.medicine_id FROM pharmacy_catalog c JOIN medicines d ON d.id=c.medicine_id AND d.is_demo=TRUE AND d.prescription_required=FALSE WHERE c.pharmacy_id=? AND c.medicine_id=? FOR SHARE",
          [b.organizationId, b.medicineId],
        )
      ).length
    )
      fail(404, "Synthetic nonprescription catalog item unavailable");
    const r = await execute(
      tx,
      "INSERT INTO demo_pharmacy_batches(pharmacy_id,medicine_id,batch_label,quantity,expiry_date) VALUES(?,?,?,?,?)",
      [b.organizationId, b.medicineId, b.batchLabel, b.quantity, b.expiryDate],
    );
    if (b.quantity > 0)
      await execute(
        tx,
        "INSERT INTO demo_pharmacy_stock_movements(batch_id,actor_id,action,quantity,balance_after,reason) VALUES(?,?,'ADD',?,?,'training_count')",
        [r.insertId, u.id, b.quantity, b.quantity],
      );
    await audit(tx, u, "create", "demo_pharmacy_batch", r.insertId);
    return r;
  });
  send(
    res,
    { id: inserted.insertId },
    "Synthetic batch metadata saved; no dispensing or real inventory",
    201,
  );
});
async function lockBatch(tx: Sql, u: User, bid: number) {
  const [b] = await rows<{ orgId: number; quantity: number }>(
    tx,
    "SELECT b.pharmacy_id AS orgId,b.quantity FROM demo_pharmacy_batches b JOIN medicines d ON d.id=b.medicine_id AND d.is_demo=TRUE AND d.prescription_required=FALSE WHERE b.id=? FOR UPDATE",
    [bid],
  );
  if (!b) fail(404, "Synthetic batch unavailable");
  await orgScope(tx, u, b.orgId, "pharmacy");
  return b;
}
operationalTools.patch("/pharmacy/batches/:id/stock", async (req, res) => {
  const u = actor(req, "pharmacist"),
    bid = id.parse(req.params.id),
    b = z
      .object({
        action: z.enum(["ADD", "REMOVE"]),
        quantity: z.number().int().min(1).max(1000),
        reason: z.enum(["training_count", "training_adjustment"]),
      })
      .strict()
      .parse(req.body);
  const quantity = await transaction(async (tx) => {
    await active(tx, u);
    const item = await lockBatch(tx, u, bid),
      next = Number(item.quantity) + (b.action === "ADD" ? 1 : -1) * b.quantity;
    if (next < 0 || next > 10000)
      fail(409, "Synthetic stock balance outside allowed bounds");
    await execute(
      tx,
      "UPDATE demo_pharmacy_batches SET quantity=? WHERE id=?",
      [next, bid],
    );
    await execute(
      tx,
      "INSERT INTO demo_pharmacy_stock_movements(batch_id,actor_id,action,quantity,balance_after,reason) VALUES(?,?,?,?,?,?)",
      [bid, u.id, b.action, b.quantity, next, b.reason],
    );
    await audit(tx, u, "adjust_training_stock", "demo_pharmacy_batch", bid);
    return next;
  });
  send(
    res,
    { quantity },
    "Synthetic training balance updated; no order fulfillment",
  );
});
operationalTools.get("/pharmacy/batches/:id/movements", async (req, res) => {
  const u = actor(req, "pharmacist"),
    bid = id.parse(req.params.id);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    await lockBatch(tx, u, bid);
    return rows(
      tx,
      `SELECT action,quantity,balance_after AS balanceAfter,reason,${stamp("s", "created_at")} AS createdAt FROM demo_pharmacy_stock_movements s WHERE s.batch_id=? ORDER BY s.id DESC LIMIT 100`,
      [bid],
    );
  });
  send(res, data);
});
// Sample-chain states are workflow practice only, with no actual specimens, analytical values or clinical results.
async function labAccess(tx: Sql, u: User, rid: number) {
  const [r] = await rows<{ orgId: number; status: string }>(
    tx,
    "SELECT r.lab_id AS orgId,r.status FROM lab_requests r JOIN users p ON p.id=r.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE JOIN lab_tests t ON t.id=r.test_id AND t.is_demo=TRUE WHERE r.id=? AND r.is_demo=TRUE FOR UPDATE",
    [rid],
  );
  if (!r || r.status !== "REVIEWED")
    fail(404, "Reviewed synthetic lab request unavailable");
  await orgScope(tx, u, r.orgId, "laboratory");
  return r;
}
operationalTools.get("/laboratory", async (req, res) => {
  const u = actor(req, "lab_technician");
  const requests = await rows(
    pool,
    `SELECT r.id AS requestId,r.lab_id AS organizationId,t.name AS testName,DATE_FORMAT(r.requested_date,'%Y-%m-%d') AS requestedDate,s.stage,s.sample_reference AS sampleReference,tech.id AS assignedTechnicianId,CASE WHEN s.request_id IS NULL THEN NULL WHEN tech.id IS NULL THEN 'UNASSIGNED' WHEN tech.id=m.user_id THEN 'MINE' ELSE 'OTHER' END AS assignment FROM lab_requests r JOIN users p ON p.id=r.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE JOIN lab_tests t ON t.id=r.test_id AND t.is_demo=TRUE JOIN organization_members m ON m.organization_id=r.lab_id ${memberships}LEFT JOIN demo_lab_samples s ON s.request_id=r.id LEFT JOIN demo_lab_sample_assignments a ON a.request_id=s.request_id LEFT JOIN organization_members am ON am.organization_id=r.lab_id AND am.user_id=a.assigned_technician_id LEFT JOIN users tech ON tech.id=am.user_id AND tech.role='lab_technician' AND tech.is_demo=TRUE AND tech.is_active=TRUE WHERE r.is_demo=TRUE AND r.status='REVIEWED' AND m.user_id=? AND o.type='laboratory' ORDER BY r.id DESC LIMIT 100`,
    [u.id],
  );
  send(res, { requests });
});
const confirm = z
  .object({
    confirmedTraining: z.literal(true),
    technicianId: z
      .number()
      .int()
      .positive()
      .max(Number.MAX_SAFE_INTEGER)
      .optional(),
  })
  .strict();
operationalTools.post("/laboratory/:requestId/start", async (req, res) => {
  const u = actor(req, "lab_technician"),
    rid = id.parse(req.params.requestId);
  const b = confirm.parse(req.body);
  const sampleReference =
    "DEMO-SAMPLE-" + randomBytes(8).toString("hex").toUpperCase();
  await transaction(async (tx) => {
    await active(tx, u);
    const request = await labAccess(tx, u, rid);
    await execute(
      tx,
      "INSERT INTO demo_lab_samples(request_id,sample_reference,stage) VALUES(?,?,'REGISTERED')",
      [rid, sampleReference],
    );
    await registerLabAssignment(
      tx,
      u,
      rid,
      Number(request.orgId),
      b.technicianId ?? u.id,
    );
    await execute(
      tx,
      "INSERT INTO demo_lab_sample_events(request_id,actor_id,stage) VALUES(?,?,'REGISTERED')",
      [rid, u.id],
    );
    await audit(tx, u, "register_training_sample", "demo_lab_sample", rid);
  });
  send(
    res,
    { sampleReference, stage: "REGISTERED" },
    "Synthetic sample-chain exercise registered; no actual specimen",
    201,
  );
});
const nextStage: Record<string, string[]> = {
  REGISTERED: ["RECEIVED", "CANCELLED"],
  RECEIVED: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};
operationalTools.patch("/laboratory/:requestId/stage", async (req, res) => {
  const u = actor(req, "lab_technician"),
    rid = id.parse(req.params.requestId),
    b = z
      .object({
        stage: z.enum(["RECEIVED", "PROCESSING", "COMPLETED", "CANCELLED"]),
        confirmedTraining: z.literal(true),
      })
      .strict()
      .parse(req.body);
  await transaction(async (tx) => {
    await active(tx, u);
    const request = await labAccess(tx, u, rid);
    const [s] = await rows<{ stage: string }>(
      tx,
      "SELECT stage FROM demo_lab_samples WHERE request_id=? FOR UPDATE",
      [rid],
    );
    if (!s) fail(404, "Synthetic sample-chain unavailable");
    await requireCurrentLabAssignee(tx, u, rid, Number(request.orgId));
    if (!nextStage[s.stage]?.includes(b.stage))
      fail(409, "Invalid synthetic sample-chain transition");
    await execute(
      tx,
      "UPDATE demo_lab_samples SET stage=? WHERE request_id=?",
      [b.stage, rid],
    );
    await execute(
      tx,
      "INSERT INTO demo_lab_sample_events(request_id,actor_id,stage) VALUES(?,?,?)",
      [rid, u.id, b.stage],
    );
    await audit(tx, u, "advance_training_sample", "demo_lab_sample", rid);
  });
  send(
    res,
    { stage: b.stage },
    "Synthetic workflow stage updated; not a diagnostic result",
  );
});
operationalTools.get("/laboratory/:requestId/history", async (req, res) => {
  const u = actor(req, "lab_technician"),
    rid = id.parse(req.params.requestId);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    await labAccess(tx, u, rid);
    return rows(
      tx,
      `SELECT stage,${stamp("e", "created_at")} AS createdAt FROM demo_lab_sample_events e WHERE request_id=? ORDER BY id LIMIT 100`,
      [rid],
    );
  });
  send(res, data);
});
// Hospital administrative rehearsal. No real shifts, equipment readiness, admission or patient identifiers.
operationalTools.get("/hospital", async (req, res) => {
  const u = actor(req, "hospital_admin"),
    organizations = await orgs(u, "hospital");
  const staff = await rows(
    pool,
    `SELECT m.organization_id AS organizationId,s.id AS userId,s.display_name AS displayName,s.role FROM organization_members m JOIN users s ON s.id=m.user_id AND s.is_demo=TRUE AND s.is_active=TRUE AND s.role IN ('doctor','receptionist') JOIN organizations o ON o.id=m.organization_id AND o.is_demo=TRUE AND o.type='hospital' JOIN organization_members admin ON admin.organization_id=o.id AND admin.user_id=? ORDER BY o.id,s.id LIMIT 200`,
    [u.id],
  );
  const shifts = await rows(
    pool,
    `SELECT h.id,h.hospital_id AS organizationId,h.staff_id AS staffId,s.display_name AS staffName,DATE_FORMAT(h.shift_date,'%Y-%m-%d') AS shiftDate,TIME_FORMAT(h.start_time,'%H:%i') AS startTime,TIME_FORMAT(h.end_time,'%H:%i') AS endTime,h.status FROM demo_hospital_shifts h JOIN users s ON s.id=h.staff_id AND s.is_demo=TRUE JOIN organization_members m ON m.organization_id=h.hospital_id ${memberships}WHERE m.user_id=? AND o.type='hospital' ORDER BY h.shift_date DESC,h.id DESC LIMIT 100`,
    [u.id],
  );
  const equipment = await rows(
    pool,
    `SELECT e.id,e.hospital_id AS organizationId,e.label,e.category,e.status FROM demo_hospital_equipment e JOIN organization_members m ON m.organization_id=e.hospital_id ${memberships}WHERE m.user_id=? AND o.type='hospital' ORDER BY e.id DESC LIMIT 100`,
    [u.id],
  );
  const beds = await rows<Record<string, unknown>>(
    pool,
    `SELECT b.id AS bedId,w.hospital_id AS organizationId,w.name AS wardName,b.bed_label AS bedLabel,b.maintenance,EXISTS(SELECT 1 FROM hospital_intake_requests i WHERE i.bed_id=b.id AND i.hospital_id=w.hospital_id AND i.is_demo=TRUE AND i.status='RESERVED') AS reserved,(SELECT COUNT(*) FROM hospital_intake_requests i WHERE i.bed_id=b.id AND i.hospital_id=w.hospital_id AND i.is_demo=TRUE) AS requestCount,(SELECT COUNT(*) FROM hospital_intake_requests i WHERE i.bed_id=b.id AND i.hospital_id=w.hospital_id AND i.is_demo=TRUE AND i.status='RELEASED') AS releaseCount FROM hospital_beds b JOIN hospital_wards w ON w.id=b.ward_id AND w.is_demo=TRUE JOIN organization_members m ON m.organization_id=w.hospital_id ${memberships}WHERE m.user_id=? AND o.type='hospital' AND b.is_demo=TRUE ORDER BY b.id LIMIT 100`,
    [u.id],
  );
  send(res, {
    organizations,
    staff,
    shifts,
    equipment,
    beds: beds.map((b) => ({
      ...b,
      maintenance: Boolean(b.maintenance),
      reserved: Boolean(b.reserved),
      requestCount: Number(b.requestCount),
      releaseCount: Number(b.releaseCount),
    })),
  });
});
const shiftIn = z
  .object({
    organizationId: id,
    staffId: id,
    shiftDate: date,
    startTime: time,
    endTime: time,
  })
  .strict();
const minute = (s: string) =>
  Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
operationalTools.post("/hospital/shifts", async (req, res) => {
  const u = actor(req, "hospital_admin"),
    b = shiftIn.parse(req.body);
  if (
    b.shiftDate < today() ||
    b.shiftDate > future(90) ||
    minute(b.endTime) <= minute(b.startTime) ||
    minute(b.endTime) - minute(b.startTime) > 720
  )
    fail(
      400,
      "Synthetic shift must be within 90 days, same day and at most 12 hours",
    );
  const r = await transaction(async (tx) => {
    await active(tx, u);
    await orgScope(tx, u, b.organizationId, "hospital");
    await assertDemoHospitalGate(tx, b.organizationId, "staff_scheduling_open");
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM users WHERE id=? AND is_demo=TRUE AND is_active=TRUE AND role IN ('doctor','receptionist') FOR UPDATE",
          [b.staffId],
        )
      ).length
    )
      fail(404, "Synthetic staff unavailable");
    if (
      !(
        await rows(
          tx,
          "SELECT user_id FROM organization_members WHERE organization_id=? AND user_id=? FOR SHARE",
          [b.organizationId, b.staffId],
        )
      ).length
    )
      fail(404, "Synthetic staff not a member of this hospital");
    if (
      (
        await rows(
          tx,
          "SELECT id FROM demo_hospital_shifts WHERE staff_id=? AND shift_date=? AND status='ACTIVE' AND start_time<? AND end_time>? FOR UPDATE",
          [b.staffId, b.shiftDate, b.endTime + ":00", b.startTime + ":00"],
        )
      ).length
    )
      fail(409, "Synthetic shift overlaps an active shift");
    const r = await execute(
      tx,
      "INSERT INTO demo_hospital_shifts(hospital_id,staff_id,shift_date,start_time,end_time) VALUES(?,?,?,?,?)",
      [
        b.organizationId,
        b.staffId,
        b.shiftDate,
        b.startTime + ":00",
        b.endTime + ":00",
      ],
    );
    await audit(
      tx,
      u,
      "create_training_shift",
      "demo_hospital_shift",
      r.insertId,
    );
    return r;
  });
  send(
    res,
    { id: r.insertId },
    "Synthetic staffing exercise saved; not an employment schedule",
    201,
  );
});
operationalTools.patch("/hospital/shifts/:id/cancel", async (req, res) => {
  const u = actor(req, "hospital_admin"),
    sid = id.parse(req.params.id);
  blank.parse(req.body ?? {});
  await transaction(async (tx) => {
    await active(tx, u);
    const [r] = await rows<{
      orgId: number;
      status: string;
      shiftDate: string;
    }>(
      tx,
      "SELECT hospital_id AS orgId,status,DATE_FORMAT(shift_date,'%Y-%m-%d') AS shiftDate FROM demo_hospital_shifts WHERE id=? FOR UPDATE",
      [sid],
    );
    if (!r) fail(404, "Synthetic shift unavailable");
    await orgScope(tx, u, r.orgId, "hospital");
    if (r.status !== "ACTIVE" || r.shiftDate < today())
      fail(
        409,
        "Only a current or future active training shift can be cancelled",
      );
    await execute(
      tx,
      "UPDATE demo_hospital_shifts SET status='CANCELLED' WHERE id=?",
      [sid],
    );
    await audit(tx, u, "cancel_training_shift", "demo_hospital_shift", sid);
  });
  send(res, { status: "CANCELLED" }, "Synthetic shift cancelled");
});
const equipmentIn = z
  .object({
    organizationId: id,
    label: z.string().regex(/^Demo Equipment [A-Za-z0-9][A-Za-z0-9 -]{0,60}$/),
    category: z.enum(["training_device", "office", "facility"]),
  })
  .strict();
operationalTools.post("/hospital/equipment", async (req, res) => {
  const u = actor(req, "hospital_admin"),
    b = equipmentIn.parse(req.body);
  const r = await transaction(async (tx) => {
    await active(tx, u);
    await orgScope(tx, u, b.organizationId, "hospital");
    const r = await execute(
      tx,
      "INSERT INTO demo_hospital_equipment(hospital_id,label,category) VALUES(?,?,?)",
      [b.organizationId, b.label, b.category],
    );
    await audit(
      tx,
      u,
      "create_training_equipment",
      "demo_hospital_equipment",
      r.insertId,
    );
    return r;
  });
  send(
    res,
    { id: r.insertId },
    "Synthetic equipment label saved; not actual device readiness",
    201,
  );
});
operationalTools.patch("/hospital/equipment/:id/status", async (req, res) => {
  const u = actor(req, "hospital_admin"),
    eid = id.parse(req.params.id),
    b = z
      .object({ status: z.enum(["AVAILABLE", "MAINTENANCE", "RETIRED"]) })
      .strict()
      .parse(req.body);
  await transaction(async (tx) => {
    await active(tx, u);
    const [r] = await rows<{ orgId: number; status: string }>(
      tx,
      "SELECT hospital_id AS orgId,status FROM demo_hospital_equipment WHERE id=? FOR UPDATE",
      [eid],
    );
    if (!r) fail(404, "Synthetic equipment unavailable");
    await orgScope(tx, u, r.orgId, "hospital");
    if (r.status === "RETIRED" || r.status === b.status)
      fail(409, "Invalid synthetic equipment transition");
    if (
      b.status === "RETIRED" &&
      (
        await rows(
          tx,
          "SELECT id FROM demo_hospital_maintenance WHERE equipment_id=? AND status='PLANNED' FOR UPDATE",
          [eid],
        )
      ).length
    )
      fail(
        409,
        "Resolve planned training maintenance before retiring equipment",
      );
    await execute(
      tx,
      "UPDATE demo_hospital_equipment SET status=? WHERE id=?",
      [b.status, eid],
    );
    await audit(
      tx,
      u,
      "update_training_equipment",
      "demo_hospital_equipment",
      eid,
    );
  });
  send(
    res,
    { status: b.status },
    "Synthetic equipment state updated; not a care device readiness claim",
  );
});

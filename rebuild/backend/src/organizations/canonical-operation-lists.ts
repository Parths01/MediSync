// Canonical v1 read surfaces from actual local training workflows. No clinical
// scheduling, actual money transfer, settlement, or live service activation.
import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { rows, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
import { listQuery, scopedPage } from "../http/scoped-pagination.js";
import type { ListQuery } from "../http/scoped-pagination.js";
export const canonicalDepartments = Router(),
  canonicalQueues = Router(),
  canonicalInvoices = Router(),
  canonicalRefunds = Router(),
  canonicalPayments = Router(),
  canonicalDataImports = Router();
for (const router of [
  canonicalDepartments,
  canonicalQueues,
  canonicalInvoices,
  canonicalRefunds,
  canonicalPayments,
  canonicalDataImports,
])
  router.use(requireAuth);
const allowed = (q: ListQuery, statuses: readonly string[]) => {
  if (q.status && q.status !== "all" && !statuses.includes(q.status))
    fail(400, "Unsupported list status");
};
function demo(u: User) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic operation workspace only");
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role=? AND is_demo=TRUE AND is_active=TRUE FOR SHARE",
        [u.id, u.role],
      )
    ).length
  )
    fail(403, "Synthetic account unavailable");
}
async function hospitalScope(tx: Sql, u: User, hospitalId: number) {
  await active(tx, u);
  if (
    !(
      await rows(
        tx,
        "SELECT o.id FROM organizations o JOIN organization_members m ON m.organization_id=o.id WHERE o.id=? AND m.user_id=? AND o.type='hospital' AND o.is_demo=TRUE FOR SHARE",
        [hospitalId, u.id],
      )
    ).length
  )
    fail(404, "Scoped synthetic hospital unavailable");
}
const core =
  "x.id,x.title,x.status,CONCAT(DATE_FORMAT(x.observedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS observedAt";
canonicalDepartments.get("/", async (req, res) => {
  const u = current(req, "hospital_admin");
  demo(u);
  const q = listQuery
    .extend({
      hospitalId: id,
      branchId: id.optional(),
      type: z
        .enum([
          "administration",
          "outpatient_training",
          "lab_training",
          "facility",
        ])
        .optional(),
    })
    .strict()
    .parse(req.query);
  allowed(q, ["ACTIVE", "ARCHIVED"]);
  const data = await transaction(async (tx) => {
    await hospitalScope(tx, u, q.hospitalId);
    if (
      q.branchId !== undefined &&
      !(
        await rows(
          tx,
          "SELECT id FROM demo_hospital_branches WHERE id=? AND hospital_id=? FOR SHARE",
          [q.branchId, q.hospitalId],
        )
      ).length
    )
      fail(404, "Scoped branch unavailable");
    let source =
      "SELECT d.id,d.label AS title,d.status,d.created_at AS observedAt,b.id AS branchId,b.label AS branchLabel,d.type,b.hospital_id AS hospitalId FROM demo_hospital_departments d JOIN demo_hospital_branches b ON b.id=d.branch_id WHERE b.hospital_id=?";
    const args: unknown[] = [q.hospitalId];
    if (q.branchId !== undefined) {
      source += " AND b.id=?";
      args.push(q.branchId);
    }
    if (q.type) {
      source += " AND d.type=?";
      args.push(q.type);
    }
    return scopedPage(
      tx,
      source,
      args,
      q,
      core + ",x.branchId,x.branchLabel,x.type,x.hospitalId",
    );
  });
  send(res, data);
});

const queueRoles = [
  "patient",
  "doctor",
  "hospital_admin",
  "receptionist",
] as const;
canonicalQueues.get("/", async (req, res) => {
  const u = current(req, ...queueRoles);
  demo(u);
  const q = listQuery.strict().parse(req.query);
  allowed(q, ["WAITING", "CALLED", "COMPLETED", "CANCELLED"]);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    let scope: string;
    if (u.role === "patient") scope = "a.patient_id=?";
    else if (u.role === "doctor") scope = "d.user_id=?";
    else
      scope =
        "EXISTS(SELECT 1 FROM organization_members m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=? AND o.id=d.organization_id AND o.type='hospital' AND o.is_demo=TRUE)";
    const source =
      "SELECT q.id,du.display_name AS title,q.status,q.created_at AS observedAt,a.id AS appointmentId,d.id AS doctorId,sl.starts_at AS startsAt FROM demo_appointment_queue q JOIN appointments a ON a.id=q.appointment_id JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE AND p.role='patient' JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.is_active=TRUE AND du.role='doctor' WHERE " +
      scope;
    return scopedPage(
      tx,
      source,
      [u.id],
      q,
      core +
        ",x.appointmentId,x.doctorId,CONCAT(DATE_FORMAT(x.startsAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS startsAt",
    );
  });
  send(res, data);
});
canonicalInvoices.get("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const q = listQuery.strict().parse(req.query);
  allowed(q, ["PENDING", "SUCCEEDED", "DECLINED", "REFUNDED"]);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    return scopedPage(
      tx,
      "SELECT id,reference AS title,status,created_at AS observedAt,total_paise AS illustrativeAmountPaise,currency FROM demo_training_invoices WHERE patient_id=?",
      [u.id],
      q,
      core + ",x.illustrativeAmountPaise,x.currency",
    );
  });
  send(res, data);
});
canonicalRefunds.get("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const q = listQuery.strict().parse(req.query);
  allowed(q, ["REFUNDED"]);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    return scopedPage(
      tx,
      "SELECT i.id,i.reference AS title,i.status,e.created_at AS observedAt,i.total_paise AS illustrativeAmountPaise,i.currency FROM demo_training_invoices i JOIN demo_training_invoice_events e ON e.invoice_id=i.id AND e.status='REFUNDED' WHERE i.patient_id=? AND i.status='REFUNDED'",
      [u.id],
      q,
      core + ",x.illustrativeAmountPaise,x.currency",
    );
  });
  send(res, data);
});
canonicalPayments.get("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const q = listQuery.strict().parse(req.query);
  allowed(q, ["SIMULATED_SUCCESS", "SIMULATED_DECLINED"]);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    return scopedPage(
      tx,
      "SELECT id,reference AS title,status,created_at AS observedAt,amount_paise AS illustrativeAmountPaise,currency FROM demo_payment_simulations WHERE patient_id=?",
      [u.id],
      q,
      core + ",x.illustrativeAmountPaise,x.currency",
    );
  });
  send(res, data);
});
canonicalDataImports.get("/", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const q = listQuery.strict().parse(req.query);
  allowed(q, ["IMPORTED"]);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const source =
      "SELECT d.dataset_id AS id,d.dataset_id AS title,'IMPORTED' AS status,d.created_at AS observedAt,d.row_count AS rowCount,(SELECT COUNT(*) FROM demo_dataset_entities e WHERE e.dataset_id=d.dataset_id) AS mappedCount,COALESCE(x.extra_rows,0) AS extraRows FROM demo_dataset_imports d LEFT JOIN demo_expanded_dataset_runs x ON x.dataset_id=d.dataset_id";
    return scopedPage(
      tx,
      source,
      [],
      q,
      core + ",x.rowCount,x.mappedCount,x.extraRows",
    );
  });
  send(res, data);
});

canonicalDataImports.get("/sources", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const q = listQuery.strict().parse(req.query);
  allowed(q, ["LOCAL_FICTIONAL_GENERATOR"]);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    return scopedPage(
      tx,
      "SELECT s.source_id AS id,s.source_id AS title,s.source_kind AS status,s.registered_at AS observedAt,s.permission_scope AS permissionScope,(SELECT COUNT(*) FROM demo_expanded_dataset_runs r WHERE r.source_id=s.source_id) AS importCount FROM demo_local_dataset_sources s",
      [],
      q,
      core + ",x.permissionScope,x.importCount",
    );
  });
  send(res, data);
});

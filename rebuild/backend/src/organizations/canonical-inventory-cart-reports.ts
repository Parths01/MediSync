// Canonical read-only metadata for existing local synthetic workflows.
import { Router } from "express";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { rows, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
import {
  listQuery,
  scopedPage,
  type ListQuery,
} from "../http/scoped-pagination.js";
import { todayIST } from "../patients/patient-extended.js";

export const canonicalInventory = Router(),
  canonicalCart = Router(),
  canonicalLabReports = Router();
for (const router of [canonicalInventory, canonicalCart, canonicalLabReports])
  router.use(requireAuth);
function allowed(q: ListQuery, statuses: readonly string[]) {
  if (q.status && q.status !== "all" && !statuses.includes(q.status))
    fail(400, "Unsupported list status");
}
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
async function scope(
  tx: Sql,
  u: User,
  org: number,
  type: "pharmacy" | "laboratory",
) {
  if (
    !(
      await rows(
        tx,
        "SELECT o.id FROM organizations o JOIN organization_members m ON m.organization_id=o.id WHERE o.id=? AND m.user_id=? AND o.type=? AND o.is_demo=TRUE FOR SHARE",
        [org, u.id, type],
      )
    ).length
  )
    fail(404, "Scoped synthetic organization unavailable");
}
const core =
  "x.id,x.title,x.status,CONCAT(DATE_FORMAT(x.observedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS observedAt";
canonicalInventory.get("/", async (req, res) => {
  const u = current(req, "pharmacist");
  demo(u);
  const q = listQuery.extend({ organizationId: id }).strict().parse(req.query);
  allowed(q, ["UNKNOWN_EXPIRY", "EXPIRED", "IN_STOCK", "OUT_OF_STOCK"]);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    await scope(tx, u, q.organizationId, "pharmacy");
    return scopedPage(
      tx,
      "SELECT b.id,CONCAT(d.name,' / ',b.batch_label) AS title,CASE WHEN b.expiry_date IS NULL THEN 'UNKNOWN_EXPIRY' WHEN b.expiry_date<? THEN 'EXPIRED' WHEN b.quantity=0 THEN 'OUT_OF_STOCK' ELSE 'IN_STOCK' END AS status,b.updated_at AS observedAt,b.pharmacy_id AS organizationId,b.medicine_id AS medicineId,d.name AS medicineName,b.batch_label AS batchLabel,b.quantity,DATE_FORMAT(b.expiry_date,'%Y-%m-%d') AS expiryDate FROM demo_pharmacy_batches b JOIN pharmacy_catalog c ON c.pharmacy_id=b.pharmacy_id AND c.medicine_id=b.medicine_id JOIN medicines d ON d.id=b.medicine_id AND d.is_demo=TRUE AND d.prescription_required=FALSE WHERE b.pharmacy_id=?",
      [todayIST(), q.organizationId],
      q,
      core +
        ",x.organizationId,x.medicineId,x.medicineName,x.batchLabel,x.quantity,x.expiryDate",
    );
  });
  send(res, data);
});
canonicalCart.get("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const q = listQuery.strict().parse(req.query);
  allowed(q, ["IN_CART"]);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    return scopedPage(
      tx,
      "SELECT CONCAT(c.pharmacy_id,':',c.medicine_id) AS id,CONCAT(m.name,' / ',o.name) AS title,'IN_CART' AS status,c.updated_at AS observedAt,c.pharmacy_id AS pharmacyId,c.medicine_id AS medicineId,o.name AS pharmacyName,m.name AS medicineName,c.quantity FROM demo_pharmacy_cart c JOIN pharmacy_catalog cat ON cat.pharmacy_id=c.pharmacy_id AND cat.medicine_id=c.medicine_id JOIN organizations o ON o.id=c.pharmacy_id AND o.type='pharmacy' AND o.is_demo=TRUE JOIN medicines m ON m.id=c.medicine_id AND m.is_demo=TRUE AND m.prescription_required=FALSE WHERE c.patient_id=?",
      [u.id],
      q,
      core +
        ",x.pharmacyId,x.medicineId,x.pharmacyName,x.medicineName,x.quantity",
    );
  });
  send(res, data);
});
canonicalLabReports.get("/", async (req, res) => {
  const u = current(req, "patient", "lab_technician");
  demo(u);
  const q = listQuery
    .extend({ organizationId: id.optional() })
    .strict()
    .parse(req.query);
  allowed(q, ["DRAFT", "SHARED"]);
  if (u.role === "lab_technician" && q.organizationId === undefined)
    fail(400, "Synthetic laboratory organizationId required");
  const data = await transaction(async (tx) => {
    await active(tx, u);
    let source =
      "SELECT d.id,t.name AS title,d.status,d.created_at AS observedAt,r.id AS requestId,r.lab_id AS organizationId,DATE_FORMAT(r.requested_date,'%Y-%m-%d') AS requestedDate,d.shared_at AS sharedAt FROM lab_demo_reports d JOIN lab_requests r ON r.id=d.request_id AND r.is_demo=TRUE JOIN users p ON p.id=r.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE AND p.role='patient' JOIN organizations o ON o.id=r.lab_id AND o.type='laboratory' AND o.is_demo=TRUE JOIN lab_tests t ON t.id=r.test_id AND t.is_demo=TRUE WHERE d.is_demo=TRUE";
    const args: unknown[] = [];
    if (u.role === "patient") {
      source += " AND r.patient_id=? AND d.status='SHARED'";
      args.push(u.id);
      if (q.organizationId !== undefined) {
        source += " AND r.lab_id=?";
        args.push(q.organizationId);
      }
    } else {
      await scope(tx, u, q.organizationId!, "laboratory");
      source += " AND r.lab_id=? AND (d.status='SHARED' OR d.author_id=?)";
      args.push(q.organizationId!, u.id);
    }
    return scopedPage(
      tx,
      source,
      args,
      q,
      core +
        ",x.requestId,x.organizationId,x.requestedDate,CONCAT(DATE_FORMAT(x.sharedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS sharedAt",
    );
  });
  send(res, data);
});

import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { execute, rows, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
import {
  literalContains,
  organizationPage,
} from "./organization-pagination.js";
import { todayIST } from "../patients/patient-extended.js";

export const demoPharmacySupply = Router();
demoPharmacySupply.use(requireAuth);
const supplierLabel = z.enum([
  "DEMO-SUPPLIER-A",
  "DEMO-SUPPLIER-B",
  "DEMO-SUPPLIER-C",
]);
const numericId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const orgQuery = z.object({ organizationId: id }).strict();
const supplierInput = z
  .object({ organizationId: numericId, label: supplierLabel })
  .strict();
const purchaseInput = z
  .object({
    organizationId: numericId,
    supplierId: numericId,
    batchId: numericId,
    quantity: z.number().int().min(1).max(10000),
  })
  .strict();
const change = z.object({ action: z.enum(["receive", "cancel"]) }).strict();
type Supplier = {
  id: number;
  label: z.infer<typeof supplierLabel>;
  createdAt: string;
};
type Purchase = {
  id: number;
  organizationId: number;
  supplierId: number;
  batchId: number;
  quantity: number;
  status: "REQUESTED" | "RECEIVED" | "CANCELLED";
  receivedMovementId: number | null;
  createdAt: string;
  updatedAt: string;
};
const time = (c: string) => `CONCAT(DATE_FORMAT(${c},'%Y-%m-%dT%H:%i:%s'),'Z')`;
const supplierSelect = `SELECT id,label,${time("created_at")} AS createdAt FROM demo_pharmacy_suppliers`;
const purchaseSelect = `SELECT p.id,p.organization_id AS organizationId,p.supplier_id AS supplierId,p.batch_id AS batchId,p.quantity,p.status,p.received_movement_id AS receivedMovementId,${time("p.created_at")} AS createdAt,${time("p.updated_at")} AS updatedAt FROM demo_pharmacy_purchases p JOIN demo_pharmacy_suppliers s ON s.id=p.supplier_id AND s.organization_id=p.organization_id JOIN demo_pharmacy_batches b ON b.id=p.batch_id AND b.pharmacy_id=p.organization_id JOIN medicines d ON d.id=b.medicine_id AND d.is_demo=TRUE`;
const view = (p: Purchase) => ({
  id: Number(p.id),
  supplierId: Number(p.supplierId),
  batchId: Number(p.batchId),
  quantity: Number(p.quantity),
  status: p.status,
  receivedMovementId:
    p.receivedMovementId === null ? null : Number(p.receivedMovementId),
  createdAt: p.createdAt,
  updatedAt: p.updatedAt,
});
function demo(u: User) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic pharmacy supply exercise only");
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='pharmacist' AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
        [u.id],
      )
    ).length
  )
    fail(403, "Demo pharmacist unavailable");
}
async function scope(tx: Sql, u: User, org: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT m.organization_id FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.type='pharmacy' AND o.is_demo=TRUE WHERE m.user_id=? AND m.organization_id=? FOR SHARE",
        [u.id, org],
      )
    ).length
  )
    fail(404, "Synthetic pharmacy membership unavailable");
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
async function purchase(tx: Sql, u: User, rid: number) {
  const [p] = await rows<Purchase>(
    tx,
    purchaseSelect + " WHERE p.id=? FOR UPDATE",
    [rid],
  );
  if (!p) fail(404, "Synthetic purchase unavailable");
  await scope(tx, u, Number(p.organizationId));
  return p;
}
const stockSource =
  "demo_pharmacy_batches b JOIN pharmacy_catalog c ON c.pharmacy_id=b.pharmacy_id AND c.medicine_id=b.medicine_id JOIN medicines d ON d.id=b.medicine_id AND d.is_demo=TRUE AND d.prescription_required=FALSE";
async function batch(tx: Sql, org: number, bid: number, quantity: number) {
  const [b] = await rows<{ quantity: number; expiryDate: string | null }>(
    tx,
    "SELECT b.quantity,DATE_FORMAT(b.expiry_date,'%Y-%m-%d') AS expiryDate FROM " +
      stockSource +
      " WHERE b.id=? AND b.pharmacy_id=? FOR UPDATE",
    [bid, org],
  );
  if (!b) fail(404, "Synthetic nonprescription catalog batch unavailable");
  const today = todayIST(),
    latest = todayIST(Date.now() + 730 * 86400000);
  if (b.expiryDate === null || b.expiryDate < today || b.expiryDate > latest)
    fail(
      409,
      "Supply exercise requires current explicit unexpired batch expiry",
    );
  if (Number(b.quantity) + quantity > 10000)
    fail(409, "Synthetic stock balance outside allowed bounds");
  return b;
}
demoPharmacySupply.get("/", async (req, res) => {
  const u = current(req, "pharmacist");
  demo(u);
  const { organizationId: org } = orgQuery.parse(req.query);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    await scope(tx, u, org);
    const suppliers = await rows<Supplier>(
      tx,
      supplierSelect + " WHERE organization_id=? ORDER BY id LIMIT 100",
      [org],
    );
    const purchases = await rows<Purchase>(
      tx,
      purchaseSelect +
        " WHERE p.organization_id=? ORDER BY p.id DESC LIMIT 100",
      [org],
    );
    return {
      organizationId: org,
      suppliers: suppliers.map((s) => ({ ...s, id: Number(s.id) })),
      purchases: purchases.map(view),
    };
  });
  send(res, data);
});
demoPharmacySupply.get("/purchases", async (req, res) => {
  const u = current(req, "pharmacist");
  demo(u);
  const q = organizationPage
    .extend({
      status: z.enum(["REQUESTED", "RECEIVED", "CANCELLED"]).optional(),
    })
    .strict()
    .parse(req.query);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    await scope(tx, u, q.organizationId);
    let filter = " WHERE p.organization_id=?";
    const values: (string | number)[] = [q.organizationId];
    if (q.status) {
      filter += " AND p.status=?";
      values.push(q.status);
    }
    if (q.search) {
      filter +=
        " AND (s.label LIKE ? ESCAPE '!' OR b.batch_label LIKE ? ESCAPE '!' OR d.name LIKE ? ESCAPE '!')";
      const term = literalContains(q.search);
      values.push(term, term, term);
    }
    const [count] = await rows<{ total: number }>(
      tx,
      "SELECT COUNT(*) AS total" +
        purchaseSelect.slice(purchaseSelect.indexOf(" FROM ")) +
        filter,
      values,
    );
    const purchases = await rows<Purchase>(
      tx,
      purchaseSelect +
        filter +
        (q.sort === "oldest" ? " ORDER BY p.id ASC" : " ORDER BY p.id DESC") +
        " LIMIT ? OFFSET ?",
      [...values, q.pageSize, (q.page - 1) * q.pageSize],
    );
    return {
      organizationId: q.organizationId,
      page: q.page,
      pageSize: q.pageSize,
      total: Number(count?.total ?? 0),
      purchases: purchases.map(view),
    };
  });
  send(res, data);
});
demoPharmacySupply.post("/suppliers", async (req, res) => {
  const u = current(req, "pharmacist");
  demo(u);
  const b = supplierInput.parse(req.body);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    await scope(tx, u, b.organizationId);
    const r = await execute(
      tx,
      "INSERT INTO demo_pharmacy_suppliers(organization_id,label) VALUES(?,?)",
      [b.organizationId, b.label],
    );
    const [s] = await rows<Supplier>(tx, supplierSelect + " WHERE id=?", [
      r.insertId,
    ]);
    if (!s) fail(503, "Synthetic supplier unavailable");
    await audit(tx, u, "create", "demo_pharmacy_supplier", r.insertId);
    return { ...s, id: Number(s.id) };
  });
  send(res, data, "Fictional supplier label created; no external contact", 201);
});
demoPharmacySupply.post("/purchases", async (req, res) => {
  const u = current(req, "pharmacist");
  demo(u);
  const b = purchaseInput.parse(req.body);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    await scope(tx, u, b.organizationId);
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM demo_pharmacy_suppliers WHERE id=? AND organization_id=? FOR SHARE",
          [b.supplierId, b.organizationId],
        )
      ).length
    )
      fail(404, "Scoped fictional supplier unavailable");
    await batch(tx, b.organizationId, b.batchId, b.quantity);
    if (
      (
        await rows(
          tx,
          "SELECT id FROM demo_pharmacy_purchases WHERE active_batch=? FOR UPDATE",
          [b.batchId],
        )
      ).length
    )
      fail(409, "Batch already has an active synthetic purchase request");
    const r = await execute(
      tx,
      "INSERT INTO demo_pharmacy_purchases(organization_id,supplier_id,batch_id,quantity) VALUES(?,?,?,?)",
      [b.organizationId, b.supplierId, b.batchId, b.quantity],
    );
    await audit(tx, u, "request", "demo_pharmacy_purchase", r.insertId);
    return view(await purchase(tx, u, r.insertId));
  });
  send(
    res,
    data,
    "Synthetic purchase request created; no actual procurement",
    201,
  );
});
demoPharmacySupply.patch("/purchases/:id", async (req, res) => {
  const u = current(req, "pharmacist");
  demo(u);
  const rid = id.parse(req.params.id),
    b = change.parse(req.body);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const p = await purchase(tx, u, rid);
    if (p.status !== "REQUESTED" || p.receivedMovementId !== null)
      fail(409, "Synthetic purchase already finalized");
    if (b.action === "receive") {
      const item = await batch(
        tx,
        Number(p.organizationId),
        Number(p.batchId),
        Number(p.quantity),
      );
      const balance = Number(item.quantity) + Number(p.quantity);
      await execute(
        tx,
        "UPDATE demo_pharmacy_batches SET quantity=? WHERE id=?",
        [balance, p.batchId],
      );
      const movement = await execute(
        tx,
        "INSERT INTO demo_pharmacy_stock_movements(batch_id,actor_id,action,quantity,balance_after,reason) VALUES(?,?,'ADD',?,?,'training_count')",
        [p.batchId, u.id, p.quantity, balance],
      );
      const changed = await execute(
        tx,
        "UPDATE demo_pharmacy_purchases SET status='RECEIVED',received_movement_id=? WHERE id=? AND status='REQUESTED' AND received_movement_id IS NULL",
        [movement.insertId, rid],
      );
      if (changed.affectedRows !== 1)
        fail(409, "Synthetic purchase changed; stock unchanged");
    } else
      await execute(
        tx,
        "UPDATE demo_pharmacy_purchases SET status='CANCELLED' WHERE id=? AND status='REQUESTED'",
        [rid],
      );
    await audit(tx, u, b.action, "demo_pharmacy_purchase", rid);
    return view(await purchase(tx, u, rid));
  });
  send(
    res,
    data,
    "Synthetic purchase updated; no real money, dispensing or fulfillment",
  );
});
const n = (v: unknown) => {
  const value = Number(v);
  if (!Number.isSafeInteger(value) || value < 0)
    fail(503, "Synthetic aggregate unavailable");
  return value;
};
demoPharmacySupply.get("/analytics", async (req, res) => {
  const u = current(req, "pharmacist");
  demo(u);
  const { organizationId: org } = orgQuery.parse(req.query);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    await scope(tx, u, org);
    const today = todayIST(),
      soon = todayIST(Date.now() + 30 * 86400000);
    const [b] = await rows<Record<string, number>>(
      tx,
      `SELECT COUNT(*) AS batchCount,COALESCE(SUM(b.quantity),0) AS unitCount,COALESCE(SUM(b.expiry_date<?),0) AS expiredBatchCount,COALESCE(SUM(IF(b.expiry_date<?,b.quantity,0)),0) AS expiredUnits,COALESCE(SUM(b.expiry_date BETWEEN ? AND ?),0) AS expiringSoonBatchCount,COALESCE(SUM(IF(b.expiry_date BETWEEN ? AND ?,b.quantity,0)),0) AS expiringSoonUnits,COALESCE(SUM(b.expiry_date IS NULL),0) AS unknownExpiryBatchCount,COALESCE(SUM(IF(b.expiry_date IS NULL,b.quantity,0)),0) AS unknownExpiryUnits FROM ${stockSource} WHERE b.pharmacy_id=?`,
      [today, today, today, soon, today, soon, org],
    );
    const [s] = await rows<{ count: number }>(
      tx,
      "SELECT COUNT(*) AS count FROM demo_pharmacy_suppliers WHERE organization_id=?",
      [org],
    );
    const [p] = await rows<Record<string, number>>(
      tx,
      "SELECT COALESCE(SUM(p.status='REQUESTED'),0) AS requested,COALESCE(SUM(p.status='RECEIVED'),0) AS received,COALESCE(SUM(p.status='CANCELLED'),0) AS cancelled,COALESCE(SUM(IF(p.status='RECEIVED',p.quantity,0)),0) AS receivedUnits FROM demo_pharmacy_purchases p JOIN demo_pharmacy_suppliers s ON s.id=p.supplier_id AND s.organization_id=p.organization_id JOIN demo_pharmacy_batches b ON b.id=p.batch_id AND b.pharmacy_id=p.organization_id JOIN medicines d ON d.id=b.medicine_id AND d.is_demo=TRUE WHERE p.organization_id=?",
      [org],
    );
    const [m] = await rows<Record<string, number>>(
      tx,
      `SELECT COALESCE(SUM(IF(mv.action='ADD',mv.quantity,0)),0) AS addedUnits,COALESCE(SUM(IF(mv.action='REMOVE',mv.quantity,0)),0) AS removedUnits FROM ${stockSource} JOIN demo_pharmacy_stock_movements mv ON b.id=mv.batch_id WHERE b.pharmacy_id=?`,
      [org],
    );
    if (!b || !s || !p || !m) fail(503, "Synthetic aggregate unavailable");
    return {
      organizationId: org,
      batchCount: n(b.batchCount),
      unitCount: n(b.unitCount),
      expiredBatchCount: n(b.expiredBatchCount),
      expiredUnits: n(b.expiredUnits),
      expiringSoonBatchCount: n(b.expiringSoonBatchCount),
      expiringSoonUnits: n(b.expiringSoonUnits),
      unknownExpiryBatchCount: n(b.unknownExpiryBatchCount),
      unknownExpiryUnits: n(b.unknownExpiryUnits),
      supplierCount: n(s.count),
      purchases: {
        requested: n(p.requested),
        received: n(p.received),
        cancelled: n(p.cancelled),
        receivedUnits: n(p.receivedUnits),
      },
      movements: {
        addedUnits: n(m.addedUnits),
        removedUnits: n(m.removedUnits),
      },
    };
  });
  send(res, data);
});

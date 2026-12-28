import { Router } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { execute, rows, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";

export const demoCouponExercises = Router();
demoCouponExercises.use(requireAuth);
const code = z.enum(["DEMO-LEARN10", "DEMO-LEARN20", "DEMO-LEARN25"]);
const claimInput = z
  .object({ code, confirmedTraining: z.literal(true) })
  .strict();
const redeemInput = z
  .object({ invoiceId: id, confirmedTraining: z.literal(true) })
  .strict();
const pageNumber = (min: number, max: number, fallback: number) =>
  z
    .string()
    .regex(/^\d{1,5}$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max))
    .optional()
    .transform((v) => v ?? fallback);
const paging = {
  page: pageNumber(1, 1000, 1),
  limit: pageNumber(1, 50, 20),
  sort: z.enum(["newest", "oldest"]).default("newest"),
};
const listQuery = z
  .object({
    ...paging,
    status: z.enum(["CLAIMED", "REDEEMED"]).optional(),
    code: code.optional(),
  })
  .strict();
const flags = {
  simulationOnly: true,
  arithmeticOnly: true,
  currency: "INR",
  changesInvoice: false,
};
type Coupon = { id: number; code: string; label: string; percentOff: number };
type Receipt = {
  id: number;
  reference: string;
  code: string;
  status: "CLAIMED" | "REDEEMED";
  percentOff: number;
  basePaise: number | null;
  discountPaise: number | null;
  remainingPaise: number | null;
  claimedAt: string;
  redeemedAt: string | null;
};
const stamp = (column: string) =>
  `CONCAT(DATE_FORMAT(${column},'%Y-%m-%dT%H:%i:%s'),'Z')`;
const select = `SELECT r.id,r.reference,c.code,r.status,r.percent_off AS percentOff,r.illustrated_base_paise AS basePaise,r.illustrated_discount_paise AS discountPaise,r.illustrated_remaining_paise AS remainingPaise,${stamp("r.claimed_at")} AS claimedAt,${stamp("r.redeemed_at")} AS redeemedAt FROM demo_coupon_redemptions r JOIN demo_coupons c ON c.id=r.coupon_id`;
function demo(u: User) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Fictional coupon arithmetic exercise only");
}
async function active(tx: Sql, u: User, write = false) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE" +
          (write ? " FOR UPDATE" : " FOR SHARE"),
        [u.id],
      )
    ).length
  )
    fail(403, "Demo patient unavailable");
}
async function receipt(tx: Sql, u: User, rid: number) {
  const [r] = await rows<Receipt>(
    tx,
    select + " WHERE r.id=? AND r.patient_id=?",
    [rid, u.id],
  );
  if (!r) fail(404, "Own fictional coupon exercise unavailable");
  return { ...flags, ...r };
}
async function audit(tx: Sql, u: User, action: string, rid: number) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,'demo_coupon_exercise',?)",
    [u.id, action, String(rid)],
  );
}

demoCouponExercises.get("/catalog", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  z.object({}).strict().parse(req.query);
  send(
    res,
    await transaction(async (tx) => {
      await active(tx, u);
      const items = await rows<{
        code: string;
        label: string;
        percentOff: number;
        status: "CLAIMED" | "REDEEMED" | null;
      }>(
        tx,
        "SELECT c.code,c.label,c.percent_off AS percentOff,r.status FROM demo_coupons c LEFT JOIN demo_coupon_redemptions r ON r.coupon_id=c.id AND r.patient_id=? WHERE c.is_active=TRUE ORDER BY c.id LIMIT 3",
        [u.id],
      );
      return { ...flags, items };
    }),
  );
});
demoCouponExercises.get("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const q = listQuery.parse(req.query);
  send(
    res,
    await transaction(async (tx) => {
      await active(tx, u);
      const clauses = ["r.patient_id=?"],
        args: unknown[] = [u.id];
      if (q.status) {
        clauses.push("r.status=?");
        args.push(q.status);
      }
      if (q.code) {
        clauses.push("c.code=?");
        args.push(q.code);
      }
      const where = " WHERE " + clauses.join(" AND ");
      const [count] = await rows<{ n: number }>(
        tx,
        "SELECT COUNT(*) AS n FROM demo_coupon_redemptions r JOIN demo_coupons c ON c.id=r.coupon_id" +
          where,
        args,
      );
      const items = await rows<Receipt>(
        tx,
        select +
          where +
          " ORDER BY r.id " +
          (q.sort === "newest" ? "DESC" : "ASC") +
          " LIMIT ? OFFSET ?",
        [...args, q.limit, (q.page - 1) * q.limit],
      );
      return {
        ...flags,
        items,
        page: q.page,
        limit: q.limit,
        total: Number(count?.n ?? 0),
      };
    }),
  );
});
demoCouponExercises.get("/:id", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const rid = id.parse(req.params.id);
  z.object({}).strict().parse(req.query);
  send(
    res,
    await transaction(async (tx) => {
      await active(tx, u);
      return receipt(tx, u, rid);
    }),
  );
});
demoCouponExercises.post("/claim", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const input = claimInput.parse(req.body);
  const item = await transaction(async (tx) => {
    await active(tx, u, true);
    const [c] = await rows<Coupon>(
      tx,
      "SELECT id,code,label,percent_off AS percentOff FROM demo_coupons WHERE code=? AND is_active=TRUE FOR SHARE",
      [input.code],
    );
    if (!c) fail(409, "Fictional exercise unavailable");
    const [existing] = await rows(
      tx,
      "SELECT id FROM demo_coupon_redemptions WHERE patient_id=? AND coupon_id=? FOR UPDATE",
      [u.id, c.id],
    );
    if (existing) fail(409, "Fictional coupon already claimed");
    const reference =
      "DEMO-COUPON-" + randomBytes(12).toString("hex").toUpperCase();
    const created = await execute(
      tx,
      "INSERT INTO demo_coupon_redemptions(coupon_id,patient_id,reference,percent_off) VALUES(?,?,?,?)",
      [c.id, u.id, reference, c.percentOff],
    );
    await audit(tx, u, "claim", created.insertId);
    return receipt(tx, u, created.insertId);
  });
  send(
    res,
    item,
    "Fictional arithmetic exercise claimed; no commercial discount",
    201,
  );
});
demoCouponExercises.post("/:id/redeem", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const rid = id.parse(req.params.id),
    input = redeemInput.parse(req.body);
  const item = await transaction(async (tx) => {
    await active(tx, u, true);
    const [r] = await rows<{ status: string; percentOff: number }>(
      tx,
      "SELECT status,percent_off AS percentOff FROM demo_coupon_redemptions WHERE id=? AND patient_id=? FOR UPDATE",
      [rid, u.id],
    );
    if (!r) fail(404, "Own fictional coupon exercise unavailable");
    if (r.status !== "CLAIMED") fail(409, "Fictional coupon already redeemed");
    const [invoice] = await rows(
      tx,
      "SELECT id FROM demo_training_invoices WHERE id=? AND patient_id=? AND status='PENDING' AND payment_simulation_id IS NULL AND line_label='DEMO_TRAINING_LINE' AND quantity=1 AND unit_paise=10000 AND total_paise=10000 AND currency='INR' FOR UPDATE",
      [input.invoiceId, u.id],
    );
    if (!invoice)
      fail(404, "Own eligible pending fictional invoice unavailable");
    const [used] = await rows(
      tx,
      "SELECT id FROM demo_coupon_redemptions WHERE invoice_id=? FOR UPDATE",
      [input.invoiceId],
    );
    if (used) fail(409, "Fictional invoice already used for an illustration");
    const discount = Number(r.percentOff) * 100;
    const changed = await execute(
      tx,
      "UPDATE demo_coupon_redemptions SET status='REDEEMED',invoice_id=?,illustrated_base_paise=10000,illustrated_discount_paise=?,illustrated_remaining_paise=?,redeemed_at=UTC_TIMESTAMP() WHERE id=? AND patient_id=? AND status='CLAIMED'",
      [input.invoiceId, discount, 10000 - discount, rid, u.id],
    );
    if (changed.affectedRows !== 1)
      fail(409, "Fictional coupon exercise changed");
    await audit(tx, u, "redeem", rid);
    return receipt(tx, u, rid);
  });
  send(
    res,
    item,
    "Arithmetic illustration recorded; invoice and payments unchanged",
  );
});

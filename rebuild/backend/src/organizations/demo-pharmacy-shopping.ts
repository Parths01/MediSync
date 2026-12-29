import { notifyDemoEventOrLegacy } from "../messaging/demo-event-delivery.js";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { transaction, rows, execute, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
import { todayIST } from "../patients/patient-extended.js";
export const demoPharmacyShopping = Router();
demoPharmacyShopping.use(requireAuth);
const UNIT = 2500,
  CART_LIMIT = 20,
  WISH_LIMIT = 50;
const numericId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const pair = z
  .object({ pharmacyId: numericId, medicineId: numericId })
  .strict();
const cartInput = pair
  .extend({ quantity: z.number().int().min(1).max(10) })
  .strict();
const checkoutInput = z
  .object({ checkoutKey: z.uuid(), confirmedTraining: z.literal(true) })
  .strict();
const stamp = (c: string) =>
  `CONCAT(DATE_FORMAT(${c},'%Y-%m-%dT%H:%i:%s'),'Z')`;
function demo(u: User) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic pharmacy request exercise only");
}
async function active(tx: Sql, u: User, write = false) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_active=TRUE AND is_demo=TRUE" +
          (write ? " FOR UPDATE" : " FOR SHARE"),
        [u.id],
      )
    ).length
  )
    fail(403, "Demo patient unavailable");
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
type ItemRef = z.infer<typeof pair>;
type CatalogRow = ItemRef & {
  pharmacyName: string | null;
  medicineName: string | null;
  batchCount: number;
  knownUnits: number;
  unknownUnits: number;
  quantity?: number;
};
// Stock sums are only locally recorded fictional batches with explicit expiry
// not earlier than today (IST). No stock reservation or real availability.
const stock = ` LEFT JOIN (SELECT pharmacy_id,medicine_id,COUNT(*) AS batchCount,COALESCE(SUM(CASE WHEN expiry_date>=? THEN quantity ELSE 0 END),0) AS knownUnits,COALESCE(SUM(CASE WHEN expiry_date IS NULL THEN quantity ELSE 0 END),0) AS unknownUnits FROM demo_pharmacy_batches GROUP BY pharmacy_id,medicine_id) b ON b.pharmacy_id=c.pharmacy_id AND b.medicine_id=c.medicine_id`;
const catalogJoins =
  " LEFT JOIN organizations o ON o.id=c.pharmacy_id AND o.type='pharmacy' AND o.is_demo=TRUE LEFT JOIN medicines m ON m.id=c.medicine_id AND m.is_demo=TRUE AND m.prescription_required=FALSE";
const cols =
  "c.pharmacy_id AS pharmacyId,c.medicine_id AS medicineId,o.name AS pharmacyName,m.name AS medicineName,COALESCE(b.batchCount,0) AS batchCount,COALESCE(b.knownUnits,0) AS knownUnits,COALESCE(b.unknownUnits,0) AS unknownUnits";
function view(r: CatalogRow) {
  const eligible = r.pharmacyName !== null && r.medicineName !== null,
    known = Number(r.knownUnits),
    unknown = Number(r.unknownUnits),
    count = Number(r.batchCount);
  const availability = !eligible
    ? "UNKNOWN"
    : known > 0
      ? "AVAILABLE"
      : count === 0 || unknown > 0
        ? "UNKNOWN"
        : "NONE";
  return {
    pharmacyId: Number(r.pharmacyId),
    medicineId: Number(r.medicineId),
    pharmacyName: eligible ? r.pharmacyName! : "Unavailable demo pharmacy",
    medicineName: eligible ? r.medicineName! : "Unavailable demo item",
    illustrativeUnitPaise: UNIT,
    availability,
    trainingAvailableUnits: availability === "UNKNOWN" ? null : known,
    eligible,
  };
}
function cartView(r: CatalogRow) {
  const q = Number(r.quantity);
  return { ...view(r), quantity: q, illustrativeLinePaise: q * UNIT };
}
async function catalogItem(tx: Sql, b: ItemRef): Promise<CatalogRow> {
  // Lock eligibility and the bounded local stock rows for a current read.
  const [item] = await rows<{ pharmacyName: string; medicineName: string }>(
    tx,
    "SELECT o.name AS pharmacyName,m.name AS medicineName FROM pharmacy_catalog c JOIN organizations o ON o.id=c.pharmacy_id AND o.type='pharmacy' AND o.is_demo=TRUE JOIN medicines m ON m.id=c.medicine_id AND m.is_demo=TRUE AND m.prescription_required=FALSE WHERE c.pharmacy_id=? AND c.medicine_id=? FOR SHARE",
    [b.pharmacyId, b.medicineId],
  );
  if (!item) fail(404, "Synthetic nonprescription catalog item unavailable");
  const batches = await rows<{ quantity: number; expiryDate: string | null }>(
    tx,
    "SELECT quantity,DATE_FORMAT(expiry_date,'%Y-%m-%d') AS expiryDate FROM demo_pharmacy_batches WHERE pharmacy_id=? AND medicine_id=? ORDER BY id LIMIT 10001 FOR SHARE",
    [b.pharmacyId, b.medicineId],
  );
  if (batches.length > 10000)
    fail(409, "Synthetic batch list beyond checkout bounds");
  const today = todayIST();
  return {
    ...b,
    ...item,
    batchCount: batches.length,
    knownUnits: batches
      .filter((x) => x.expiryDate !== null && x.expiryDate >= today)
      .reduce((n, x) => n + Number(x.quantity), 0),
    unknownUnits: batches
      .filter((x) => x.expiryDate === null)
      .reduce((n, x) => n + Number(x.quantity), 0),
  };
}
async function saved(
  tx: Sql,
  u: User,
  table: "demo_pharmacy_cart" | "demo_pharmacy_wishlist",
) {
  const found = await rows<CatalogRow>(
    tx,
    "SELECT " +
      cols +
      (table === "demo_pharmacy_cart" ? ",s.quantity" : "") +
      " FROM " +
      table +
      " s JOIN pharmacy_catalog c ON c.pharmacy_id=s.pharmacy_id AND c.medicine_id=s.medicine_id" +
      catalogJoins +
      stock +
      " WHERE s.patient_id=? ORDER BY c.pharmacy_id,c.medicine_id LIMIT " +
      (table === "demo_pharmacy_cart" ? CART_LIMIT : WISH_LIMIT),
    [todayIST(), u.id],
  );
  return found;
}
type Receipt = {
  id: number;
  checkoutKey: string;
  createdAt: string;
  illustrativeTotalPaise: number;
};
type Line = {
  requestId: number;
  pharmacyId: number;
  medicineId: number;
  quantity: number;
  illustrativeUnitPaise: number;
  status: string;
};
const receipts = `SELECT id,checkout_key AS checkoutKey,${stamp("created_at")} AS createdAt,illustrative_total_paise AS illustrativeTotalPaise FROM demo_pharmacy_checkouts`;
async function receipt(tx: Sql, u: User, r: Receipt) {
  const lines = await rows<Line>(
    tx,
    "SELECT p.id AS requestId,p.pharmacy_id AS pharmacyId,p.medicine_id AS medicineId,p.quantity,i.illustrative_unit_paise AS illustrativeUnitPaise,p.status FROM demo_pharmacy_checkout_items i JOIN pharmacy_requests p ON p.id=i.request_id AND p.patient_id=? AND p.is_demo=TRUE WHERE i.checkout_id=? ORDER BY p.id LIMIT 20",
    [u.id, r.id],
  );
  if (
    !lines.length ||
    lines.some((l) => Number(l.illustrativeUnitPaise) !== UNIT) ||
    lines.reduce(
      (n, l) => n + Number(l.quantity) * Number(l.illustrativeUnitPaise),
      0,
    ) !== Number(r.illustrativeTotalPaise)
  )
    fail(503, "Synthetic checkout receipt integrity unavailable");
  return {
    id: Number(r.id),
    checkoutKey: r.checkoutKey,
    createdAt: r.createdAt,
    illustrativeTotalPaise: Number(r.illustrativeTotalPaise),
    items: lines.map((l) => ({
      requestId: Number(l.requestId),
      pharmacyId: Number(l.pharmacyId),
      medicineId: Number(l.medicineId),
      quantity: Number(l.quantity),
      illustrativeUnitPaise: Number(l.illustrativeUnitPaise),
      status: l.status,
    })),
  };
}
demoPharmacyShopping.get("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  z.object({}).strict().parse(req.query);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const catalog = await rows<CatalogRow>(
      tx,
      "SELECT " +
        cols +
        " FROM pharmacy_catalog c" +
        catalogJoins +
        stock +
        " WHERE o.id IS NOT NULL AND m.id IS NOT NULL ORDER BY c.pharmacy_id,c.medicine_id LIMIT 200",
      [todayIST()],
    );
    const wishlist = (await saved(tx, u, "demo_pharmacy_wishlist")).map(view),
      cart = (await saved(tx, u, "demo_pharmacy_cart")).map(cartView);
    const found = await rows<Receipt>(
      tx,
      receipts + " WHERE patient_id=? ORDER BY id DESC LIMIT 30",
      [u.id],
    );
    const orders = [];
    for (const r of found) orders.push(await receipt(tx, u, r));
    return {
      currency: "INR",
      catalog: catalog.map(view),
      wishlist,
      cart,
      orders,
    };
  });
  send(res, data);
});
async function add(
  tx: Sql,
  u: User,
  b: ItemRef,
  table: "demo_pharmacy_cart" | "demo_pharmacy_wishlist",
  quantity?: number,
) {
  await active(tx, u, true);
  const item = await catalogItem(tx, b);
  const present =
    (
      await rows(
        tx,
        `SELECT patient_id FROM ${table} WHERE patient_id=? AND pharmacy_id=? AND medicine_id=? FOR UPDATE`,
        [u.id, b.pharmacyId, b.medicineId],
      )
    ).length > 0;
  if (!present) {
    const [n] = await rows<{ n: number }>(
      tx,
      `SELECT COUNT(*) AS n FROM ${table} WHERE patient_id=?`,
      [u.id],
    );
    if (
      Number(n?.n ?? 0) >=
      (table === "demo_pharmacy_cart" ? CART_LIMIT : WISH_LIMIT)
    )
      fail(409, "Synthetic item list limit reached");
  }
  if (table === "demo_pharmacy_cart") {
    await execute(
      tx,
      "INSERT INTO demo_pharmacy_cart(patient_id,pharmacy_id,medicine_id,quantity) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE quantity=VALUES(quantity)",
      [u.id, b.pharmacyId, b.medicineId, quantity],
    );
  } else if (!present)
    await execute(
      tx,
      "INSERT INTO demo_pharmacy_wishlist(patient_id,pharmacy_id,medicine_id) VALUES(?,?,?)",
      [u.id, b.pharmacyId, b.medicineId],
    );
  await audit(tx, u, "save", table, 0);
  return table === "demo_pharmacy_cart"
    ? cartView({ ...item, quantity })
    : view(item);
}
demoPharmacyShopping.put("/wishlist", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const b = pair.parse(req.body);
  send(res, await transaction((tx) => add(tx, u, b, "demo_pharmacy_wishlist")));
});
demoPharmacyShopping.put("/cart", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const b = cartInput.parse(req.body);
  send(
    res,
    await transaction((tx) => add(tx, u, b, "demo_pharmacy_cart", b.quantity)),
  );
});
for (const [path, table] of [
  ["wishlist", "demo_pharmacy_wishlist"],
  ["cart", "demo_pharmacy_cart"],
] as const) {
  demoPharmacyShopping.delete(
    "/" + path + "/:pharmacyId/:medicineId",
    async (req, res) => {
      const u = current(req, "patient");
      demo(u);
      const p = id.parse(req.params.pharmacyId),
        m = id.parse(req.params.medicineId);
      await transaction(async (tx) => {
        await active(tx, u, true);
        await execute(
          tx,
          `DELETE FROM ${table} WHERE patient_id=? AND pharmacy_id=? AND medicine_id=?`,
          [u.id, p, m],
        );
        await audit(tx, u, "remove", table, 0);
      });
      send(res, { removed: true });
    },
  );
}
demoPharmacyShopping.post("/checkout", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const b = checkoutInput.parse(req.body),
    key = b.checkoutKey.toLowerCase();
  const result = await transaction(async (tx) => {
    await active(tx, u, true);
    const [existing] = await rows<Receipt>(
      tx,
      receipts + " WHERE patient_id=? AND checkout_key=? FOR UPDATE",
      [u.id, key],
    );
    if (existing)
      return { existing: true, data: await receipt(tx, u, existing) };
    const items = await rows<ItemRef & { quantity: number }>(
      tx,
      "SELECT pharmacy_id AS pharmacyId,medicine_id AS medicineId,quantity FROM demo_pharmacy_cart WHERE patient_id=? ORDER BY pharmacy_id,medicine_id LIMIT 21 FOR UPDATE",
      [u.id],
    );
    if (!items.length || items.length > CART_LIMIT)
      fail(409, "Choose one to twenty synthetic cart items");
    let total = 0;
    for (const i of items) {
      const c = view(await catalogItem(tx, i)),
        q = Number(i.quantity);
      if (
        c.availability === "NONE" ||
        (c.availability === "AVAILABLE" && Number(c.trainingAvailableUnits) < q)
      )
        fail(
          409,
          "Cart contains an item without sufficient recorded fictional stock; no requests created",
        );
      total += q * UNIT;
    }
    const c = await execute(
      tx,
      "INSERT INTO demo_pharmacy_checkouts(patient_id,checkout_key,illustrative_total_paise) VALUES(?,?,?)",
      [u.id, key, total],
    );
    for (const i of items) {
      const r = await execute(
        tx,
        "INSERT INTO pharmacy_requests(patient_id,pharmacy_id,medicine_id,quantity) VALUES(?,?,?,?)",
        [u.id, i.pharmacyId, i.medicineId, i.quantity],
      );
      await execute(
        tx,
        "INSERT INTO demo_pharmacy_checkout_items(checkout_id,request_id,illustrative_unit_paise) VALUES(?,?,?)",
        [c.insertId, r.insertId, UNIT],
      );
      await execute(
        tx,
        "INSERT INTO demo_pharmacy_request_history(request_id,actor_id,status) VALUES(?,?,'REQUESTED')",
        [r.insertId, u.id],
      );
      await audit(tx, u, "create", "pharmacy_request", r.insertId);
    }
    await execute(tx, "DELETE FROM demo_pharmacy_cart WHERE patient_id=?", [
      u.id,
    ]);
    await audit(tx, u, "checkout", "demo_pharmacy_checkout", c.insertId);
    await notifyDemoEventOrLegacy(
      tx,
      u.id,
      "PHARMACY_REQUEST_UPDATED",
      "checkout:" + c.insertId,
      "Demo pharmacy requests created",
      "Fictional requests only; no purchase, stock reservation, dispensing or delivery.",
    );
    const [created] = await rows<Receipt>(
      tx,
      receipts + " WHERE id=? AND patient_id=?",
      [c.insertId, u.id],
    );
    if (!created) fail(503, "Synthetic checkout receipt unavailable");
    return { existing: false, data: await receipt(tx, u, created) };
  });
  send(
    res,
    result.data,
    "Synthetic local request checkout; no payment, stock reservation or fulfillment",
    result.existing ? 200 : 201,
  );
});

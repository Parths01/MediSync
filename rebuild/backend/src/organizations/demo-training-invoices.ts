import { enqueueDemoEvent } from "../messaging/demo-event-delivery.js";
import { Router } from "express";
import { randomBytes, randomInt } from "node:crypto";
import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { transaction, rows, execute, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
import { reportCsv, type ReportRows } from "../admin/report-exports.js";

export const demoTrainingInvoices = Router();
demoTrainingInvoices.use(requireAuth);
const yes = z.object({ confirmedTraining: z.literal(true) }).strict();
type Status = "PENDING" | "SUCCEEDED" | "DECLINED" | "REFUNDED";
type Invoice = {
  id: number;
  reference: string;
  status: Status;
  lineLabel: "DEMO_TRAINING_LINE";
  quantity: number;
  unitPaise: number;
  totalPaise: number;
  currency: string;
  paymentId: number | null;
  paymentReference: string | null;
  paymentStatus: "SIMULATED_SUCCESS" | "SIMULATED_DECLINED" | null;
  createdAt: string;
  updatedAt: string;
};
const stamp = (c: string) =>
  `CONCAT(DATE_FORMAT(${c},'%Y-%m-%dT%H:%i:%s'),'Z')`;
const select = `SELECT i.id,i.reference,i.status,i.line_label AS lineLabel,i.quantity,i.unit_paise AS unitPaise,i.total_paise AS totalPaise,i.currency,p.id AS paymentId,p.reference AS paymentReference,p.status AS paymentStatus,${stamp("i.created_at")} AS createdAt,${stamp("i.updated_at")} AS updatedAt FROM demo_training_invoices i LEFT JOIN demo_payment_simulations p ON p.id=i.payment_simulation_id AND p.patient_id=i.patient_id`;
function demo(u: User) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Fictional invoice exercise only");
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
async function audit(tx: Sql, u: User, action: string, rid: number) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,'demo_training_invoice',?)",
    [u.id, action, String(rid)],
  );
}
async function event(tx: Sql, rid: number, status: Status) {
  await execute(
    tx,
    "INSERT INTO demo_training_invoice_events(invoice_id,status) VALUES(?,?)",
    [rid, status],
  );
}
async function invoice(tx: Sql, u: User, rid: number, write = false) {
  const [r] = await rows<Invoice>(
    tx,
    select +
      " WHERE i.id=? AND i.patient_id=?" +
      (write ? " FOR UPDATE" : " FOR SHARE"),
    [rid, u.id],
  );
  if (!r) fail(404, "Own fictional invoice exercise unavailable");
  return r;
}
async function view(tx: Sql, r: Invoice) {
  const paid = r.status === "SUCCEEDED" || r.status === "REFUNDED";
  const hasPayment =
    r.paymentId !== null &&
    r.paymentReference !== null &&
    r.paymentStatus !== null;
  if (
    !/^DEMO-INVOICE-[A-F0-9]{24}$/.test(r.reference) ||
    r.lineLabel !== "DEMO_TRAINING_LINE" ||
    Number(r.quantity) !== 1 ||
    Number(r.unitPaise) !== 10000 ||
    Number(r.totalPaise) !== 10000 ||
    r.currency !== "INR" ||
    (r.status === "PENDING" ? hasPayment : !hasPayment) ||
    (paid && r.paymentStatus !== "SIMULATED_SUCCESS") ||
    (r.status === "DECLINED" && r.paymentStatus !== "SIMULATED_DECLINED") ||
    (hasPayment && !/^DEMO-[A-F0-9]{24}$/.test(r.paymentReference!))
  )
    fail(503, "Synthetic invoice integrity unavailable");
  const history = await rows<{ status: Status; createdAt: string }>(
    tx,
    `SELECT status,${stamp("created_at")} AS createdAt FROM demo_training_invoice_events WHERE invoice_id=? ORDER BY id LIMIT 4`,
    [r.id],
  );
  const expected =
    r.status === "PENDING"
      ? ["PENDING"]
      : r.status === "REFUNDED"
        ? ["PENDING", "SUCCEEDED", "REFUNDED"]
        : ["PENDING", r.status];
  if (JSON.stringify(history.map((x) => x.status)) !== JSON.stringify(expected))
    fail(503, "Synthetic invoice history unavailable");
  return {
    id: Number(r.id),
    reference: r.reference,
    status: r.status,
    line: {
      label: r.lineLabel,
      quantity: 1,
      unitPaise: 10000,
      totalPaise: 10000,
    },
    payment: hasPayment
      ? {
          id: Number(r.paymentId),
          reference: r.paymentReference!,
          status: r.paymentStatus!,
        }
      : null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    history,
  };
}
async function list(tx: Sql, u: User) {
  await active(tx, u);
  const all = await rows<Invoice>(
    tx,
    select + " WHERE i.patient_id=? ORDER BY i.id DESC LIMIT 100",
    [u.id],
  );
  const items: Awaited<ReturnType<typeof view>>[] = [];
  for (const r of all) items.push(await view(tx, r));
  const status = (s: Status) => items.filter((i) => i.status === s).length;
  const pendingCount = status("PENDING"),
    succeededCount = status("SUCCEEDED"),
    declinedCount = status("DECLINED"),
    refundedCount = status("REFUNDED");
  return {
    currency: "INR",
    simulationOnly: true,
    items,
    summary: {
      pendingCount,
      succeededCount,
      declinedCount,
      refundedCount,
      pendingPaise: pendingCount * 10000,
      succeededPaise: succeededCount * 10000,
      declinedPaise: declinedCount * 10000,
      refundedPaise: refundedCount * 10000,
    },
  };
}
demoTrainingInvoices.get("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  z.object({}).strict().parse(req.query);
  send(res, await transaction((tx) => list(tx, u)));
});
demoTrainingInvoices.post("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  yes.parse(req.body);
  const data = await transaction(async (tx) => {
    await active(tx, u, true);
    const [n] = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) AS n FROM demo_training_invoices WHERE patient_id=?",
      [u.id],
    );
    if (Number(n?.n ?? 0) >= 100)
      fail(409, "Fictional invoice history limit reached");
    const ref = "DEMO-INVOICE-" + randomBytes(12).toString("hex").toUpperCase();
    const r = await execute(
      tx,
      "INSERT INTO demo_training_invoices(patient_id,reference) VALUES(?,?)",
      [u.id, ref],
    );
    await event(tx, r.insertId, "PENDING");
    await enqueueDemoEvent(tx, u.id, "INVOICE_CREATED", String(r.insertId));
    await audit(tx, u, "create", r.insertId);
    return view(tx, await invoice(tx, u, r.insertId));
  });
  send(
    res,
    data,
    "Fictional invoice exercise created; no legal invoice or amount due",
    201,
  );
});
demoTrainingInvoices.post("/:id/attempt", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  yes.parse(req.body);
  const rid = id.parse(req.params.id);
  const data = await transaction(async (tx) => {
    await active(tx, u, true);
    const prior = await invoice(tx, u, rid, true);
    await view(tx, prior);
    if (prior.status !== "PENDING")
      fail(409, "Fictional invoice exercise already attempted");
    const success = randomInt(2) === 0,
      ref = "DEMO-" + randomBytes(12).toString("hex").toUpperCase(),
      pStatus = success ? "SIMULATED_SUCCESS" : "SIMULATED_DECLINED",
      next = success ? "SUCCEEDED" : "DECLINED";
    // Exactly the existing local randomized training simulation, no live provider.
    const r = await execute(
      tx,
      "INSERT INTO demo_payment_simulations(patient_id,reference,status) VALUES(?,?,?)",
      [u.id, ref, pStatus],
    );
    const update = await execute(
      tx,
      "UPDATE demo_training_invoices SET status=?,payment_simulation_id=? WHERE id=? AND patient_id=? AND status='PENDING' AND payment_simulation_id IS NULL",
      [next, r.insertId, rid, u.id],
    );
    if (update.affectedRows !== 1)
      fail(409, "Fictional invoice exercise changed");
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'simulate','demo_payment',?)",
      [u.id, String(r.insertId)],
    );
    await event(tx, rid, next);
    await enqueueDemoEvent(tx, u.id, "PAYMENT_EXERCISE", String(rid));
    await audit(tx, u, "attempt", rid);
    return view(tx, await invoice(tx, u, rid));
  });
  send(
    res,
    data,
    "Random fictional payment outcome recorded; no actual charge",
  );
});
demoTrainingInvoices.post("/:id/refund", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  yes.parse(req.body);
  const rid = id.parse(req.params.id);
  const data = await transaction(async (tx) => {
    await active(tx, u, true);
    const prior = await invoice(tx, u, rid, true);
    await view(tx, prior);
    if (prior.status !== "SUCCEEDED")
      fail(409, "Only a succeeded fictional invoice can be marked refunded");
    await execute(
      tx,
      "UPDATE demo_training_invoices SET status='REFUNDED' WHERE id=? AND patient_id=? AND status='SUCCEEDED'",
      [rid, u.id],
    );
    // Existing simulation remains an immutable success outcome; refund is only
    // a separate invoice exercise state, not a change to payment history.
    await event(tx, rid, "REFUNDED");
    await enqueueDemoEvent(tx, u.id, "REFUND_EXERCISE", String(rid));
    await audit(tx, u, "refund", rid);
    return view(tx, await invoice(tx, u, rid));
  });
  send(
    res,
    data,
    "Fictional refund state recorded; no actual refund or money transfer",
  );
});
demoTrainingInvoices.get("/report.csv", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const ledger = await transaction((tx) => list(tx, u));
  const output: ReportRows = [
    ["fictional_invoice_exercise", "not_legal_invoice", "no_actual_charge"],
    [
      "training_reference",
      "status",
      "illustrative_paise",
      "simulation_reference",
      "simulation_status",
      "created_utc",
    ],
  ];
  for (const i of ledger.items)
    output.push([
      i.reference,
      i.status,
      i.line.totalPaise,
      i.payment?.reference ?? null,
      i.payment?.status ?? null,
      i.createdAt,
    ]);
  res
    .set("Cache-Control", "no-store")
    .attachment("medisync-fictional-invoice-report.csv")
    .type("text/csv")
    .send(reportCsv(output));
});
demoTrainingInvoices.get("/:id/document.pdf", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const rid = id.parse(req.params.id);
  const v = await transaction(async (tx) => {
    await active(tx, u);
    return view(tx, await invoice(tx, u, rid));
  });
  const d = await PDFDocument.create(),
    font = await d.embedFont(StandardFonts.Helvetica),
    bold = await d.embedFont(StandardFonts.HelveticaBold),
    p = d.addPage([595.28, 841.89]);
  d.setTitle("MediSync fictional training invoice document");
  p.drawText("MediSync fictional invoice exercise", {
    x: 42,
    y: 790,
    size: 19,
    font: bold,
    color: rgb(0.08, 0.27, 0.3),
  });
  const lines = [
    "NOT A LEGAL INVOICE, TAX INVOICE, RECEIPT OR PAYMENT PROOF.",
    "No actual charge, payment, settlement, merchant or refund.",
    `Exercise reference: ${v.reference}`,
    `Exercise state: ${v.status}`,
    `Created UTC: ${v.createdAt}`,
    `Line: ${v.line.label}; quantity 1`,
    "Illustrative amount only: INR 100.00 (not due)",
    `Simulation reference: ${v.payment?.reference ?? "Not attempted"}`,
    `Historical random result: ${v.payment?.status ?? "Not attempted"}`,
    "Local exercise history:",
    ...v.history.map((e) => e.status + "  " + e.createdAt),
  ];
  let y = 758;
  for (const [i, line] of lines.entries()) {
    p.drawText(line, { x: 42, y, size: 11, font: i === 0 ? bold : font });
    y -= 25;
  }
  res
    .set("Cache-Control", "no-store")
    .attachment("medisync-fictional-invoice-document.pdf")
    .type("application/pdf")
    .send(Buffer.from(await d.save()));
});

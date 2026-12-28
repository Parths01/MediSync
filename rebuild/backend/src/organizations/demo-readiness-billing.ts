import { Router } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { config } from "../config/config.js";
import { current, requireAuth, type AuthRequest, type User } from "../accounts/auth.js";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
export const demoReadiness = Router(),
  demoBilling = Router();
for (const route of [demoReadiness, demoBilling]) route.use(requireAuth);
function actor(req: AuthRequest) {
  const u = current(req, "patient");
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic patient workspace required");
  return u;
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
        [u.id],
      )
    ).length
  )
    fail(403, "Demo account unavailable");
}
const checks = z
  .object({
    knowEmergencyNumber: z.boolean(),
    knowContactPlan: z.boolean(),
    knowDemoLimits: z.boolean(),
  })
  .strict();
type Card = {
  cardId: string;
  knowEmergencyNumber: number;
  knowContactPlan: number;
  knowDemoLimits: number;
  updatedAt: string;
};
async function card(tx: Sql, uid: number) {
  const [r] = await rows<Card>(
    tx,
    "SELECT card_id AS cardId,know_emergency_number AS knowEmergencyNumber,know_contact_plan AS knowContactPlan,know_demo_limits AS knowDemoLimits,CONCAT(DATE_FORMAT(updated_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS updatedAt FROM demo_readiness_cards WHERE patient_id=?",
    [uid],
  );
  return {
    cardId: r?.cardId ?? null,
    checklist: {
      knowEmergencyNumber: Boolean(r?.knowEmergencyNumber),
      knowContactPlan: Boolean(r?.knowContactPlan),
      knowDemoLimits: Boolean(r?.knowDemoLimits),
    },
    updatedAt: r?.updatedAt ?? null,
  };
}
demoReadiness.get("/", async (req, res) =>
  send(res, await card(pool, actor(req).id)),
);
demoReadiness.post("/", async (req, res) => {
  const u = actor(req);
  z.object({ confirmFictional: z.literal(true) })
    .strict()
    .parse(req.body);
  const value = await transaction(async (tx) => {
    await active(tx, u);
    const existing = await card(tx, u.id);
    if (existing.cardId) return existing;
    await execute(
      tx,
      "INSERT INTO demo_readiness_cards(patient_id,card_id) VALUES(?,?)",
      [u.id, "TRAINING-" + randomBytes(12).toString("hex").toUpperCase()],
    );
    return card(tx, u.id);
  });
  send(res, value, "Fictional readiness card available", 201);
});
demoReadiness.patch("/", async (req, res) => {
  const u = actor(req),
    b = checks.parse(req.body);
  const value = await transaction(async (tx) => {
    await active(tx, u);
    if (!(await card(tx, u.id)).cardId)
      fail(409, "Create a fictional readiness card first");
    await execute(
      tx,
      "UPDATE demo_readiness_cards SET know_emergency_number=?,know_contact_plan=?,know_demo_limits=? WHERE patient_id=?",
      [b.knowEmergencyNumber, b.knowContactPlan, b.knowDemoLimits, u.id],
    );
    return card(tx, u.id);
  });
  send(res, value);
});
async function pdf(title: string, lines: string[]) {
  const doc = await PDFDocument.create(),
    page = doc.addPage([595, 420]),
    font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  page.drawRectangle({
    x: 0,
    y: 0,
    width: 595,
    height: 420,
    color: rgb(0.96, 0.98, 0.98),
  });
  page.drawText(title, {
    x: 40,
    y: 365,
    size: 22,
    font: bold,
    color: rgb(0.06, 0.4, 0.38),
  });
  let y = 318;
  for (const line of lines) {
    page.drawText(line, {
      x: 40,
      y,
      size: 11,
      font,
      color: rgb(0.1, 0.15, 0.2),
    });
    y -= 23;
  }
  doc.setTitle(title);
  return Buffer.from(await doc.save());
}
demoReadiness.get("/card.pdf", async (req, res) => {
  const r = await card(pool, actor(req).id);
  if (!r.cardId) fail(404, "No fictional readiness card");
  const b = await pdf("MediSync training readiness card", [
    `Local fictional card ID: ${r.cardId}`,
    "Training checklist only; no identity, health data, medical advice or dispatch.",
    `Knows India 112 number: ${r.checklist.knowEmergencyNumber ? "Marked" : "Not marked"}`,
    `Knows fictional contact plan: ${r.checklist.knowContactPlan ? "Marked" : "Not marked"}`,
    `Understands demo limits: ${r.checklist.knowDemoLimits ? "Marked" : "Not marked"}`,
    "For real emergencies in India, call 112. MediSync does not dispatch aid.",
    "Not a government or medical credential. No service eligibility.",
  ]);
  res
    .set("Cache-Control", "no-store")
    .attachment("medisync-training-readiness-card.pdf")
    .type("application/pdf")
    .send(b);
});
type Payment = {
  id: number;
  reference: string;
  amountPaise: number;
  currency: "INR";
  status: "SIMULATED_SUCCESS" | "SIMULATED_DECLINED";
  createdAt: string;
};
const projection =
  "id,reference,amount_paise AS amountPaise,currency,status,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt";
function checkedPayment(r: Payment) {
  if (
    !/^DEMO-[0-9A-F]{24}$/.test(r.reference) ||
    Number(r.amountPaise) !== 10000 ||
    r.currency !== "INR" ||
    !["SIMULATED_SUCCESS", "SIMULATED_DECLINED"].includes(r.status) ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(r.createdAt)
  )
    fail(503, "Synthetic ledger data invalid");
  return r;
}
async function ledger(uid: number) {
  const items = await rows<Payment>(
    pool,
    "SELECT " +
      projection +
      " FROM demo_payment_simulations WHERE patient_id=? ORDER BY id DESC LIMIT 100",
    [uid],
  );
  items.forEach(checkedPayment);
  const success = items.filter((r) => r.status === "SIMULATED_SUCCESS");
  return {
    items,
    summary: {
      scenarioCount: items.length,
      successCount: success.length,
      declinedCount: items.length - success.length,
      simulatedSuccessPaise: success.reduce(
        (n, r) => n + Number(r.amountPaise),
        0,
      ),
    },
    simulationOnly: true as const,
  };
}
demoBilling.get("/", async (req, res) =>
  send(res, await ledger(actor(req).id)),
);
demoBilling.get("/report.csv", async (req, res) => {
  const { items } = await ledger(actor(req).id);
  const csv =
    [
      "training_reference,simulation_status,simulated_amount_paise,currency,created_utc,actual_money_charged",
      ...items.map((r) =>
        [
          r.reference,
          r.status,
          r.amountPaise,
          r.currency,
          r.createdAt,
          "false",
        ].join(","),
      ),
    ].join("\r\n") + "\r\n";
  res
    .set("Cache-Control", "no-store")
    .attachment("medisync-training-payment-report.csv")
    .type("text/csv")
    .send(csv);
});
demoBilling.get("/:id/statement.pdf", async (req, res) => {
  const u = actor(req);
  const [r] = await rows<Payment>(
    pool,
    "SELECT " +
      projection +
      " FROM demo_payment_simulations WHERE patient_id=? AND id=?",
    [u.id, id.parse(req.params.id)],
  );
  if (!r) fail(404, "Training scenario not found");
  checkedPayment(r);
  const b = await pdf("MediSync training payment statement", [
    `Synthetic reference: ${r.reference}`,
    `Simulation result: ${r.status}`,
    `Simulated amount: INR ${(Number(r.amountPaise) / 100).toFixed(2)}`,
    `Created (UTC): ${r.createdAt}`,
    "No charge, settlement, merchant, receipt, tax invoice or actual payment.",
    "This is a randomly generated educational simulation only.",
  ]);
  res
    .set("Cache-Control", "no-store")
    .attachment("medisync-training-payment-statement.pdf")
    .type("application/pdf")
    .send(b);
});

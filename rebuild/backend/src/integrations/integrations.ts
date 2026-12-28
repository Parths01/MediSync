import { enqueueDemoEvent } from "../messaging/demo-event-delivery.js";
import { Router, type RequestHandler } from "express";
import { randomBytes, randomInt } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import {
  current,
  requireAuth,
  type User,
  type AuthRequest,
} from "../accounts/auth.js";
import { config } from "../config/config.js";
import { fail, send } from "../http/errors.js";
import { pool, rows, execute, transaction } from "../db/database.js";
import { geminiHelpPreview, helpTopic } from "./gemini-help.js";
export const integrations = Router();
integrations.use(requireAuth);
function demoPayment(u: User) {
  return u.isDemo && config.ENABLE_DEMO_DATA && u.role === "patient";
}
function configured() {
  return Boolean(config.GEMINI_API_KEY && config.GEMINI_MODEL);
}
function geminiAvailable(u: User) {
  return (
    u.role === "super_admin" &&
    u.isDemo &&
    config.ENABLE_DEMO_DATA &&
    config.NODE_ENV === "development" &&
    config.ENABLE_GEMINI_PLATFORM_HELP &&
    configured()
  );
}
integrations.get("/status", async (req, res) => {
  const u = current(req);
  send(res, {
    gemini: {
      configured: configured(),
      enabled: config.ENABLE_GEMINI_PLATFORM_HELP,
      available: geminiAvailable(u),
      mode: "platform_help_topic",
      message: geminiAvailable(u)
        ? "Optional Gemini provider request: fixed nonclinical platform-help topics only; each call may consume API quota."
        : "Gemini provider preview is disabled or unavailable for this account. No provider request has been made.",
    },
    payments: {
      available: demoPayment(u),
      mode: "local_simulation",
      message:
        "Local randomized training scenarios only. No payment provider, actual money, card collection, or service fulfillment.",
    },
  });
});
// Both the original and canonical route share one per-account rate budget.
export const platformHelpLimiter = rateLimit({
  windowMs: 60_000,
  limit: 3,
  keyGenerator: (req) => String(current(req).id),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Gemini preview rate limit reached" },
});
export const platformHelpHandler: RequestHandler = async (
  req: AuthRequest,
  res,
) => {
  const u = current(req, "super_admin");
  const b = z
    .object({ topic: helpTopic, confirmProviderRequest: z.literal(true) })
    .strict()
    .parse(req.body);
  if (!geminiAvailable(u))
    fail(503, "Gemini platform-help integration is disabled or unavailable");
  if (
    !(
      await rows(
        pool,
        "SELECT s.id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.user_id=? AND s.revoked_at IS NULL AND s.expiry>UTC_TIMESTAMP() AND u.is_active=TRUE AND u.is_demo=TRUE AND u.role='super_admin'",
        [req.sid, u.id],
      )
    ).length
  )
    fail(401, "Authentication required");
  // The configured API key is server-side and never returned/logged.
  const result = await geminiHelpPreview(b.topic, {
    apiKey: config.GEMINI_API_KEY!,
    model: config.GEMINI_MODEL!,
  });
  send(res, result, "Approved platform-help selection received");
};
integrations.post("/ai/help-preview", platformHelpLimiter, platformHelpHandler);
type PaymentRow = {
  id: number;
  reference: string;
  amountPaise: number;
  currency: "INR";
  status: "SIMULATED_SUCCESS" | "SIMULATED_DECLINED";
  createdAt: string;
};
const projection =
  "id,reference,amount_paise AS amountPaise,currency,status,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt";
integrations.get("/payments/demo", async (req, res) => {
  const u = current(req, "patient");
  if (!demoPayment(u)) fail(403, "Synthetic payment simulation only");
  const list = await rows<PaymentRow>(
    pool,
    "SELECT " +
      projection +
      " FROM demo_payment_simulations WHERE patient_id=? ORDER BY id DESC LIMIT 100",
    [u.id],
  );
  send(
    res,
    list.map((x) => ({ ...x, simulationOnly: true })),
  );
});
integrations.post("/payments/demo", async (req, res) => {
  const u = current(req, "patient");
  if (!demoPayment(u)) fail(403, "Synthetic payment simulation only");
  z.object({ confirmDemo: z.literal(true) })
    .strict()
    .parse(req.body);
  const reference = "DEMO-" + randomBytes(12).toString("hex").toUpperCase();
  const status =
    randomInt(2) === 0 ? "SIMULATED_SUCCESS" : "SIMULATED_DECLINED";
  const result = await transaction(async (tx) => {
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM users WHERE id=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
          [u.id],
        )
      ).length
    )
      fail(403, "Account inactive");
    const r = await execute(
      tx,
      "INSERT INTO demo_payment_simulations(patient_id,reference,status) VALUES(?,?,?)",
      [u.id, reference, status],
    );
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'simulate','demo_payment',?)",
      [u.id, String(r.insertId)],
    );
    await enqueueDemoEvent(
      tx,
      u.id,
      "PAYMENT_EXERCISE",
      "simulation:" + r.insertId,
    );
    const [created] = await rows<PaymentRow>(
      tx,
      "SELECT " +
        projection +
        " FROM demo_payment_simulations WHERE id=? AND patient_id=?",
      [r.insertId, u.id],
    );
    if (!created) fail(503, "Simulation could not be loaded");
    return created;
  });
  send(
    res,
    { ...result, simulationOnly: true },
    "Randomized training scenario saved; no actual payment or charge",
    201,
  );
});

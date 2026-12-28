import { Router } from "express";
import { current, requireAuth } from "../accounts/auth.js";
import { fail, send } from "../http/errors.js";
import { config } from "../config/config.js";
import { pool, rows } from "../db/database.js";
export const productionAccount = Router();
productionAccount.use(requireAuth);
productionAccount.get("/account-export", async (req, res) => {
  const u = current(req);
  if (config.NODE_ENV !== "production" || u.isDemo || !u.emailVerified)
    fail(403, "Verified restricted-production account required");
  const sessionMetadata = await rows(
    pool,
    "SELECT device_label AS deviceLabel,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt,CONCAT(DATE_FORMAT(last_seen_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS lastSeenAt,CONCAT(DATE_FORMAT(expiry,'%Y-%m-%dT%H:%i:%s'),'Z') AS expiresAt,CONCAT(DATE_FORMAT(revoked_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS revokedAt FROM sessions WHERE user_id=? ORDER BY created_at DESC LIMIT 100",
    [u.id],
  );
  const loginHistory = await rows(
    pool,
    "SELECT event,device_label AS deviceLabel,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt FROM login_history WHERE user_id=? ORDER BY id DESC LIMIT 100",
    [u.id],
  );
  send(res, {
    account: u,
    exportedAt: new Date().toISOString(),
    scope: "account-only",
    sessionMetadata,
    loginHistory,
  });
});

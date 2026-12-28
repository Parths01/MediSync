import { Router } from "express";
import { z } from "zod";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { execute, rows, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
export const demoNewsletter = Router();
demoNewsletter.use(requireAuth);
async function lock(tx: Sql, u: User) {
  if (!config.ENABLE_DEMO_DATA || config.NODE_ENV === "production" || !u.isDemo)
    fail(403, "Fictional newsletter preference only");
  const [user] = await rows(
    tx,
    "SELECT id FROM users WHERE id=? AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
    [u.id],
  );
  if (!user) fail(403, "Fictional account unavailable");
}
async function projection(tx: Sql, uid: number) {
  const [r] = await rows<{
    subscribed: number;
    consentedAt: string | null;
    unsubscribedAt: string | null;
  }>(
    tx,
    "SELECT subscribed,CONCAT(DATE_FORMAT(consented_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS consentedAt,CONCAT(DATE_FORMAT(unsubscribed_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS unsubscribedAt FROM demo_newsletter_preferences WHERE user_id=?",
    [uid],
  );
  return {
    subscribed: Boolean(r?.subscribed),
    consentedAt: r?.consentedAt ?? null,
    unsubscribedAt: r?.unsubscribedAt ?? null,
  };
}
demoNewsletter.get("/", async (req, res) => {
  const u = current(req);
  send(
    res,
    await transaction(async (tx) => {
      await lock(tx, u);
      return projection(tx, u.id);
    }),
  );
});
demoNewsletter.patch("/", async (req, res) => {
  const u = current(req),
    b = z
      .object({ subscribed: z.boolean(), confirmedFictional: z.literal(true) })
      .strict()
      .parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await lock(tx, u);
      const prior = await projection(tx, u.id);
      if (prior.subscribed !== b.subscribed) {
        if (b.subscribed)
          await execute(
            tx,
            "INSERT INTO demo_newsletter_preferences(user_id,subscribed,consented_at) VALUES(?,TRUE,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE subscribed=TRUE,consented_at=UTC_TIMESTAMP(),unsubscribed_at=NULL",
            [u.id],
          );
        else
          await execute(
            tx,
            "UPDATE demo_newsletter_preferences SET subscribed=FALSE,unsubscribed_at=UTC_TIMESTAMP() WHERE user_id=?",
            [u.id],
          );
        await execute(
          tx,
          "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?, 'demo_newsletter',?)",
          [u.id, b.subscribed ? "subscribe" : "unsubscribe", String(u.id)],
        );
      }
      return projection(tx, u.id);
    }),
    "Local fictional consent preference saved. No email is sent.",
  );
});

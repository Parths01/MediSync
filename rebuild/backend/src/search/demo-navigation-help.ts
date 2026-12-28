import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type AuthRequest } from "../accounts/auth.js";
import { rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
import { articleContentHash } from "../content/editorial-extended.js";
export const demoNavigationHelp = Router();
demoNavigationHelp.use(requireAuth);
const topics = [
  "appointments",
  "account",
  "privacy",
  "records",
  "delivery",
  "security",
] as const;
type Topic = (typeof topics)[number];
const content: Record<
  Topic,
  {
    response: string;
    categories: readonly string[];
    keywords: readonly string[];
  }
> = {
  appointments: {
    response:
      "For fictional appointment navigation, open Doctors to view available times, and Appointments to review your own request status and calendar option. Availability and confirmation are determined by the current dashboard. This is platform navigation, not medical advice or real booking.",
    categories: ["platform_help", "demo_workflow"],
    keywords: ["appointment", "booking", "calendar"],
  },
  account: {
    response:
      "Open Profile or Account settings to review your own account details and available account actions. Sign-in and verification are separate from any healthcare service. Use only the actions currently available to your role; no account action is performed by this help history.",
    categories: ["account", "platform_help"],
    keywords: ["account", "profile", "sign in", "login"],
  },
  privacy: {
    response:
      "Open Privacy, Consents, or Account settings to review your own sharing preferences and available revocation controls. Review the named recipient, scope and expiry before explicitly sharing. This help does not change any setting or grant.",
    categories: ["privacy", "platform_help"],
    keywords: ["privacy", "consent", "sharing"],
  },
  records: {
    response:
      "Open your Records workspace to review available personal administrative notes. Access depends on your role and current consent. Do not enter real patient information into this synthetic exercise. This help does not interpret or change records.",
    categories: ["platform_help", "demo_workflow"],
    keywords: ["record", "document", "note"],
  },
  delivery: {
    response:
      "Open Notifications and the available delivery preferences to review your own local inbox and optional alerts. A local delivery or queue status describes an application exercise only; no real message or medicine is sent by this help.",
    categories: ["platform_help", "demo_workflow", "account"],
    keywords: ["delivery", "notification", "inbox", "reminder"],
  },
  security: {
    response:
      "Open Account security settings to inspect currently available session and sign-in controls. Never share your passwords, verification codes or tokens in this demo. This help cannot change or recover credentials.",
    categories: ["account", "privacy", "platform_help"],
    keywords: ["security", "password", "session", "factor"],
  },
};
const projection =
  "a.id,a.title,a.summary,a.body,a.category,m.reviewed_hash AS reviewedHash";
const sourceJoin =
  " JOIN demo_article_review_metadata m ON m.article_id=a.id WHERE a.is_demo=TRUE AND a.status='PUBLISHED' AND a.published_at IS NOT NULL";
type Article = {
  id: number;
  title: string;
  summary: string;
  body: string;
  category: string;
  reviewedHash: string;
};
type Query = { id: number; topic: Topic; version: number; createdAt: string };
const queryProjection =
  "id,topic,response_version AS version,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt";
function actor(req: AuthRequest) {
  const u = current(req);
  if (!u.isDemo || !config.ENABLE_DEMO_DATA || config.NODE_ENV === "production")
    fail(403, "Synthetic navigation help only");
  return u;
}
async function lockOwner(tx: Sql, uid: number, write: boolean) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND is_active=TRUE AND is_demo=TRUE" +
          (write ? " FOR UPDATE" : " FOR SHARE"),
        [uid],
      )
    ).length
  )
    fail(403, "Active synthetic owner required");
}
function validArticle(a: Article, topic: Topic) {
  const rule = content[topic];
  return (
    rule.categories.includes(a.category) &&
    rule.keywords.some((k) => a.title.toLowerCase().includes(k)) &&
    articleContentHash(a) === a.reviewedHash
  );
}
async function sources(tx: Sql, q: Query) {
  const a = await rows<Article>(
    tx,
    `SELECT ${projection} FROM demo_help_articles a JOIN demo_navigation_sources s ON s.article_id=a.id${sourceJoin} AND s.query_id=? AND s.reviewed_hash=m.reviewed_hash ORDER BY a.id LIMIT 3 FOR SHARE`,
    [q.id],
  );
  return a
    .filter((x) => validArticle(x, q.topic))
    .map((x) => ({ id: Number(x.id), title: x.title }));
}
async function view(tx: Sql, q: Query) {
  if (Number(q.version) !== 1) fail(503, "Unknown navigation response version");
  return {
    id: Number(q.id),
    topic: q.topic,
    response: content[q.topic].response,
    version: 1,
    sources: await sources(tx, q),
    createdAt: q.createdAt,
  };
}
async function chooseSources(tx: Sql, topic: Topic) {
  const rule = content[topic];
  const a = await rows<Article>(
    tx,
    `SELECT ${projection} FROM demo_help_articles a${sourceJoin} AND a.category IN (${rule.categories.map(() => "?").join(",")}) AND (${rule.keywords.map(() => "LOCATE(?,LOWER(a.title))>0").join(" OR ")}) ORDER BY a.published_at DESC,a.id DESC LIMIT 30 FOR SHARE`,
    [...rule.categories, ...rule.keywords],
  );
  return a.filter((x) => validArticle(x, topic)).slice(0, 3);
}
demoNavigationHelp.get("/", async (req, res) => {
  const u = actor(req);
  const b = z
    .object({
      page: z.coerce.number().int().min(1).max(100).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(25),
    })
    .strict()
    .parse(req.query);
  const data = await transaction(async (tx) => {
    await lockOwner(tx, u.id, false);
    const result = await rows<Query>(
      tx,
      `SELECT ${queryProjection} FROM demo_navigation_queries WHERE user_id=? ORDER BY id DESC LIMIT ? OFFSET ?`,
      [u.id, b.limit + 1, (b.page - 1) * b.limit],
    );
    const items = [];
    for (const q of result.slice(0, b.limit)) items.push(await view(tx, q));
    return {
      items,
      page: b.page,
      limit: b.limit,
      hasMore: result.length > b.limit,
    };
  });
  send(res, data);
});
demoNavigationHelp.post("/", async (req, res) => {
  const u = actor(req),
    b = z
      .object({ topic: z.enum(topics), confirmedTraining: z.literal(true) })
      .strict()
      .parse(req.body);
  const result = await transaction(async (tx) => {
    await lockOwner(tx, u.id, true);
    const [count] = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) AS n FROM demo_navigation_queries WHERE user_id=?",
      [u.id],
    );
    if (Number(count?.n ?? 0) >= 100)
      fail(409, "Delete some own navigation history before creating more");
    const r = await execute(
      tx,
      "INSERT INTO demo_navigation_queries(user_id,topic) VALUES(?,?)",
      [u.id, b.topic],
    );
    for (const a of await chooseSources(tx, b.topic))
      await execute(
        tx,
        "INSERT INTO demo_navigation_sources(query_id,article_id,reviewed_hash) VALUES(?,?,?)",
        [r.insertId, a.id, a.reviewedHash],
      );
    const [q] = await rows<Query>(
      tx,
      `SELECT ${queryProjection} FROM demo_navigation_queries WHERE id=? AND user_id=?`,
      [r.insertId, u.id],
    );
    if (!q) fail(503, "Navigation history unavailable");
    return view(tx, q);
  });
  send(
    res,
    result,
    "Fixed navigation response; optional related reviewed public articles are independent references, not verification of the response",
    201,
  );
});
const confirmation = z.object({ confirmedTraining: z.literal(true) }).strict();
demoNavigationHelp.delete("/:id", async (req, res) => {
  const u = actor(req),
    qid = id.parse(req.params.id);
  confirmation.parse(req.body);
  await transaction(async (tx) => {
    await lockOwner(tx, u.id, true);
    const r = await execute(
      tx,
      "DELETE FROM demo_navigation_queries WHERE id=? AND user_id=?",
      [qid, u.id],
    );
    if (!r.affectedRows) fail(404, "Own navigation entry not found");
  });
  send(res, { deleted: true }, "Own navigation entry deleted");
});
demoNavigationHelp.delete("/", async (req, res) => {
  const u = actor(req);
  confirmation.parse(req.body);
  const deletedCount = await transaction(async (tx) => {
    await lockOwner(tx, u.id, true);
    const r = await execute(
      tx,
      "DELETE FROM demo_navigation_queries WHERE user_id=?",
      [u.id],
    );
    return r.affectedRows;
  });
  send(res, { deletedCount }, "Own navigation history deleted");
});

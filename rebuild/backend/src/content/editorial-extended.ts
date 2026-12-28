import { Router } from "express";
import { z } from "zod";
import { createHash } from "node:crypto";
import { config } from "../config/config.js";
import { current, requireAuth, type AuthRequest, type User } from "../accounts/auth.js";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id, text } from "../http/validation.js";
import {
  localJobAllowed,
  runTrackedLocalJob,
  noEffects,
} from "../jobs/demo-local-job-controls.js";

export const articleLibrary = Router(),
  articleSchedules = Router(),
  reviewTools = Router();
const stamp = (alias: string, col: string) =>
  `CONCAT(DATE_FORMAT(${alias}.${col},'%Y-%m-%dT%H:%i:%s'),'Z')`;
function actor(req: AuthRequest, role?: User["role"]) {
  const u = role ? current(req, role) : current(req);
  if (!config.ENABLE_DEMO_DATA || config.NODE_ENV === "production" || !u.isDemo)
    fail(403, "Synthetic demo workspace required");
  return u;
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role=? AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
        [u.id, u.role],
      )
    ).length
  )
    fail(403, "Demo account unavailable");
}
async function audit(
  tx: Sql,
  uid: number,
  action: string,
  resource: string,
  rid: number,
) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,?,?)",
    [uid, action, resource, String(rid)],
  );
}
const empty = z.object({}).strict();
const yes = z.object({ confirmedPlatformOnly: z.literal(true) }).strict();
const revision = z.number().int().min(1).max(1000);
const libraryAction = z
  .object({
    action: z.enum(["bookmark", "unbookmark", "mark_read", "clear_history"]),
  })
  .strict();
articleLibrary.use(requireAuth);
articleLibrary.get("/", async (req, res) => {
  const u = actor(req);
  const data = await rows<Record<string, unknown>>(
    pool,
    `SELECT a.id AS articleId,a.title,a.summary,a.category,l.bookmarked,${stamp("l", "last_read_at")} AS readAt FROM demo_article_library l JOIN demo_help_articles a ON a.id=l.article_id AND a.is_demo=TRUE AND a.status='PUBLISHED' WHERE l.user_id=? AND (l.bookmarked=TRUE OR l.last_read_at IS NOT NULL) ORDER BY l.updated_at DESC,a.id DESC LIMIT 100`,
    [u.id],
  );
  send(res, {
    items: data.map((x) => ({ ...x, bookmarked: Boolean(x.bookmarked) })),
    limit: 100,
  });
});
articleLibrary.patch("/:id", async (req, res) => {
  const u = actor(req),
    aid = id.parse(req.params.id),
    { action } = libraryAction.parse(req.body);
  await transaction(async (tx) => {
    await active(tx, u);
    if (action === "unbookmark" || action === "clear_history") {
      await execute(
        tx,
        `UPDATE demo_article_library SET ${action === "unbookmark" ? "bookmarked=FALSE" : "last_read_at=NULL"} WHERE user_id=? AND article_id=?`,
        [u.id, aid],
      );
      await execute(
        tx,
        "DELETE FROM demo_article_library WHERE user_id=? AND article_id=? AND bookmarked=FALSE AND last_read_at IS NULL",
        [u.id, aid],
      );
      return;
    }
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM demo_help_articles WHERE id=? AND is_demo=TRUE AND status='PUBLISHED' FOR SHARE",
          [aid],
        )
      ).length
    )
      fail(404, "Published demo help unavailable");
    const [count] = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) AS n FROM demo_article_library WHERE user_id=?",
      [u.id],
    );
    const existing = await rows(
      tx,
      "SELECT article_id FROM demo_article_library WHERE user_id=? AND article_id=? FOR UPDATE",
      [u.id, aid],
    );
    if (!existing.length && Number(count?.n ?? 0) >= 500)
      fail(409, "Library limit reached; remove an entry first");
    await execute(
      tx,
      action === "bookmark"
        ? "INSERT INTO demo_article_library(user_id,article_id,bookmarked) VALUES(?,?,TRUE) ON DUPLICATE KEY UPDATE bookmarked=TRUE"
        : "INSERT INTO demo_article_library(user_id,article_id,last_read_at) VALUES(?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE last_read_at=UTC_TIMESTAMP()",
      [u.id, aid],
    );
  });
  send(res, null, "Own explicit platform-help library preference updated");
});
type Article = {
  id: number;
  status: string;
  title: string;
  summary: string;
  body: string;
  category: string;
};
export const articleContentHash = (
  a: Pick<Article, "title" | "summary" | "body" | "category">,
) =>
  createHash("sha256")
    .update(JSON.stringify([a.title, a.summary, a.body, a.category]), "utf8")
    .digest("hex");
async function draft(tx: Sql, aid: number) {
  const [a] = await rows<Article>(
    tx,
    "SELECT id,status,title,summary,body,category FROM demo_help_articles WHERE id=? AND is_demo=TRUE FOR UPDATE",
    [aid],
  );
  if (!a) fail(404, "Demo article unavailable");
  return a;
}
articleSchedules.use(requireAuth);
articleSchedules.get("/", async (req, res) => {
  const u = actor(req, "super_admin");
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const data = await rows(
      tx,
      `SELECT s.article_id AS articleId,a.title,${stamp("s", "scheduled_at")} AS scheduledAt,s.status,${stamp("s", "approved_at")} AS approvedAt FROM demo_article_publication_schedules s JOIN demo_help_articles a ON a.id=s.article_id AND a.is_demo=TRUE ORDER BY s.scheduled_at DESC,a.id DESC LIMIT 100`,
    );
    await audit(tx, u.id, "read", "demo_article_schedules", 0);
    return data;
  });
  send(res, data);
});
articleSchedules.post("/publish-due", async (req, res) => {
  const u = actor(req, "super_admin");
  yes.parse(req.body);
  const r = await runTrackedLocalJob(
    "article_publication",
    "MANUAL",
    async () => {
      const x = await publishDueArticles(Date.now());
      return {
        ...noEffects(),
        ...x,
      };
    },
    u.id,
  );
  if (r.status === "FAILED")
    fail(503, "Local reviewed publication check failed");
  send(
    res,
    {
      publishedCount: r.publishedCount ?? 0,
      cancelledCount: r.cancelledCount ?? 0,
    },
    r.status === "BLOCKED"
      ? "Local reviewed publication check blocked by pause, feature gate or existing run"
      : "Due reviewed demo platform-help publication check complete",
  );
});
articleSchedules.post("/:articleId", async (req, res) => {
  const u = actor(req, "super_admin"),
    aid = id.parse(req.params.articleId),
    b = z
      .object({
        scheduledAt: z.string().datetime({ offset: false }),
        expectedContentHash: z.string().regex(/^[a-f0-9]{64}$/),
        confirmedPlatformOnly: z.literal(true),
      })
      .strict()
      .parse(req.body),
    at = Date.parse(b.scheduledAt),
    now = Date.now();
  if (!Number.isFinite(at) || at <= now || at > now + 30 * 86400000)
    fail(400, "Choose a future UTC publication time within 30 days");
  await transaction(async (tx) => {
    await active(tx, u);
    const a = await draft(tx, aid);
    if (a.status !== "DRAFT") fail(409, "Only a draft can be scheduled");
    if (articleContentHash(a) !== b.expectedContentHash)
      fail(
        409,
        "Draft changed; review the exact current content before scheduling",
      );
    const [s] = await rows<{ status: string }>(
      tx,
      "SELECT status FROM demo_article_publication_schedules WHERE article_id=? FOR UPDATE",
      [aid],
    );
    if (s?.status === "SCHEDULED")
      fail(409, "Cancel existing reviewed schedule before rescheduling");
    await execute(
      tx,
      "INSERT INTO demo_article_publication_schedules(article_id,approved_by,approved_hash,scheduled_at,status,approved_at) VALUES(?,?,?,?,'SCHEDULED',UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE approved_by=VALUES(approved_by),approved_hash=VALUES(approved_hash),scheduled_at=VALUES(scheduled_at),status='SCHEDULED',approved_at=UTC_TIMESTAMP()",
      [
        aid,
        u.id,
        articleContentHash(a),
        new Date(at).toISOString().slice(0, 19).replace("T", " "),
      ],
    );
    await audit(tx, u.id, "schedule_reviewed", "demo_help_article", aid);
  });
  send(
    res,
    { articleId: aid },
    "Reviewed synthetic help draft scheduled; not public until due check",
    201,
  );
});
articleSchedules.patch("/:articleId/cancel", async (req, res) => {
  const u = actor(req, "super_admin"),
    aid = id.parse(req.params.articleId);
  empty.parse(req.body ?? {});
  await transaction(async (tx) => {
    await active(tx, u);
    await draft(tx, aid);
    const r = await execute(
      tx,
      "UPDATE demo_article_publication_schedules SET status='CANCELLED' WHERE article_id=? AND status='SCHEDULED'",
      [aid],
    );
    if (r.affectedRows !== 1) fail(409, "No active schedule");
    await audit(tx, u.id, "cancel_schedule", "demo_help_article", aid);
  });
  send(res, null, "Scheduled publication cancelled");
});
export async function publishDueArticles(now = Date.now()) {
  if (!config.ENABLE_DEMO_DATA || config.NODE_ENV === "production")
    return { processedCount: 0, publishedCount: 0, cancelledCount: 0 };
  const at = new Date(now).toISOString().slice(0, 19).replace("T", " ");
  const due = await rows<{ articleId: number; approver: number }>(
    pool,
    "SELECT article_id AS articleId,approved_by AS approver FROM demo_article_publication_schedules WHERE status='SCHEDULED' AND scheduled_at<=? ORDER BY scheduled_at,article_id LIMIT 50",
    [at],
  );
  let publishedCount = 0,
    cancelledCount = 0;
  for (const item of due) {
    const outcome = await transaction(async (tx) => {
      // Lock reviewer first, then article then schedule, same order as manual mutations.
      const reviewer =
        (
          await rows(
            tx,
            "SELECT id FROM users WHERE id=? AND role='super_admin' AND is_demo=TRUE AND is_active=TRUE FOR SHARE",
            [item.approver],
          )
        ).length > 0;
      if (!(await localJobAllowed(tx, "article_publication"))) return "skip";
      const a = await draft(tx, item.articleId);
      const [s] = await rows<{
        status: string;
        approvedHash: string;
        approvedAt: string;
        approver: number;
        due: number;
      }>(
        tx,
        "SELECT status,approved_hash AS approvedHash,approved_at AS approvedAt,approved_by AS approver,scheduled_at<=? AS due FROM demo_article_publication_schedules WHERE article_id=? FOR UPDATE",
        [at, item.articleId],
      );
      if (
        !s ||
        s.status !== "SCHEDULED" ||
        !s.due ||
        Number(s.approver) !== Number(item.approver)
      )
        return "skip";
      if (
        !reviewer ||
        a.status !== "DRAFT" ||
        articleContentHash(a) !== s.approvedHash
      ) {
        await execute(
          tx,
          "UPDATE demo_article_publication_schedules SET status='CANCELLED' WHERE article_id=?",
          [item.articleId],
        );
        await audit(
          tx,
          item.approver,
          "cancel_invalid_schedule",
          "demo_help_article",
          item.articleId,
        );
        return "cancel";
      }
      await execute(
        tx,
        "UPDATE demo_help_articles SET status='PUBLISHED',published_at=UTC_TIMESTAMP() WHERE id=? AND status='DRAFT'",
        [item.articleId],
      );
      await execute(
        tx,
        "INSERT INTO demo_article_review_metadata(article_id,reviewed_by,reviewed_hash,reviewed_at,review_method) VALUES(?,?,?,?,'SCHEDULED') ON DUPLICATE KEY UPDATE reviewed_by=VALUES(reviewed_by),reviewed_hash=VALUES(reviewed_hash),reviewed_at=VALUES(reviewed_at),review_method=VALUES(review_method)",
        [item.articleId, item.approver, s.approvedHash, s.approvedAt],
      );
      await execute(
        tx,
        "UPDATE demo_article_publication_schedules SET status='PUBLISHED' WHERE article_id=?",
        [item.articleId],
      );
      await audit(
        tx,
        item.approver,
        "publish_reviewed_schedule",
        "demo_help_article",
        item.articleId,
      );
      return "publish";
    });
    if (outcome === "publish") publishedCount++;
    else if (outcome === "cancel") cancelledCount++;
  }
  return { processedCount: due.length, publishedCount, cancelledCount };
}
export function startDemoArticlePublication() {
  if (
    !config.ENABLE_DEMO_LOCAL_ARTICLE_PUBLICATION ||
    config.NODE_ENV !== "development" ||
    !config.ENABLE_DEMO_DATA
  )
    return () => {};
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runTrackedLocalJob("article_publication", "SCHEDULED", async () => {
        const x = await publishDueArticles();
        return {
          ...noEffects(),
          ...x,
        };
      });
    } catch {
      /* No content/identity logged; manual checked route remains available. */
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), 60000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
// Revision-bound synthetic workflow feedback. Parent appointment and active provider/owner are checked on every mutation.
const reviewJoin =
  " FROM demo_appointment_reviews r JOIN appointments a ON a.id=r.appointment_id AND a.patient_id=r.patient_id AND a.status='COMPLETED' JOIN appointment_slots sl ON sl.id=a.slot_id AND sl.doctor_id=r.doctor_id JOIN users p ON p.id=r.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE JOIN doctors d ON d.id=r.doctor_id AND d.is_demo=TRUE JOIN users dp ON dp.id=d.user_id AND dp.is_demo=TRUE AND dp.is_active=TRUE ";
const revSql =
  "COALESCE((SELECT revision FROM demo_review_revision_state v WHERE v.review_id=r.id),1)";
type ReviewRow = {
  id: number;
  patientId: number;
  providerId: number;
  status: string;
  rating: number;
  comment: string;
  revision: number;
};
async function lockedReview(tx: Sql, rid: number) {
  const [r] = await rows<ReviewRow>(
    tx,
    `SELECT r.id,r.patient_id AS patientId,dp.id AS providerId,r.status,r.rating,r.comment${reviewJoin}WHERE r.id=? AND r.is_demo=TRUE FOR UPDATE`,
    [rid],
  );
  if (!r) fail(404, "Eligible demo review unavailable");
  const [v] = await rows<{ revision: number }>(
    tx,
    "SELECT revision FROM demo_review_revision_state WHERE review_id=? FOR UPDATE",
    [rid],
  );
  return { ...r, revision: Number(v?.revision ?? 1) };
}
const same = (r: ReviewRow, v: number) => {
  if (r.revision !== v) fail(409, "Review changed; reload current revision");
};
const published = (r: ReviewRow) => {
  if (r.status !== "PUBLISHED")
    fail(404, "Published synthetic workflow feedback unavailable");
};
reviewTools.use(requireAuth);
reviewTools.patch("/:id/edit", async (req, res) => {
  const u = actor(req, "patient"),
    rid = id.parse(req.params.id),
    b = z
      .object({
        revision,
        rating: z.number().int().min(1).max(5),
        comment: text(500),
      })
      .strict()
      .parse(req.body);
  const v = await transaction(async (tx) => {
    await active(tx, u);
    const r = await lockedReview(tx, rid);
    if (Number(r.patientId) !== u.id) fail(404, "Own review unavailable");
    same(r, b.revision);
    if (
      !["PENDING", "PUBLISHED", "REJECTED"].includes(r.status) ||
      r.revision >= 1000
    )
      fail(409, "Review cannot be edited");
    const next = r.revision + 1;
    await execute(
      tx,
      "INSERT INTO demo_review_revision_state(review_id,revision) VALUES(?,?) ON DUPLICATE KEY UPDATE revision=VALUES(revision)",
      [rid, next],
    );
    await execute(
      tx,
      "UPDATE demo_appointment_reviews SET rating=?,comment=?,status='PENDING' WHERE id=?",
      [b.rating, b.comment, rid],
    );
    await audit(tx, u.id, "edit_resubmit", "demo_appointment_review", rid);
    return next;
  });
  send(
    res,
    { revision: v, status: "PENDING" },
    "Review revision private pending moderation; older replies no longer public",
  );
});
reviewTools.post("/:id/report", async (req, res) => {
  const u = actor(req),
    rid = id.parse(req.params.id),
    b = z
      .object({
        revision,
        reason: z.enum([
          "private_identifiers",
          "clinical_claim",
          "abuse",
          "other",
        ]),
      })
      .strict()
      .parse(req.body);
  const r = await transaction(async (tx) => {
    await active(tx, u);
    const r = await lockedReview(tx, rid);
    published(r);
    same(r, b.revision);
    if (Number(r.patientId) === u.id)
      fail(409, "Edit or withdraw your own review instead");
    const [count] = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) AS n FROM demo_review_reports WHERE reporter_id=? AND created_at>=UTC_TIMESTAMP()-INTERVAL 1 DAY",
      [u.id],
    );
    if (Number(count?.n ?? 0) >= 20) fail(429, "Report limit reached");
    const inserted = await execute(
      tx,
      "INSERT INTO demo_review_reports(review_id,review_revision,reporter_id,reason) VALUES(?,?,?,?)",
      [rid, b.revision, u.id, b.reason],
    );
    await audit(tx, u.id, "report", "demo_appointment_review", rid);
    return inserted;
  });
  send(
    res,
    { id: r.insertId },
    "Synthetic feedback report queued privately",
    201,
  );
});
reviewTools.get("/provider", async (req, res) => {
  const u = actor(req, "doctor");
  send(
    res,
    await rows(
      pool,
      `SELECT r.id AS reviewId,r.rating,r.comment,${revSql} AS revision,rr.reply_text AS replyText,rr.status AS replyStatus,COALESCE(rr.reply_version,0) AS replyVersion${reviewJoin}LEFT JOIN demo_review_provider_replies rr ON rr.review_id=r.id AND rr.review_revision=${revSql} AND rr.author_id=dp.id WHERE dp.id=? AND r.is_demo=TRUE AND r.status='PUBLISHED' ORDER BY r.id DESC LIMIT 100`,
      [u.id],
    ),
  );
});
reviewTools.post("/:id/reply", async (req, res) => {
  const u = actor(req, "doctor"),
    rid = id.parse(req.params.id),
    b = z
      .object({
        revision,
        expectedReplyVersion: z.number().int().min(0).max(1000),
        replyText: text(500),
        confirmedPlatformOnly: z.literal(true),
      })
      .strict()
      .parse(req.body);
  const version = await transaction(async (tx) => {
    await active(tx, u);
    const r = await lockedReview(tx, rid);
    if (Number(r.providerId) !== u.id)
      fail(404, "Own provider feedback unavailable");
    published(r);
    same(r, b.revision);
    const [prior] = await rows<{ version: number }>(
      tx,
      "SELECT reply_version AS version FROM demo_review_provider_replies WHERE review_id=? AND review_revision=? FOR UPDATE",
      [rid, b.revision],
    );
    const currentVersion = Number(prior?.version ?? 0);
    if (currentVersion !== b.expectedReplyVersion || currentVersion >= 1000)
      fail(409, "Reply changed; reload before editing");
    const next = currentVersion + 1;
    await execute(
      tx,
      "INSERT INTO demo_review_provider_replies(review_id,review_revision,author_id,reply_version,reply_text,status) VALUES(?,?,?,?,?,'PENDING') ON DUPLICATE KEY UPDATE reply_version=VALUES(reply_version),reply_text=VALUES(reply_text),status='PENDING'",
      [rid, b.revision, u.id, next, b.replyText],
    );
    await audit(tx, u.id, "reply_pending", "demo_appointment_review", rid);
    return next;
  });
  send(
    res,
    { replyVersion: version, status: "PENDING" },
    "Synthetic administrative reply awaiting independent moderation",
    201,
  );
});
reviewTools.get("/admin/reports", async (req, res) => {
  const u = actor(req, "super_admin");
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const data = await rows(
      tx,
      `SELECT f.id,f.review_id AS reviewId,f.review_revision AS revision,f.reason,f.status,f.resolution,${revSql} AS currentRevision,r.status AS reviewStatus FROM demo_review_reports f JOIN demo_appointment_reviews r ON r.id=f.review_id AND r.is_demo=TRUE JOIN users reporter ON reporter.id=f.reporter_id AND reporter.is_demo=TRUE ORDER BY (f.status='OPEN') DESC,f.id DESC LIMIT 100`,
    );
    await audit(tx, u.id, "read", "demo_review_reports", 0);
    return data;
  });
  send(res, data);
});
reviewTools.patch("/admin/reports/:id", async (req, res) => {
  const u = actor(req, "super_admin"),
    fid = id.parse(req.params.id),
    b = z
      .object({ action: z.enum(["dismiss", "hide"]) })
      .strict()
      .parse(req.body);
  const resolution = await transaction(async (tx) => {
    await active(tx, u);
    const [ref] = await rows<{ rid: number }>(
      tx,
      "SELECT review_id AS rid FROM demo_review_reports WHERE id=?",
      [fid],
    );
    if (!ref) fail(404, "Report unavailable");
    const [base] = await rows<{ status: string }>(
      tx,
      "SELECT status FROM demo_appointment_reviews WHERE id=? AND is_demo=TRUE FOR UPDATE",
      [ref.rid],
    );
    if (!base) fail(404, "Report review unavailable");
    const [v] = await rows<{ revision: number }>(
      tx,
      "SELECT revision FROM demo_review_revision_state WHERE review_id=? FOR UPDATE",
      [ref.rid],
    );
    const r = { status: base.status, revision: Number(v?.revision ?? 1) };
    const eligible =
      (
        await rows(
          tx,
          `SELECT r.id${reviewJoin}WHERE r.id=? AND r.is_demo=TRUE FOR SHARE`,
          [ref.rid],
        )
      ).length > 0;
    const [f] = await rows<{ status: string; revision: number }>(
      tx,
      "SELECT status,review_revision AS revision FROM demo_review_reports WHERE id=? FOR UPDATE",
      [fid],
    );
    if (!f || f.status !== "OPEN") fail(409, "Report already resolved");
    let result = "DISMISSED";
    if (b.action === "hide") {
      if (
        !eligible ||
        Number(f.revision) !== r.revision ||
        r.status !== "PUBLISHED"
      )
        result = "OBSOLETE";
      else {
        await execute(
          tx,
          "UPDATE demo_appointment_reviews SET status='REJECTED' WHERE id=?",
          [ref.rid],
        );
        result = "HIDDEN";
      }
    }
    await execute(
      tx,
      "UPDATE demo_review_reports SET status='RESOLVED',resolution=?,resolved_at=UTC_TIMESTAMP() WHERE id=?",
      [result, fid],
    );
    await audit(tx, u.id, "resolve_report", "demo_review_report", fid);
    return result;
  });
  send(res, { resolution }, "Synthetic feedback report resolved privately");
});
reviewTools.get("/admin/replies", async (req, res) => {
  const u = actor(req, "super_admin");
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const data = await rows(
      tx,
      `SELECT rr.review_id AS reviewId,rr.review_revision AS revision,rr.reply_version AS replyVersion,rr.reply_text AS replyText,rr.status,r.status AS reviewStatus${reviewJoin}JOIN demo_review_provider_replies rr ON rr.review_id=r.id AND rr.review_revision=${revSql} AND rr.author_id=dp.id WHERE r.is_demo=TRUE AND r.status='PUBLISHED' ORDER BY (rr.status='PENDING') DESC,rr.updated_at DESC,r.id DESC LIMIT 100`,
    );
    await audit(tx, u.id, "read", "demo_review_replies", 0);
    return data;
  });
  send(res, data);
});
reviewTools.patch("/admin/replies/:reviewId", async (req, res) => {
  const u = actor(req, "super_admin"),
    rid = id.parse(req.params.reviewId),
    b = z
      .object({
        revision,
        replyVersion: revision,
        status: z.enum(["PUBLISHED", "REJECTED"]),
        confirmedPlatformOnly: z.literal(true),
      })
      .strict()
      .parse(req.body);
  await transaction(async (tx) => {
    await active(tx, u);
    const r = await lockedReview(tx, rid);
    published(r);
    same(r, b.revision);
    const [rr] = await rows<{
      status: string;
      version: number;
      author: number;
    }>(
      tx,
      "SELECT status,reply_version AS version,author_id AS author FROM demo_review_provider_replies WHERE review_id=? AND review_revision=? FOR UPDATE",
      [rid, b.revision],
    );
    if (!rr || Number(rr.author) !== Number(r.providerId))
      fail(404, "Reply unavailable");
    if (rr.status !== "PENDING" || Number(rr.version) !== b.replyVersion)
      fail(409, "Reply changed or already reviewed");
    await execute(
      tx,
      "UPDATE demo_review_provider_replies SET status=? WHERE review_id=? AND review_revision=?",
      [b.status, rid, b.revision],
    );
    await audit(tx, u.id, "moderate_reply", "demo_appointment_review", rid);
  });
  send(res, null, "Independent synthetic reply moderation updated");
});

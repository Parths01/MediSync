import { enqueueDemoEvent } from "../messaging/demo-event-delivery.js";
import { validateStructuredArticle } from "./structured-article.js";
import { articleContentHash } from "./editorial-extended.js";
import { Router } from "express";
import { z } from "zod";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { fail, send } from "../http/errors.js";
import { id, text } from "../http/validation.js";
export const articles = Router(),
  adminArticles = Router(),
  reviews = Router(),
  adminReviews = Router(),
  emergency = Router();
const stamp = (a: string, c: string) =>
  `CONCAT(DATE_FORMAT(${a}.${c},'%Y-%m-%dT%H:%i:%s'),'Z')`;
function demo(u: User) {
  if (!config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "This educational feature requires an isolated demo account");
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND is_active=TRUE AND is_demo=TRUE FOR UPDATE",
        [u.id],
      )
    ).length
  )
    fail(403, "Demo account inactive");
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
const category = z.enum([
  "platform_help",
  "privacy",
  "account",
  "demo_workflow",
]);
const articleInput = z
  .object({
    title: z
      .string()
      .trim()
      .min(5)
      .max(160)
      .regex(/^demo\b/i, "Use a Demo platform-help title"),
    summary: text(300),
    body: text(5000).transform(validateStructuredArticle),
    category,
  })
  .strict();
const artProj = `a.id,a.title,a.summary,a.category,a.is_demo AS isDemo,${stamp("a", "published_at")} AS publishedAt`;
const artAdminProj = `${artProj},a.body,a.status,${stamp("a", "created_at")} AS createdAt,m.reviewed_hash AS reviewedContentHash,${stamp("m", "reviewed_at")} AS reviewedAt,m.review_method AS reviewMethod`;
// Plain user-authored platform-help text, never an article generated or represented as medical guidance.
articles.get("/", async (req, res) => {
  if (!config.ENABLE_DEMO_DATA) {
    send(res, []);
    return;
  }
  const cat =
    req.query.category === undefined
      ? undefined
      : category.parse(req.query.category);
  send(
    res,
    await rows(
      pool,
      `SELECT ${artProj} FROM demo_help_articles a WHERE a.is_demo=TRUE AND a.status='PUBLISHED'${cat ? " AND a.category=?" : ""} ORDER BY a.published_at DESC,a.id DESC LIMIT 100`,
      cat ? [cat] : [],
    ),
  );
});
articles.get("/:id", async (req, res) => {
  if (!config.ENABLE_DEMO_DATA) fail(404, "Article unavailable");
  const [a] = await rows(
    pool,
    `SELECT ${artProj},a.body FROM demo_help_articles a WHERE a.id=? AND a.is_demo=TRUE AND a.status='PUBLISHED'`,
    [id.parse(req.params.id)],
  );
  if (!a) fail(404, "Article unavailable");
  send(res, a);
});
adminArticles.use(requireAuth);
adminArticles.get("/", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const data = await transaction(async (tx) => {
    const data = await rows<
      {
        title: string;
        summary: string;
        body: string;
        category: string;
      } & Record<string, unknown>
    >(
      tx,
      `SELECT ${artAdminProj} FROM demo_help_articles a LEFT JOIN demo_article_review_metadata m ON m.article_id=a.id WHERE a.is_demo=TRUE ORDER BY a.id DESC LIMIT 100`,
    );
    await audit(tx, u, "read", "demo_editorial_queue", 0);
    return data.map((row) => ({
      ...row,
      contentHash: articleContentHash(row),
    }));
  });
  send(res, data);
});
adminArticles.post("/", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const b = articleInput.parse(req.body);
  const r = await transaction(async (tx) => {
    await active(tx, u);
    const r = await execute(
      tx,
      "INSERT INTO demo_help_articles(author_id,title,summary,body,category) VALUES(?,?,?,?,?)",
      [u.id, b.title, b.summary, b.body, b.category],
    );
    await audit(tx, u, "create", "demo_help_article", r.insertId);
    return r;
  });
  send(
    res,
    { id: r.insertId },
    "Demo platform-help draft saved, not published",
    201,
  );
});
adminArticles.patch("/:id", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const aid = id.parse(req.params.id),
    b = articleInput.parse(req.body);
  await transaction(async (tx) => {
    await active(tx, u);
    const [a] = await rows<{ status: string }>(
      tx,
      "SELECT status FROM demo_help_articles WHERE id=? AND is_demo=TRUE FOR UPDATE",
      [aid],
    );
    if (!a) fail(404, "Draft not found");
    if (a.status !== "DRAFT") fail(409, "Only draft articles can be edited");
    await execute(
      tx,
      "UPDATE demo_help_articles SET title=?,summary=?,body=?,category=? WHERE id=?",
      [b.title, b.summary, b.body, b.category, aid],
    );
    await execute(
      tx,
      "UPDATE demo_article_publication_schedules SET status='CANCELLED' WHERE article_id=? AND status='SCHEDULED'",
      [aid],
    );
    await audit(tx, u, "edit", "demo_help_article", aid);
  });
  send(res, null, "Demo editorial draft updated");
});
adminArticles.patch("/:id/status", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const aid = id.parse(req.params.id),
    b = z
      .object({
        status: z.enum(["PUBLISHED", "ARCHIVED"]),
        expectedContentHash: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .optional(),
      })
      .strict()
      .parse(req.body),
    next = b.status;
  if (next === "PUBLISHED" && !b.expectedContentHash)
    fail(400, "Review exact draft content before publishing");
  await transaction(async (tx) => {
    await active(tx, u);
    const [a] = await rows<{
      status: string;
      title: string;
      summary: string;
      body: string;
      category: string;
    }>(
      tx,
      "SELECT status,title,summary,body,category FROM demo_help_articles WHERE id=? AND is_demo=TRUE FOR UPDATE",
      [aid],
    );
    if (!a) fail(404, "Article not found");
    if (next === "PUBLISHED" && articleContentHash(a) !== b.expectedContentHash)
      fail(
        409,
        "Draft changed; review exact current content before publishing",
      );
    if (!(
      (a.status === "DRAFT" && ["PUBLISHED", "ARCHIVED"].includes(next)) ||
      (a.status === "PUBLISHED" && next === "ARCHIVED")
    ))
      fail(409, "Invalid article transition");
    await execute(
      tx,
      "UPDATE demo_help_articles SET status=?,published_at=CASE WHEN ?='PUBLISHED' THEN UTC_TIMESTAMP() ELSE published_at END WHERE id=?",
      [next, next, aid],
    );
    await execute(
      tx,
      "UPDATE demo_article_publication_schedules SET status='CANCELLED' WHERE article_id=? AND status='SCHEDULED'",
      [aid],
    );
    if (next === "PUBLISHED")
      await execute(
        tx,
        "INSERT INTO demo_article_review_metadata(article_id,reviewed_by,reviewed_hash,reviewed_at,review_method) VALUES(?,?,?,UTC_TIMESTAMP(),'MANUAL') ON DUPLICATE KEY UPDATE reviewed_by=VALUES(reviewed_by),reviewed_hash=VALUES(reviewed_hash),reviewed_at=VALUES(reviewed_at),review_method=VALUES(review_method)",
        [aid, u.id, b.expectedContentHash!],
      );
    await audit(tx, u, next.toLowerCase(), "demo_help_article", aid);
  });
  send(res, null, "Demo platform-help editorial status updated");
});
const reviewRevision =
  "COALESCE((SELECT v.revision FROM demo_review_revision_state v WHERE v.review_id=r.id),1)";
const reviewProj = `r.id,r.doctor_id AS doctorId,r.rating,r.comment,r.is_demo AS isDemo,${stamp("r", "created_at")} AS createdAt,${reviewRevision} AS revision,CASE WHEN r.status='PUBLISHED' THEN (SELECT rr.reply_text FROM demo_review_provider_replies rr WHERE rr.review_id=r.id AND rr.review_revision=${reviewRevision} AND rr.author_id=dp.id AND rr.status='PUBLISHED') ELSE NULL END AS providerReply`;
const publicReviewWhere =
  "r.status='PUBLISHED' AND r.is_demo=TRUE AND d.is_demo=TRUE AND p.is_demo=TRUE AND p.is_active=TRUE AND dp.is_demo=TRUE AND dp.is_active=TRUE AND a.status='COMPLETED'";
const reviewFrom =
  " FROM demo_appointment_reviews r JOIN doctors d ON d.id=r.doctor_id JOIN users p ON p.id=r.patient_id JOIN users dp ON dp.id=d.user_id JOIN appointments a ON a.id=r.appointment_id AND a.patient_id=r.patient_id JOIN appointment_slots sl ON sl.id=a.slot_id AND sl.doctor_id=r.doctor_id";
reviews.get("/", async (req, res) => {
  if (!config.ENABLE_DEMO_DATA) {
    send(res, []);
    return;
  }
  const doctorId =
    req.query.doctorId === undefined ? undefined : id.parse(req.query.doctorId);
  send(
    res,
    await rows(
      pool,
      `SELECT ${reviewProj}${reviewFrom} WHERE ${publicReviewWhere}${doctorId ? " AND r.doctor_id=?" : ""} ORDER BY r.id DESC LIMIT 100`,
      doctorId ? [doctorId] : [],
    ),
  );
});
reviews.get("/summary", async (req, res) => {
  if (!config.ENABLE_DEMO_DATA) {
    send(res, { count: 0, average: null });
    return;
  }
  const doctorId =
    req.query.doctorId === undefined ? undefined : id.parse(req.query.doctorId);
  const [r] = await rows<{ count: number; average: number | null }>(
    pool,
    `SELECT COUNT(*) AS count,AVG(r.rating) AS average${reviewFrom} WHERE ${publicReviewWhere}${doctorId ? " AND r.doctor_id=?" : ""}`,
    doctorId ? [doctorId] : [],
  );
  send(res, {
    count: Number(r?.count || 0),
    average: r?.average == null ? null : Number(Number(r.average).toFixed(2)),
  });
});
reviews.use(requireAuth);
const reviewPrivateProj = `${reviewProj},r.appointment_id AS appointmentId,r.status,dp.display_name AS doctorName`;
reviews.get("/mine", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  send(
    res,
    await rows(
      pool,
      `SELECT ${reviewPrivateProj}${reviewFrom} WHERE r.patient_id=? AND r.is_demo=TRUE ORDER BY r.id DESC LIMIT 100`,
      [u.id],
    ),
  );
});
reviews.post("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const b = z
    .object({
      appointmentId: id,
      rating: z.number().int().min(1).max(5),
      comment: text(500),
    })
    .strict()
    .parse(req.body);
  const r = await transaction(async (tx) => {
    await active(tx, u);
    const [a] = await rows<{ doctorId: number; status: string }>(
      tx,
      "SELECT d.id AS doctorId,a.status FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id JOIN users dp ON dp.id=d.user_id WHERE a.id=? AND a.patient_id=? AND d.is_demo=TRUE AND dp.is_demo=TRUE AND dp.is_active=TRUE FOR SHARE",
      [b.appointmentId, u.id],
    );
    if (!a) fail(404, "Demo appointment not found");
    if (a.status !== "COMPLETED")
      fail(409, "Only your completed synthetic appointment can be reviewed");
    const r = await execute(
      tx,
      "INSERT INTO demo_appointment_reviews(appointment_id,patient_id,doctor_id,rating,comment) VALUES(?,?,?,?,?)",
      [b.appointmentId, u.id, a.doctorId, b.rating, b.comment],
    );
    await audit(tx, u, "create", "demo_appointment_review", r.insertId);
    return r;
  });
  send(
    res,
    { id: r.insertId },
    "Synthetic workflow review awaiting moderation; not a genuine patient testimonial",
    201,
  );
});
reviews.patch("/:id/withdraw", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const rid = id.parse(req.params.id);
  await transaction(async (tx) => {
    await active(tx, u);
    const [r] = await rows<{ status: string }>(
      tx,
      "SELECT status FROM demo_appointment_reviews WHERE id=? AND patient_id=? AND is_demo=TRUE FOR UPDATE",
      [rid, u.id],
    );
    if (!r) fail(404, "Demo review not found");
    if (!["PENDING", "PUBLISHED"].includes(r.status))
      fail(409, "Review cannot be withdrawn from this state");
    await execute(
      tx,
      "UPDATE demo_appointment_reviews SET status='WITHDRAWN' WHERE id=?",
      [rid],
    );
    await audit(tx, u, "withdraw", "demo_appointment_review", rid);
  });
  send(res, null, "Synthetic review withdrawn");
});
adminReviews.use(requireAuth);
adminReviews.get("/", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const data = await transaction(async (tx) => {
    const data = await rows(
      tx,
      `SELECT ${reviewPrivateProj}${reviewFrom} WHERE r.is_demo=TRUE AND p.is_demo=TRUE AND d.is_demo=TRUE ORDER BY r.id DESC LIMIT 100`,
    );
    await audit(tx, u, "read", "demo_review_queue", 0);
    return data;
  });
  send(res, data);
});
adminReviews.patch("/:id/status", async (req, res) => {
  const u = current(req, "super_admin");
  demo(u);
  const rid = id.parse(req.params.id),
    b = z
      .object({
        status: z.enum(["PUBLISHED", "REJECTED"]),
        revision: z.number().int().min(1).max(1000).optional(),
      })
      .strict()
      .parse(req.body),
    next = b.status;
  await transaction(async (tx) => {
    await active(tx, u);
    const [r] = await rows<{ status: string }>(
      tx,
      "SELECT r.status FROM demo_appointment_reviews r JOIN users p ON p.id=r.patient_id JOIN appointments a ON a.id=r.appointment_id AND a.patient_id=r.patient_id JOIN appointment_slots sl ON sl.id=a.slot_id AND sl.doctor_id=r.doctor_id JOIN doctors d ON d.id=r.doctor_id JOIN users dp ON dp.id=d.user_id WHERE r.id=? AND r.is_demo=TRUE AND p.is_demo=TRUE AND p.is_active=TRUE AND d.is_demo=TRUE AND dp.is_demo=TRUE AND dp.is_active=TRUE AND a.status='COMPLETED' FOR UPDATE",
      [rid],
    );
    if (!r) fail(404, "Synthetic eligible review not found");
    if (r.status !== "PENDING")
      fail(409, "Review already moderated or withdrawn");
    const [rev] = await rows<{ revision: number }>(
      tx,
      "SELECT revision FROM demo_review_revision_state WHERE review_id=? FOR UPDATE",
      [rid],
    );
    if (Number(rev?.revision ?? 1) !== (b.revision ?? 1))
      fail(409, "Review revision changed; reload and review current text");
    await execute(
      tx,
      "UPDATE demo_appointment_reviews SET status=? WHERE id=?",
      [next, rid],
    );
    await audit(tx, u, next.toLowerCase(), "demo_appointment_review", rid);
  });
  send(res, null, "Synthetic review moderation updated");
});
emergency.get("/info", (_req, res) =>
  send(res, {
    country: "India",
    number: "112",
    officialSource:
      "https://www.mha.gov.in/emergency-response-support-system-erss/",
    warning:
      "For a real emergency in India, call 112. MediSync is not an emergency dispatch service.",
  }),
);
emergency.get("/training-centers", async (_req, res) =>
  send(
    res,
    config.ENABLE_DEMO_DATA
      ? await rows(
          pool,
          "SELECT id,name,city,is_demo AS isDemo FROM organizations WHERE type='ambulance' AND is_demo=TRUE ORDER BY name LIMIT 100",
        )
      : [],
  ),
);
emergency.use(requireAuth);
const exerciseProj = `e.id,o.name AS organizationName,e.scenario,e.status,${stamp("e", "created_at")} AS createdAt`;
emergency.get("/exercises", async (req, res) => {
  const u = current(req, "patient", "ambulance_operator");
  demo(u);
  const where =
    u.role === "patient"
      ? "e.patient_id=?"
      : "EXISTS(SELECT 1 FROM organization_members m WHERE m.organization_id=e.organization_id AND m.user_id=?)";
  send(
    res,
    await rows(
      pool,
      `SELECT ${exerciseProj} FROM demo_emergency_exercises e JOIN organizations o ON o.id=e.organization_id JOIN users p ON p.id=e.patient_id WHERE e.is_demo=TRUE AND o.type='ambulance' AND o.is_demo=TRUE AND p.is_demo=TRUE AND p.is_active=TRUE AND ${where} ORDER BY e.id DESC LIMIT 100`,
      [u.id],
    ),
  );
});
emergency.post("/exercises", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const b = z
    .object({
      organizationId: id,
      scenario: z.enum([
        "practice_navigation",
        "practice_contact",
        "practice_checklist",
      ]),
      trainingOnly: z.literal(true),
    })
    .strict()
    .parse(req.body);
  const r = await transaction(async (tx) => {
    await active(tx, u);
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM organizations WHERE id=? AND type='ambulance' AND is_demo=TRUE FOR SHARE",
          [b.organizationId],
        )
      ).length
    )
      fail(404, "Synthetic training center not found");
    const r = await execute(
      tx,
      "INSERT INTO demo_emergency_exercises(patient_id,organization_id,scenario) VALUES(?,?,?)",
      [u.id, b.organizationId, b.scenario],
    );
    await audit(tx, u, "create", "demo_emergency_exercise", r.insertId);
    await enqueueDemoEvent(
      tx,
      u.id,
      "EMERGENCY_EXERCISE",
      r.insertId + ":RECORDED",
    );
    return r;
  });
  send(
    res,
    { id: r.insertId },
    "Training exercise recorded only. NO alert, response or dispatch.",
    201,
  );
});
emergency.patch("/exercises/:id/status", async (req, res) => {
  const u = current(req, "patient", "ambulance_operator");
  demo(u);
  const rid = id.parse(req.params.id),
    next = z
      .object({ status: z.enum(["CANCELLED", "REVIEWED"]) })
      .strict()
      .parse(req.body).status;
  await transaction(async (tx) => {
    await active(tx, u);
    const [r] = await rows<{
      status: string;
      patientId: number;
      orgId: number;
    }>(
      tx,
      "SELECT e.status,e.patient_id AS patientId,e.organization_id AS orgId FROM demo_emergency_exercises e JOIN users p ON p.id=e.patient_id JOIN organizations o ON o.id=e.organization_id WHERE e.id=? AND e.is_demo=TRUE AND p.is_demo=TRUE AND p.is_active=TRUE AND o.type='ambulance' AND o.is_demo=TRUE FOR UPDATE",
      [rid],
    );
    if (!r) fail(404, "Training exercise not found");
    if (u.role === "patient") {
      if (Number(r.patientId) !== u.id)
        fail(404, "Training exercise not found");
      if (next !== "CANCELLED") fail(403, "Only scoped trainer may review");
    } else {
      if (
        !(
          await rows(
            tx,
            "SELECT user_id FROM organization_members WHERE user_id=? AND organization_id=? FOR SHARE",
            [u.id, r.orgId],
          )
        ).length
      )
        fail(404, "Training exercise not found");
      if (next !== "REVIEWED")
        fail(403, "Trainer may only mark educational review");
    }
    if (r.status !== "RECORDED") fail(409, "Training exercise closed");
    await execute(
      tx,
      "UPDATE demo_emergency_exercises SET status=? WHERE id=?",
      [next, rid],
    );
    await audit(tx, u, next.toLowerCase(), "demo_emergency_exercise", rid);
    await enqueueDemoEvent(
      tx,
      Number(r.patientId),
      "EMERGENCY_EXERCISE",
      rid + ":" + next,
    );
  });
  send(res, null, "Training log updated only. NO alert, response or dispatch.");
});

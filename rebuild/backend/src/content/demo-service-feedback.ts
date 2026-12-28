import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { pool, transaction, rows, execute, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
export const demoServiceFeedback = Router();
const kind = z.enum(["pharmacy", "lab", "hospital"]),
  comment = z.enum(["REQUEST_CLEAR", "STATUS_CLEAR", "WORKFLOW_CONFUSING"]),
  reply = z.enum(["THANK_YOU", "WORKFLOW_NOTED", "TRAINING_HELP_AVAILABLE"]),
  revision = z.number().int().min(1).max(100);
type Kind = z.infer<typeof kind>;
const fields = {
  pharmacy: {
    table: "pharmacy_requests",
    org: "pharmacy_id",
    link: "pharmacy_request_id",
    type: "pharmacy",
    role: "pharmacist",
    gate: "r.status='REVIEWED'",
    join: "",
  },
  lab: {
    table: "lab_requests",
    org: "lab_id",
    link: "lab_request_id",
    type: "laboratory",
    role: "lab_technician",
    gate: "r.status='REVIEWED' AND s.stage='COMPLETED'",
    join: " JOIN demo_lab_samples s ON s.request_id=r.id",
  },
  hospital: {
    table: "hospital_intake_requests",
    org: "hospital_id",
    link: "intake_id",
    type: "hospital",
    role: "hospital_admin",
    gate: "r.status='RELEASED'",
    join: "",
  },
} as const;
async function actor(tx: Sql, u: User) {
  if (!config.ENABLE_DEMO_DATA || config.NODE_ENV === "production" || !u.isDemo)
    fail(403, "Fictional workflow only");
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role=? AND is_active=TRUE AND is_demo=TRUE FOR UPDATE",
        [u.id, u.role],
      )
    ).length
  )
    fail(403, "Fictional account unavailable");
}
const eligibility =
  "(f.kind='pharmacy' AND EXISTS(SELECT 1 FROM pharmacy_requests r WHERE r.id=f.pharmacy_request_id AND r.patient_id=f.patient_id AND r.pharmacy_id=f.organization_id AND r.is_demo=TRUE AND r.status='REVIEWED') OR f.kind='lab' AND EXISTS(SELECT 1 FROM lab_requests r JOIN demo_lab_samples s ON s.request_id=r.id WHERE r.id=f.lab_request_id AND r.patient_id=f.patient_id AND r.lab_id=f.organization_id AND r.is_demo=TRUE AND r.status='REVIEWED' AND s.stage='COMPLETED') OR f.kind='hospital' AND EXISTS(SELECT 1 FROM hospital_intake_requests r WHERE r.id=f.intake_id AND r.patient_id=f.patient_id AND r.hospital_id=f.organization_id AND r.is_demo=TRUE AND r.status='RELEASED'))";
const base =
  " FROM demo_service_feedback f JOIN organizations o ON o.id=f.organization_id AND o.is_demo=TRUE JOIN users p ON p.id=f.patient_id AND p.is_demo=TRUE";
const publicProjection =
  "f.id,f.kind,f.organization_id AS organizationId,o.name AS organizationName,f.rating,f.comment,f.revision,CASE WHEN f.status='PUBLISHED' THEN (SELECT rr.comment FROM demo_service_feedback_replies rr JOIN users w ON w.id=rr.author_id AND w.is_demo=TRUE AND w.is_active=TRUE AND w.role=CASE f.kind WHEN 'pharmacy' THEN 'pharmacist' WHEN 'lab' THEN 'lab_technician' ELSE 'hospital_admin' END JOIN organization_members m ON m.user_id=w.id AND m.organization_id=f.organization_id WHERE rr.review_id=f.id AND rr.revision=f.revision AND rr.status='PUBLISHED') END AS providerReply";
const privateProjection =
  publicProjection +
  ",f.status,COALESCE(f.pharmacy_request_id,f.lab_request_id,f.intake_id) AS serviceId";
type Review = {
  id: number;
  kind: Kind;
  patientId: number;
  organizationId: number;
  status: string;
  revision: number;
};
async function locate(tx: Sql, rid: number) {
  const [r] = await rows<Review>(
    tx,
    "SELECT id,kind,patient_id AS patientId,organization_id AS organizationId,status,revision FROM demo_service_feedback WHERE id=? FOR UPDATE",
    [rid],
  );
  if (!r) fail(404, "Fictional feedback unavailable");
  return r;
}
async function eligible(tx: Sql, k: Kind, sid: number, uid: number) {
  const f = fields[k];
  const [r] = await rows<{ organizationId: number }>(
    tx,
    `SELECT r.${f.org} AS organizationId FROM ${f.table} r${f.join} JOIN organizations o ON o.id=r.${f.org} AND o.is_demo=TRUE AND o.type=? JOIN users p ON p.id=r.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE WHERE r.id=? AND r.patient_id=? AND r.is_demo=TRUE AND ${f.gate} FOR SHARE`,
    [f.type, sid, uid],
  );
  if (!r) fail(404, "Eligible fictional workflow unavailable");
  return r.organizationId;
}
async function isEligible(tx: Sql, r: Review) {
  const [x] = await rows(
    tx,
    "SELECT f.id" +
      base +
      " WHERE f.id=? AND p.is_active=TRUE AND " +
      eligibility +
      " FOR SHARE",
    [r.id],
  );
  if (!x) fail(409, "Fictional workflow no longer eligible");
}
async function scope(tx: Sql, u: User, r: Review) {
  if (
    u.role !== fields[r.kind].role ||
    !(
      await rows(
        tx,
        "SELECT m.organization_id FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.is_demo=TRUE AND o.type=? WHERE m.organization_id=? AND m.user_id=? FOR SHARE",
        [fields[r.kind].type, r.organizationId, u.id],
      )
    ).length
  )
    fail(404, "Fictional feedback unavailable");
}
async function audit(tx: Sql, u: User, action: string, rid: number) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?, 'demo_service_feedback',?)",
    [u.id, action, String(rid)],
  );
}
async function replyRows(tx: Sql, items: Record<string, unknown>[]) {
  for (const item of items) {
    const [r] = await rows(
      tx,
      "SELECT comment,status,revision FROM demo_service_feedback_replies WHERE review_id=? AND revision=?",
      [item.id, item.revision],
    );
    item.reply = r ?? null;
  }
  return items;
}
demoServiceFeedback.get("/public", async (_req, res) => {
  if (!config.ENABLE_DEMO_DATA || config.NODE_ENV === "production")
    return send(res, []);
  send(
    res,
    await rows(
      pool,
      "SELECT " +
        publicProjection +
        base +
        " WHERE f.status='PUBLISHED' AND p.is_active=TRUE AND " +
        eligibility +
        " ORDER BY f.id DESC LIMIT 100",
    ),
  );
});
demoServiceFeedback.use(requireAuth);
demoServiceFeedback.get("/", async (req, res) => {
  const u = current(req, "patient");
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const eligibleList = [];
      for (const [k, f] of Object.entries(fields)) {
        const items = await rows(
          tx,
          `SELECT '${k}' AS kind,r.id AS serviceId,o.id AS organizationId,o.name AS organizationName FROM ${f.table} r${f.join} JOIN organizations o ON o.id=r.${f.org} AND o.is_demo=TRUE AND o.type=? WHERE r.patient_id=? AND r.is_demo=TRUE AND ${f.gate} AND NOT EXISTS(SELECT 1 FROM demo_service_feedback f WHERE f.${f.link}=r.id) ORDER BY r.id DESC LIMIT 100`,
          [f.type, u.id],
        );
        eligibleList.push(...items);
      }
      return {
        eligible: eligibleList,
        reviews: await rows(
          tx,
          "SELECT " +
            privateProjection +
            base +
            " WHERE f.patient_id=? ORDER BY f.id DESC LIMIT 100",
          [u.id],
        ),
      };
    }),
  );
});
demoServiceFeedback.post("/", async (req, res) => {
  const u = current(req, "patient"),
    b = z
      .object({
        kind,
        serviceId: z.number().int().positive(),
        rating: z.number().int().min(1).max(5),
        comment,
        confirmedTraining: z.literal(true),
      })
      .strict()
      .parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const org = await eligible(tx, b.kind, b.serviceId, u.id),
        f = fields[b.kind];
      if (
        (
          await rows(
            tx,
            `SELECT id FROM demo_service_feedback WHERE ${f.link}=? FOR UPDATE`,
            [b.serviceId],
          )
        ).length
      )
        fail(409, "Feedback already exists");
      const r = await execute(
        tx,
        `INSERT INTO demo_service_feedback(kind,patient_id,organization_id,${f.link},rating,comment) VALUES(?,?,?,?,?,?)`,
        [b.kind, u.id, org, b.serviceId, b.rating, b.comment],
      );
      await audit(tx, u, "create", r.insertId);
      return { id: r.insertId, revision: 1, status: "PENDING" };
    }),
    "Fictional feedback saved for moderation",
    201,
  );
});
demoServiceFeedback.patch("/reviews/:id", async (req, res) => {
  const u = current(req, "patient"),
    rid = id.parse(req.params.id),
    b = z
      .object({
        rating: z.number().int().min(1).max(5),
        comment,
        expectedRevision: revision,
        confirmedTraining: z.literal(true),
      })
      .strict()
      .parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const r = await locate(tx, rid);
      if (r.patientId !== u.id) fail(404, "Fictional feedback unavailable");
      await isEligible(tx, r);
      if (
        r.revision !== b.expectedRevision ||
        r.revision >= 100 ||
        r.status === "WITHDRAWN"
      )
        fail(409, "Feedback revision changed or closed");
      await execute(
        tx,
        "UPDATE demo_service_feedback SET rating=?,comment=?,revision=revision+1,status='PENDING' WHERE id=?",
        [b.rating, b.comment, rid],
      );
      await audit(tx, u, "edit", rid);
      return { id: rid, revision: r.revision + 1, status: "PENDING" };
    }),
  );
});
demoServiceFeedback.post("/reviews/:id/withdraw", async (req, res) => {
  const u = current(req, "patient"),
    rid = id.parse(req.params.id),
    b = z.object({ expectedRevision: revision }).strict().parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const r = await locate(tx, rid);
      if (r.patientId !== u.id) fail(404, "Fictional feedback unavailable");
      if (r.revision !== b.expectedRevision || r.status === "WITHDRAWN")
        fail(409, "Feedback revision changed or closed");
      await execute(
        tx,
        "UPDATE demo_service_feedback SET status='WITHDRAWN' WHERE id=?",
        [rid],
      );
      await audit(tx, u, "withdraw", rid);
      return { withdrawn: true };
    }),
  );
});
demoServiceFeedback.post("/reviews/:id/report", async (req, res) => {
  const u = current(req),
    rid = id.parse(req.params.id),
    b = z
      .object({
        expectedRevision: revision,
        reason: z.enum(["INACCURATE", "UNSUITABLE"]),
      })
      .strict()
      .parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const r = await locate(tx, rid);
      await isEligible(tx, r);
      if (
        r.patientId === u.id ||
        r.status !== "PUBLISHED" ||
        r.revision !== b.expectedRevision
      )
        fail(409, "Published current feedback unavailable");
      if (
        (
          await rows(
            tx,
            "SELECT id FROM demo_service_feedback_reports WHERE review_id=? AND reporter_id=? AND revision=? FOR UPDATE",
            [rid, u.id, r.revision],
          )
        ).length
      )
        fail(409, "Report already submitted");
      const [count] = await rows<{ n: number }>(
        tx,
        "SELECT COUNT(*) AS n FROM demo_service_feedback_reports WHERE reporter_id=? AND created_at>=UTC_TIMESTAMP()-INTERVAL 1 DAY",
        [u.id],
      );
      if (Number(count?.n ?? 0) >= 20)
        fail(429, "Fictional report daily limit reached");
      const x = await execute(
        tx,
        "INSERT INTO demo_service_feedback_reports(review_id,reporter_id,revision,reason) VALUES(?,?,?,?)",
        [rid, u.id, r.revision, b.reason],
      );
      await audit(tx, u, "report", rid);
      return { id: x.insertId };
    }),
    "Fictional report submitted",
    201,
  );
});
demoServiceFeedback.get("/provider", async (req, res) => {
  const u = current(req, "pharmacist", "lab_technician", "hospital_admin");
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const k = (Object.keys(fields) as Kind[]).find(
        (k) => fields[k].role === u.role,
      )!;
      const result = await rows<Record<string, unknown>>(
        tx,
        "SELECT " +
          publicProjection +
          base +
          " WHERE f.kind=? AND f.status='PUBLISHED' AND p.is_active=TRUE AND " +
          eligibility +
          " AND EXISTS(SELECT 1 FROM organization_members m WHERE m.organization_id=f.organization_id AND m.user_id=?) ORDER BY f.id DESC LIMIT 100",
        [k, u.id],
      );
      return { reviews: await replyRows(tx, result) };
    }),
  );
});
demoServiceFeedback.post("/reviews/:id/reply", async (req, res) => {
  const u = current(req, "pharmacist", "lab_technician", "hospital_admin"),
    rid = id.parse(req.params.id),
    b = z
      .object({
        expectedRevision: revision,
        comment: reply,
        confirmedTraining: z.literal(true),
      })
      .strict()
      .parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const r = await locate(tx, rid);
      await scope(tx, u, r);
      await isEligible(tx, r);
      if (r.status !== "PUBLISHED" || r.revision !== b.expectedRevision)
        fail(409, "Current published feedback unavailable");
      if (
        (
          await rows(
            tx,
            "SELECT review_id FROM demo_service_feedback_replies WHERE review_id=? AND revision=? FOR UPDATE",
            [rid, r.revision],
          )
        ).length
      )
        fail(409, "A response already exists for this exact revision");
      await execute(
        tx,
        "INSERT INTO demo_service_feedback_replies(review_id,author_id,revision,comment) VALUES(?,?,?,?) ",
        [rid, u.id, r.revision, b.comment],
      );
      await audit(tx, u, "reply", rid);
      return { revision: r.revision, status: "PENDING" };
    }),
  );
});
demoServiceFeedback.get("/admin", async (req, res) => {
  const u = current(req, "super_admin");
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const reviews = await rows<Record<string, unknown>>(
        tx,
        "SELECT " +
          publicProjection +
          ",f.status" +
          base +
          " ORDER BY f.id DESC LIMIT 100",
      );
      const reports = await rows(
        tx,
        "SELECT id,review_id AS reviewId,revision,reason,status FROM demo_service_feedback_reports ORDER BY id DESC LIMIT 100",
      );
      return { reviews: await replyRows(tx, reviews), reports };
    }),
  );
});
demoServiceFeedback.patch("/admin/reviews/:id", async (req, res) => {
  const u = current(req, "super_admin"),
    rid = id.parse(req.params.id),
    b = z
      .object({
        expectedRevision: revision,
        status: z.enum(["PUBLISHED", "REJECTED"]),
      })
      .strict()
      .parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const r = await locate(tx, rid);
      await isEligible(tx, r);
      if (r.revision !== b.expectedRevision || r.status !== "PENDING")
        fail(409, "Current pending feedback unavailable");
      await execute(
        tx,
        "UPDATE demo_service_feedback SET status=? WHERE id=?",
        [b.status, rid],
      );
      await audit(tx, u, "moderate", rid);
      return { revision: r.revision, status: b.status };
    }),
  );
});
demoServiceFeedback.patch("/admin/reviews/:id/reply", async (req, res) => {
  const u = current(req, "super_admin"),
    rid = id.parse(req.params.id),
    b = z
      .object({
        expectedRevision: revision,
        status: z.enum(["PUBLISHED", "REJECTED"]),
      })
      .strict()
      .parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const r = await locate(tx, rid);
      await isEligible(tx, r);
      if (r.revision !== b.expectedRevision || r.status !== "PUBLISHED")
        fail(409, "Current published feedback unavailable");
      const result = await execute(
        tx,
        "UPDATE demo_service_feedback_replies rr JOIN users w ON w.id=rr.author_id AND w.is_demo=TRUE AND w.is_active=TRUE AND w.role=? JOIN organization_members m ON m.user_id=w.id AND m.organization_id=? SET rr.status=? WHERE rr.review_id=? AND rr.revision=? AND rr.status='PENDING'",
        [fields[r.kind].role, r.organizationId, b.status, rid, r.revision],
      );
      if (!result.affectedRows)
        fail(409, "Current scoped pending reply unavailable");
      await audit(tx, u, "moderate_reply", rid);
      return { revision: r.revision, status: b.status };
    }),
  );
});
demoServiceFeedback.patch("/admin/reports/:id", async (req, res) => {
  const u = current(req, "super_admin"),
    rid = id.parse(req.params.id),
    b = z
      .object({ action: z.enum(["dismiss", "hide"]) })
      .strict()
      .parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await actor(tx, u);
      const [report] = await rows<{
        reviewId: number;
        revision: number;
        status: string;
      }>(
        tx,
        "SELECT review_id AS reviewId,revision,status FROM demo_service_feedback_reports WHERE id=? FOR UPDATE",
        [rid],
      );
      if (!report || report.status !== "OPEN")
        fail(404, "Open fictional report unavailable");
      const r = await locate(tx, report.reviewId);
      const status =
        b.action === "dismiss"
          ? "DISMISSED"
          : r.revision !== report.revision || r.status !== "PUBLISHED"
            ? "OBSOLETE"
            : "HIDDEN";
      if (status === "HIDDEN")
        await execute(
          tx,
          "UPDATE demo_service_feedback SET status='REJECTED' WHERE id=?",
          [r.id],
        );
      await execute(
        tx,
        "UPDATE demo_service_feedback_reports SET status=? WHERE id=?",
        [status, rid],
      );
      await audit(tx, u, "moderate_report", r.id);
      return { status };
    }),
  );
});

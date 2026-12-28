import { enqueueDemoEvent } from "../messaging/demo-event-delivery.js";
import { Router } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { current, requireAuth, type AuthRequest, type User } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { send, fail } from "../http/errors.js";
import { date, id } from "../http/validation.js";
export const insurancePolicies = Router(),
  insuranceClaims = Router();
for (const r of [insurancePolicies, insuranceClaims]) r.use(requireAuth);
function actor(req: AuthRequest, patient = false) {
  const u = patient
    ? current(req, "patient")
    : current(req, "patient", "insurance_manager");
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic insurance tracking only");
  return u;
}
const today = (offset = 0) =>
  new Date(Date.now() + 5.5 * 3600000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
const dates = z.object({
  validFrom: date,
  validTo: date,
  renewalReminderDate: date,
});
type Dates = z.infer<typeof dates>;
function valid(b: Dates) {
  if (
    b.validFrom < today(-365) ||
    b.validTo > today(730) ||
    b.validFrom > b.validTo ||
    Date.parse(b.validTo) - Date.parse(b.validFrom) > 365 * 86400000 ||
    b.renewalReminderDate < b.validFrom ||
    b.renewalReminderDate > b.validTo
  )
    fail(
      400,
      "Choose a bounded fictional policy period and renewal reminder within it",
    );
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role=? AND is_active=TRUE AND is_demo=TRUE FOR UPDATE",
        [u.id, u.role],
      )
    ).length
  )
    fail(403, "Demo account unavailable");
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
const projection =
  "p.id,p.insurer_id AS insurerId,o.name AS insurerName,p.reference,DATE_FORMAT(p.valid_from,'%Y-%m-%d') AS validFrom,DATE_FORMAT(p.valid_to,'%Y-%m-%d') AS validTo,DATE_FORMAT(p.renewal_reminder_date,'%Y-%m-%d') AS renewalReminderDate,p.status,CASE WHEN p.valid_from>DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE)) THEN 'UPCOMING' WHEN p.valid_to<DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 330 MINUTE)) THEN 'EXPIRED' ELSE 'ACTIVE' END AS validity";
const from =
  " FROM demo_insurance_policies p JOIN organizations o ON o.id=p.insurer_id AND o.type='insurer' AND o.is_demo=TRUE";
async function policy(tx: Sql, u: User, pid: number, lock = false) {
  const [r] = await rows<{
    id: number;
    status: "TRACKING" | "ARCHIVED";
    validity: string;
    insurerId: number;
  }>(
    tx,
    "SELECT " +
      projection +
      from +
      " WHERE p.patient_id=? AND p.id=?" +
      (lock ? " FOR UPDATE" : ""),
    [u.id, pid],
  );
  if (!r) fail(404, "Synthetic policy not found");
  return r;
}
insurancePolicies.get("/", async (req, res) =>
  send(
    res,
    await rows(
      pool,
      "SELECT " +
        projection +
        from +
        " WHERE p.patient_id=? ORDER BY p.id DESC LIMIT 100",
      [actor(req, true).id],
    ),
  ),
);
insurancePolicies.post("/", async (req, res) => {
  const u = actor(req, true),
    b = dates.extend({ insurerId: id }).strict().parse(req.body);
  valid(b);
  const result = await transaction(async (tx) => {
    await active(tx, u);
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM organizations WHERE id=? AND type='insurer' AND is_demo=TRUE FOR SHARE",
          [b.insurerId],
        )
      ).length
    )
      fail(404, "Select a synthetic insurer");
    const r = await execute(
      tx,
      "INSERT INTO demo_insurance_policies(patient_id,insurer_id,reference,valid_from,valid_to,renewal_reminder_date) VALUES(?,?,?,?,?,?)",
      [
        u.id,
        b.insurerId,
        "DEMO-POLICY-" + randomBytes(12).toString("hex").toUpperCase(),
        b.validFrom,
        b.validTo,
        b.renewalReminderDate,
      ],
    );
    await audit(tx, u, "create", "demo_insurance_policy", r.insertId);
    return policy(tx, u, r.insertId);
  });
  send(res, result, "Local fictional policy tracking only; no coverage", 201);
});
async function noActive(tx: Sql, pid: number) {
  if (
    (
      await rows(
        tx,
        "SELECT id FROM demo_insurance_claims WHERE policy_id=? AND status IN ('REQUESTED','NEEDS_INFORMATION') FOR UPDATE",
        [pid],
      )
    ).length
  )
    fail(409, "Resolve or cancel the active training scenario first");
}
insurancePolicies.patch("/:id", async (req, res) => {
  const u = actor(req, true),
    pid = id.parse(req.params.id),
    b = dates.strict().parse(req.body);
  valid(b);
  const result = await transaction(async (tx) => {
    await active(tx, u);
    const r = await policy(tx, u, pid, true);
    if (r.status !== "TRACKING")
      fail(409, "Archived tracking cannot be changed");
    await noActive(tx, pid);
    await execute(
      tx,
      "UPDATE demo_insurance_policies SET valid_from=?,valid_to=?,renewal_reminder_date=? WHERE id=?",
      [b.validFrom, b.validTo, b.renewalReminderDate, pid],
    );
    await audit(tx, u, "edit", "demo_insurance_policy", pid);
    return policy(tx, u, pid);
  });
  send(res, result);
});
insurancePolicies.delete("/:id", async (req, res) => {
  const u = actor(req, true),
    pid = id.parse(req.params.id);
  await transaction(async (tx) => {
    await active(tx, u);
    await policy(tx, u, pid, true);
    await noActive(tx, pid);
    await execute(
      tx,
      "UPDATE demo_insurance_policies SET status='ARCHIVED' WHERE id=?",
      [pid],
    );
    await audit(tx, u, "archive", "demo_insurance_policy", pid);
  });
  send(res, { archived: true });
});
const claimProjection =
  "c.id,c.policy_id AS policyId,o.name AS insurerName,c.reference,c.scenario,c.status,CONCAT(DATE_FORMAT(c.created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt";
const claimFrom =
  " FROM demo_insurance_claims c JOIN demo_insurance_policies p ON p.id=c.policy_id JOIN organizations o ON o.id=p.insurer_id AND o.type='insurer' AND o.is_demo=TRUE JOIN users owner ON owner.id=p.patient_id AND owner.is_demo=TRUE AND owner.is_active=TRUE";
insuranceClaims.get("/", async (req, res) => {
  const u = actor(req);
  send(
    res,
    await rows(
      pool,
      "SELECT " +
        claimProjection +
        claimFrom +
        " WHERE " +
        (u.role === "patient"
          ? "p.patient_id=?"
          : "EXISTS(SELECT 1 FROM organization_members om WHERE om.organization_id=p.insurer_id AND om.user_id=?)") +
        " ORDER BY c.id DESC LIMIT 100",
      [u.id],
    ),
  );
});
insuranceClaims.post("/", async (req, res) => {
  const u = actor(req, true),
    b = z
      .object({
        policyId: id,
        scenario: z.enum([
          "document_check",
          "eligibility_exercise",
          "status_training",
        ]),
        confirmTraining: z.literal(true),
      })
      .strict()
      .parse(req.body);
  const result = await transaction(async (tx) => {
    await active(tx, u);
    const p = await policy(tx, u, b.policyId, true);
    if (p.status !== "TRACKING" || p.validity !== "ACTIVE")
      fail(409, "Current fictional tracking period required");
    await noActive(tx, p.id);
    const r = await execute(
      tx,
      "INSERT INTO demo_insurance_claims(policy_id,reference,scenario) VALUES(?,?,?)",
      [
        p.id,
        "DEMO-CLAIM-" + randomBytes(12).toString("hex").toUpperCase(),
        b.scenario,
      ],
    );
    await audit(tx, u, "create", "demo_insurance_claim", r.insertId);
    await enqueueDemoEvent(tx, u.id, "CLAIM_CREATED", String(r.insertId));
    const [out] = await rows(
      tx,
      "SELECT " + claimProjection + claimFrom + " WHERE c.id=?",
      [r.insertId],
    );
    return out;
  });
  send(
    res,
    result,
    "Synthetic administrative claim scenario only; no coverage or settlement",
    201,
  );
});
insuranceClaims.patch("/:id/status", async (req, res) => {
  const u = actor(req),
    rid = id.parse(req.params.id),
    b = z
      .object({
        status: z.enum(["REVIEWED", "NEEDS_INFORMATION", "CANCELLED"]),
      })
      .strict()
      .parse(req.body);
  const result = await transaction(async (tx) => {
    await active(tx, u);
    const [r] = await rows<{
      status: string;
      patientId: number;
      insurerId: number;
    }>(
      tx,
      "SELECT c.status,p.patient_id AS patientId,p.insurer_id AS insurerId" +
        claimFrom +
        " WHERE c.id=? FOR UPDATE",
      [rid],
    );
    if (!r) fail(404, "Synthetic scenario not found");
    if (u.role === "patient") {
      if (Number(r.patientId) !== u.id)
        fail(404, "Synthetic scenario not found");
      if (
        !["REQUESTED", "NEEDS_INFORMATION"].includes(r.status) ||
        b.status !== "CANCELLED"
      )
        fail(409, "Invalid owner transition");
    } else {
      if (
        !(
          await rows(
            tx,
            "SELECT user_id FROM organization_members WHERE organization_id=? AND user_id=? FOR SHARE",
            [r.insurerId, u.id],
          )
        ).length
      )
        fail(404, "Synthetic scenario not found");
      if (!(
        (r.status === "REQUESTED" &&
          ["REVIEWED", "NEEDS_INFORMATION"].includes(b.status)) ||
        (r.status === "NEEDS_INFORMATION" && b.status === "REVIEWED")
      ))
        fail(409, "Invalid reviewer transition");
    }
    await execute(tx, "UPDATE demo_insurance_claims SET status=? WHERE id=?", [
      b.status,
      rid,
    ]);
    await audit(tx, u, "transition", "demo_insurance_claim", rid);
    await enqueueDemoEvent(
      tx,
      Number(r.patientId),
      "CLAIM_STATUS",
      String(rid) + ":" + b.status,
    );
    const [out] = await rows(
      tx,
      "SELECT " + claimProjection + claimFrom + " WHERE c.id=?",
      [rid],
    );
    return out;
  });
  send(res, result, "Training status only; no real claim review or coverage");
});

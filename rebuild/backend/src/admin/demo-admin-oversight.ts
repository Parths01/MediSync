import { Router } from "express";
import { z } from "zod";
import { requireAuth, current, type AuthRequest } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { rows, execute, transaction, pool, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
import { listQuery, scopedPage } from "../http/scoped-pagination.js";
export const demoAdminOversight = Router();
demoAdminOversight.use(requireAuth);
const roles = [
  "patient",
  "doctor",
  "hospital_admin",
  "receptionist",
  "pharmacist",
  "lab_technician",
  "ambulance_operator",
  "insurance_manager",
  "support_executive",
  "super_admin",
] as const;
const types = [
  "hospital",
  "pharmacy",
  "laboratory",
  "ambulance",
  "insurer",
] as const;
const compatible: Record<string, readonly string[]> = {
  hospital: ["doctor", "hospital_admin", "receptionist"],
  pharmacy: ["pharmacist"],
  laboratory: ["lab_technician"],
  ambulance: ["ambulance_operator"],
  insurer: ["insurance_manager"],
};
const paging = {
  q: z
    .string()
    .trim()
    .max(30)
    .regex(/^[a-z0-9_]*$/i)
    .default(""),
  page: z.coerce.number().int().min(1).max(100).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(25),
};
const actionFields = {
  expectedRevision: z.number().int().min(0).max(1000),
  reason: z.enum(["TRAINING_REVIEW", "ACCOUNT_ACCESS", "OPERATOR_CORRECTION"]),
  confirmedTraining: z.literal(true),
};
function admin(req: AuthRequest) {
  const u = current(req, "super_admin");
  if (!u.isDemo || !config.ENABLE_DEMO_DATA || config.NODE_ENV === "production")
    fail(403, "Synthetic administration required");
  return u;
}
async function lockAdmin(tx: Sql, actor: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='super_admin' AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
        [actor],
      )
    ).length
  )
    fail(403, "Synthetic administrator unavailable");
}
type Account = { id: number; role: string; active: number };
async function lockAccount(tx: Sql, uid: number) {
  const [u] = await rows<Account>(
    tx,
    "SELECT id,role,is_active AS active FROM users WHERE id=? AND is_demo=TRUE FOR UPDATE",
    [uid],
  );
  if (!u) fail(404, "Synthetic account not found");
  return u;
}
async function lockOrganization(tx: Sql, org: number) {
  const [o] = await rows<{ id: number; type: string }>(
    tx,
    "SELECT id,type FROM organizations WHERE id=? AND is_demo=TRUE FOR UPDATE",
    [org],
  );
  if (!o) fail(404, "Synthetic organization not found");
  return o;
}
type Event = { revision: number; action: string };
async function accountEvent(tx: Sql, uid: number) {
  return (
    await rows<Event>(
      tx,
      "SELECT revision,action FROM demo_admin_account_events WHERE user_id=? ORDER BY revision DESC LIMIT 1 FOR UPDATE",
      [uid],
    )
  )[0];
}
async function orgEvent(tx: Sql, org: number) {
  return (
    await rows<Event>(
      tx,
      "SELECT revision,action FROM demo_admin_organization_events WHERE organization_id=? ORDER BY revision DESC LIMIT 1 FOR UPDATE",
      [org],
    )
  )[0];
}
function nextRevision(e: Event | undefined, expected: number) {
  const n = Number(e?.revision ?? 0);
  if (n !== expected || n >= 1000)
    fail(409, "Stale or exhausted training revision");
  return n + 1;
}
async function audit(
  tx: Sql,
  actor: number,
  action: string,
  entity: string,
  ref: number,
) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,?,?)",
    [actor, action, entity, String(ref)],
  );
}
type Block = [string, number[]];
async function rejectAny(tx: Sql, checks: Block[], message: string) {
  for (const [query, args] of checks)
    if ((await rows(tx, query + " LIMIT 1 FOR UPDATE", args)).length)
      fail(409, message);
}
function accountBlocks(uid: number): Block[] {
  return [
    [
      "SELECT p.doctor_id FROM demo_provider_training_profiles p JOIN doctors d ON d.id=p.doctor_id WHERE d.user_id=? AND p.review_status='PENDING'",
      [uid],
    ],
    [
      "SELECT c.id FROM consent_records c JOIN users p ON p.id=c.patient_id JOIN users g ON g.id=c.grantee_id WHERE (c.patient_id=? OR c.grantee_id=?) AND (p.is_demo=FALSE OR g.is_demo=FALSE) AND c.revoked_at IS NULL",
      [uid, uid],
    ],

    ["SELECT organization_id FROM organization_members WHERE user_id=?", [uid]],
    [
      "SELECT a.id FROM appointments a JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors d ON d.id=s.doctor_id WHERE (a.patient_id=? OR d.user_id=?) AND a.active_slot IS NOT NULL",
      [uid, uid],
    ],
    [
      "SELECT p.id FROM demo_provider_coordination_plans p JOIN appointments a ON a.id=p.source_appointment_id JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors ds ON ds.id=s.doctor_id JOIN doctors dt ON dt.id=p.target_doctor_id WHERE p.status='PROPOSED' AND (a.patient_id=? OR ds.user_id=? OR dt.user_id=?)",
      [uid, uid, uid],
    ],
    [
      "SELECT w.id FROM demo_appointment_waitlist w JOIN doctors d ON d.id=w.doctor_id WHERE (w.patient_id=? OR d.user_id=?) AND w.status IN ('WAITING','REVIEWED')",
      [uid, uid],
    ],
    [
      "SELECT a.id FROM demo_appointment_queue q JOIN appointments a ON a.id=q.appointment_id JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors d ON d.id=s.doctor_id WHERE (a.patient_id=? OR d.user_id=?) AND q.status IN ('WAITING','CALLED')",
      [uid, uid],
    ],
    [
      "SELECT a.id FROM demo_family_bookings b JOIN family_profiles f ON f.id=b.family_id JOIN appointments a ON a.id=b.appointment_id WHERE f.owner_id=? AND a.active_slot IS NOT NULL",
      [uid],
    ],
    [
      "SELECT m.id FROM demo_family_schedule_markers m JOIN family_profiles f ON f.id=m.family_id WHERE (f.owner_id=? OR m.created_by=?) AND m.status='PLANNED'",
      [uid, uid],
    ],
    ...[
      "pharmacy_requests",
      "insurance_requests",
      "lab_requests",
      "demo_lab_package_bookings",
    ].map(
      (t) =>
        [
          `SELECT id FROM ${t} WHERE patient_id=? AND status='REQUESTED'`,
          [uid],
        ] as Block,
    ),
    [
      "SELECT id FROM organization_applications WHERE applicant_id=? AND status='REQUESTED'",
      [uid],
    ],
    ["SELECT id FROM demo_hospital_journeys WHERE active_patient=?", [uid]],
    [
      "SELECT id FROM hospital_intake_requests WHERE patient_id=? AND status IN ('REQUESTED','RESERVED')",
      [uid],
    ],
    [
      "SELECT c.id FROM demo_insurance_claims c JOIN demo_insurance_policies p ON p.id=c.policy_id WHERE p.patient_id=? AND c.status IN ('REQUESTED','NEEDS_INFORMATION')",
      [uid],
    ],
    [
      "SELECT s.request_id FROM demo_lab_samples s JOIN lab_requests r ON r.id=s.request_id LEFT JOIN demo_lab_sample_assignments a ON a.request_id=s.request_id WHERE (r.patient_id=? OR a.assigned_technician_id=?) AND s.stage IN ('REGISTERED','RECEIVED','PROCESSING')",
      [uid, uid],
    ],
    [
      "SELECT t.id FROM support_tickets t LEFT JOIN support_demo_scope sc ON sc.ticket_id=t.id AND sc.is_demo=TRUE LEFT JOIN demo_support_ticket_operations op ON op.ticket_id=t.id WHERE ((t.user_id=? AND sc.ticket_id IS NOT NULL) OR op.assigned_worker_id=?) AND t.status IN ('OPEN','IN_PROGRESS')",
      [uid, uid],
    ],
    [
      "SELECT id FROM demo_training_invoices WHERE patient_id=? AND status='PENDING'",
      [uid],
    ],
    [
      "SELECT id FROM demo_emergency_exercises WHERE patient_id=? AND status='RECORDED'",
      [uid],
    ],
  ];
}
async function revoke(tx: Sql, uid: number) {
  for (const [sql, args] of [
    [
      "UPDATE sessions SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE user_id=?",
      [uid],
    ],
    [
      "UPDATE account_action_tokens SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE user_id=? AND consumed_at IS NULL",
      [uid],
    ],
    [
      "UPDATE passport_shares SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE patient_id=?",
      [uid],
    ],
    [
      "UPDATE consent_records SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE patient_id=? OR grantee_id=?",
      [uid, uid],
    ],
    [
      "UPDATE demo_family_grants g JOIN family_profiles f ON f.id=g.family_id SET g.revoked_at=COALESCE(g.revoked_at,UTC_TIMESTAMP()) WHERE f.owner_id=? OR g.delegate_id=?",
      [uid, uid],
    ],
    [
      "DELETE sc FROM support_demo_scope sc JOIN support_tickets t ON t.id=sc.ticket_id WHERE t.user_id=?",
      [uid],
    ],
    [
      "UPDATE demo_support_ticket_operations SET assigned_worker_id=NULL WHERE assigned_worker_id=?",
      [uid],
    ],
    [
      "UPDATE demo_checkin_tokens t JOIN appointments a ON a.id=t.appointment_id JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors d ON d.id=s.doctor_id SET t.revoked_at=COALESCE(t.revoked_at,UTC_TIMESTAMP()) WHERE (a.patient_id=? OR d.user_id=?) AND t.consumed_at IS NULL",
      [uid, uid],
    ],
    [
      "UPDATE demo_event_delivery_preferences SET enabled=FALSE,automatic_enabled=FALSE,appointment_reminders_enabled=FALSE WHERE user_id=?",
      [uid],
    ],
    [
      "DELETE FROM demo_provider_availability_subscriptions WHERE patient_id=?",
      [uid],
    ],
    [
      "UPDATE demo_event_outbox SET status='CANCELLED' WHERE user_id=? AND status IN ('PENDING','RETRY')",
      [uid],
    ],
    [
      "UPDATE demo_realtime_notification_preferences SET enabled=FALSE WHERE user_id=?",
      [uid],
    ],
    [
      "UPDATE demo_notification_delivery_preferences SET reminder_delivery=FALSE WHERE user_id=?",
      [uid],
    ],
    [
      "UPDATE demo_newsletter_preferences SET subscribed=FALSE,unsubscribed_at=UTC_TIMESTAMP() WHERE user_id=? AND subscribed=TRUE",
      [uid],
    ],
    ["DELETE FROM demo_public_search_recents WHERE user_id=?", [uid]],
  ] satisfies Block[])
    await execute(tx, sql, args);
}
const pageCore =
  "x.id,x.title,x.status,CONCAT(DATE_FORMAT(x.observedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS observedAt";
demoAdminOversight.get("/accounts/page", async (req, res) => {
  const u = admin(req);
  const q = listQuery
    .extend({ role: z.enum(roles).optional() })
    .strict()
    .parse(req.query);
  if (q.status && !["all", "ACTIVE", "INACTIVE"].includes(q.status))
    fail(400, "Unsupported list status");
  const data = await transaction(async (tx) => {
    await lockAdmin(tx, u.id);
    const args: unknown[] = [];
    let source =
      "SELECT u.id,CONCAT(u.role,' #',u.id) AS title,IF(u.is_active,'ACTIVE','INACTIVE') AS status,u.role,u.is_active AS active,u.created_at AS observedAt,COALESCE((SELECT MAX(e.revision) FROM demo_admin_account_events e WHERE e.user_id=u.id),0) AS revision,(SELECT COUNT(*) FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.is_demo=TRUE WHERE m.user_id=u.id) AS membershipCount FROM users u WHERE u.is_demo=TRUE";
    if (q.role) {
      source += " AND u.role=?";
      args.push(q.role);
    }
    return scopedPage<{
      id: number;
      title: string;
      status: string;
      role: string;
      active: number;
      observedAt: string;
      revision: number;
      membershipCount: number;
    }>(
      tx,
      source,
      args,
      q,
      pageCore + ",x.role,x.active,x.revision,x.membershipCount",
    );
  });
  send(res, {
    ...data,
    items: data.items.map((x) => ({
      ...x,
      id: Number(x.id),
      active: Boolean(x.active),
      revision: Number(x.revision),
      membershipCount: Number(x.membershipCount),
    })),
  });
});
demoAdminOversight.get("/organizations/page", async (req, res) => {
  const u = admin(req);
  const q = listQuery
    .extend({ type: z.enum(types).optional() })
    .strict()
    .parse(req.query);
  if (
    q.status &&
    !["all", "NOT_REVIEWED", "REVIEWED", "NEEDS_CHANGES"].includes(q.status)
  )
    fail(400, "Unsupported list status");
  const data = await transaction(async (tx) => {
    await lockAdmin(tx, u.id);
    const args: unknown[] = [];
    let source =
      "SELECT o.id,CONCAT(o.type,' #',o.id) AS title,o.type,o.verified,o.created_at AS observedAt,COALESCE((SELECT MAX(e.revision) FROM demo_admin_organization_events e WHERE e.organization_id=o.id),0) AS revision,COALESCE((SELECT e.action FROM demo_admin_organization_events e WHERE e.organization_id=o.id AND e.action IN ('REVIEWED','NEEDS_CHANGES') ORDER BY e.revision DESC LIMIT 1),'NOT_REVIEWED') AS status,(SELECT COUNT(*) FROM organization_members m JOIN users u ON u.id=m.user_id AND u.is_demo=TRUE WHERE m.organization_id=o.id) AS membershipCount FROM organizations o WHERE o.is_demo=TRUE";
    if (q.type) {
      source += " AND o.type=?";
      args.push(q.type);
    }
    return scopedPage<{
      id: number;
      title: string;
      status: string;
      type: string;
      verified: number;
      observedAt: string;
      revision: number;
      membershipCount: number;
      reviewStatus: string;
    }>(
      tx,
      source,
      args,
      q,
      pageCore +
        ",x.type,x.verified,x.revision,x.status AS reviewStatus,x.membershipCount",
    );
  });
  send(res, {
    ...data,
    items: data.items.map((x) => ({
      ...x,
      id: Number(x.id),
      verified: Boolean(x.verified),
      revision: Number(x.revision),
      membershipCount: Number(x.membershipCount),
    })),
  });
});
demoAdminOversight.get("/accounts", async (req, res) => {
  admin(req);
  const q = z
    .object({
      ...paging,
      role: z.enum(["all", ...roles]).default("all"),
      state: z.enum(["all", "active", "inactive"]).default("all"),
    })
    .strict()
    .parse(req.query);
  const data = await rows<
    Account & { revision: number; membershipCount: number }
  >(
    pool,
    "SELECT u.id,u.role,u.is_active AS active,COALESCE((SELECT MAX(e.revision) FROM demo_admin_account_events e WHERE e.user_id=u.id),0) AS revision,(SELECT COUNT(*) FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.is_demo=TRUE WHERE m.user_id=u.id) AS membershipCount FROM users u WHERE u.is_demo=TRUE AND (?='all' OR u.role=?) AND (?='all' OR u.is_active=(?='active')) AND (?='' OR CAST(u.id AS CHAR)=? OR LOCATE(LOWER(?),u.role)>0) ORDER BY u.id LIMIT ? OFFSET ?",
    [
      q.role,
      q.role,
      q.state,
      q.state,
      q.q,
      q.q,
      q.q,
      q.limit + 1,
      (q.page - 1) * q.limit,
    ],
  );
  send(res, {
    items: data.slice(0, q.limit).map((x) => ({
      ...x,
      id: Number(x.id),
      active: Boolean(x.active),
      revision: Number(x.revision),
      membershipCount: Number(x.membershipCount),
    })),
    page: q.page,
    limit: q.limit,
    hasMore: data.length > q.limit,
  });
});
demoAdminOversight.patch("/accounts/:id/status", async (req, res) => {
  const u = admin(req),
    uid = id.parse(req.params.id),
    b = z
      .object({ ...actionFields, active: z.boolean() })
      .strict()
      .parse(req.body);
  const revision = await transaction(async (tx) => {
    await lockAdmin(tx, u.id);
    const target = await lockAccount(tx, uid);
    if (target.role === "super_admin")
      fail(403, "Administrator accounts immutable");
    const previous = await accountEvent(tx, uid),
      rev = nextRevision(previous, b.expectedRevision);
    if (
      Boolean(target.active) === b.active ||
      (b.active && previous?.action !== "SUSPENDED")
    )
      fail(409, "Invalid supervised training status transition");
    if (!b.active) {
      await rejectAny(
        tx,
        accountBlocks(uid),
        "Resolve active or linked workflows before suspension",
      );
      await revoke(tx, uid);
    }
    await execute(tx, "UPDATE users SET is_active=? WHERE id=?", [
      b.active,
      uid,
    ]);
    const action = b.active ? "REACTIVATED" : "SUSPENDED";
    await execute(
      tx,
      "INSERT INTO demo_admin_account_events(user_id,revision,actor_id,action,reason) VALUES(?,?,?,?,?)",
      [uid, rev, u.id, action, b.reason],
    );
    await audit(tx, u.id, action.toLowerCase(), "demo_admin_account", uid);
    return rev;
  });
  send(
    res,
    { revision },
    "Synthetic account status changed; previous grants and sessions not restored",
  );
});
demoAdminOversight.get("/accounts/:id/history", async (req, res) => {
  admin(req);
  const uid = id.parse(req.params.id);
  send(
    res,
    await transaction(async (tx) => {
      await lockAccount(tx, uid);
      return rows(
        tx,
        "SELECT revision,action,reason,actor_id AS actorId,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt FROM demo_admin_account_events WHERE user_id=? ORDER BY revision DESC LIMIT 1000",
        [uid],
      );
    }),
  );
});
demoAdminOversight.get("/organizations", async (req, res) => {
  admin(req);
  const q = z
    .object({ ...paging, type: z.enum(["all", ...types]).default("all") })
    .strict()
    .parse(req.query);
  const data = await rows<{
    id: number;
    type: string;
    verified: number;
    revision: number;
    reviewStatus: string;
    membershipCount: number;
  }>(
    pool,
    "SELECT o.id,o.type,o.verified,COALESCE((SELECT MAX(e.revision) FROM demo_admin_organization_events e WHERE e.organization_id=o.id),0) AS revision,COALESCE((SELECT e.action FROM demo_admin_organization_events e WHERE e.organization_id=o.id AND e.action IN ('REVIEWED','NEEDS_CHANGES') ORDER BY e.revision DESC LIMIT 1),'NOT_REVIEWED') AS reviewStatus,(SELECT COUNT(*) FROM organization_members m JOIN users u ON u.id=m.user_id AND u.is_demo=TRUE WHERE m.organization_id=o.id) AS membershipCount FROM organizations o WHERE o.is_demo=TRUE AND (?='all' OR o.type=?) AND (?='' OR CAST(o.id AS CHAR)=? OR LOCATE(LOWER(?),o.type)>0) ORDER BY o.id LIMIT ? OFFSET ?",
    [q.type, q.type, q.q, q.q, q.q, q.limit + 1, (q.page - 1) * q.limit],
  );
  send(res, {
    items: data.slice(0, q.limit).map((x) => ({
      ...x,
      id: Number(x.id),
      verified: Boolean(x.verified),
      revision: Number(x.revision),
      membershipCount: Number(x.membershipCount),
    })),
    page: q.page,
    limit: q.limit,
    hasMore: data.length > q.limit,
  });
});
demoAdminOversight.get("/organizations/:id/members", async (req, res) => {
  admin(req);
  const org = id.parse(req.params.id);
  const data = await transaction(async (tx) => {
    await lockOrganization(tx, org);
    const members = await rows<Account>(
      tx,
      "SELECT u.id,u.role,u.is_active AS active FROM organization_members m JOIN users u ON u.id=m.user_id AND u.is_demo=TRUE WHERE m.organization_id=? ORDER BY u.id LIMIT 201",
      [org],
    );
    if (members.length > 200) fail(413, "Member list exceeds training bound");
    return members.map((x) => ({
      ...x,
      id: Number(x.id),
      active: Boolean(x.active),
    }));
  });
  send(res, data);
});
function organizationBlocks(org: number, uid: number): Block[] {
  return [
    [
      "SELECT id FROM doctors WHERE organization_id=? AND user_id=?",
      [org, uid],
    ],
    [
      "SELECT p.id FROM demo_provider_coordination_plans p JOIN appointments a ON a.id=p.source_appointment_id JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors ds ON ds.id=s.doctor_id JOIN doctors dt ON dt.id=p.target_doctor_id WHERE p.status='PROPOSED' AND (ds.organization_id=? OR dt.organization_id=?)",
      [org, org],
    ],

    [
      "SELECT id FROM demo_hospital_shifts WHERE hospital_id=? AND staff_id=?",
      [org, uid],
    ],
    [
      "SELECT staff_id FROM demo_hospital_staff_assignments WHERE hospital_id=? AND staff_id=?",
      [org, uid],
    ],
    [
      "SELECT a.id FROM appointments a JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors d ON d.id=s.doctor_id WHERE d.organization_id=? AND a.active_slot IS NOT NULL",
      [org],
    ],
    [
      "SELECT w.id FROM demo_appointment_waitlist w JOIN doctors d ON d.id=w.doctor_id WHERE d.organization_id=? AND w.status IN ('WAITING','REVIEWED')",
      [org],
    ],
    [
      "SELECT id FROM demo_hospital_journeys WHERE hospital_id=? AND active_patient IS NOT NULL",
      [org],
    ],
    [
      "SELECT id FROM hospital_intake_requests WHERE hospital_id=? AND status IN ('REQUESTED','RESERVED')",
      [org],
    ],
    [
      "SELECT id FROM pharmacy_requests WHERE pharmacy_id=? AND status='REQUESTED'",
      [org],
    ],
    [
      "SELECT id FROM lab_requests WHERE lab_id=? AND status='REQUESTED'",
      [org],
    ],
    [
      "SELECT s.request_id FROM demo_lab_samples s JOIN lab_requests r ON r.id=s.request_id WHERE r.lab_id=? AND s.stage IN ('REGISTERED','RECEIVED','PROCESSING')",
      [org],
    ],
    [
      "SELECT id FROM demo_lab_package_bookings WHERE lab_id=? AND status='REQUESTED'",
      [org],
    ],
    [
      "SELECT id FROM insurance_requests WHERE insurer_id=? AND status='REQUESTED'",
      [org],
    ],
    [
      "SELECT c.id FROM demo_insurance_claims c JOIN demo_insurance_policies p ON p.id=c.policy_id WHERE p.insurer_id=? AND c.status IN ('REQUESTED','NEEDS_INFORMATION')",
      [org],
    ],
    [
      "SELECT id FROM demo_pharmacy_purchases WHERE organization_id=? AND status='REQUESTED'",
      [org],
    ],
    [
      "SELECT id FROM demo_emergency_exercises WHERE organization_id=? AND status='RECORDED'",
      [org],
    ],
    [
      "SELECT s.id FROM demo_hospital_training_room_sessions s JOIN demo_hospital_training_rooms r ON r.id=s.room_id JOIN demo_hospital_branches b ON b.id=r.branch_id WHERE b.hospital_id=? AND s.status='PLANNED'",
      [org],
    ],
    [
      "SELECT m.id FROM demo_hospital_maintenance m JOIN demo_hospital_equipment e ON e.id=m.equipment_id WHERE e.hospital_id=? AND m.status='PLANNED'",
      [org],
    ],
  ];
}
demoAdminOversight.patch(
  "/organizations/:id/members/:userId",
  async (req, res) => {
    const u = admin(req),
      org = id.parse(req.params.id),
      uid = id.parse(req.params.userId),
      b = z
        .object({ ...actionFields, member: z.boolean() })
        .strict()
        .parse(req.body);
    const revision = await transaction(async (tx) => {
      await lockAdmin(tx, u.id);
      const target = await lockAccount(tx, uid),
        o = await lockOrganization(tx, org);
      if (!target.active || !compatible[o.type]?.includes(target.role))
        fail(409, "Existing active compatible synthetic role required");
      const rev = nextRevision(await orgEvent(tx, org), b.expectedRevision);
      const existing =
        (
          await rows(
            tx,
            "SELECT user_id FROM organization_members WHERE organization_id=? AND user_id=? FOR UPDATE",
            [org, uid],
          )
        ).length > 0;
      if (existing === b.member) fail(409, "Membership unchanged");
      if (b.member) {
        const members = await rows(
          tx,
          "SELECT user_id FROM organization_members WHERE organization_id=? LIMIT 200 FOR UPDATE",
          [org],
        );
        if (members.length >= 200) fail(409, "Membership bound reached");
        await execute(
          tx,
          "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
          [org, uid],
        );
      } else {
        await rejectAny(
          tx,
          organizationBlocks(org, uid),
          "Resolve linked history or active organization workflows before removal",
        );
        const roster = await rows<{ role: string }>(
          tx,
          "SELECT u.role FROM organization_members m JOIN users u ON u.id=m.user_id WHERE m.organization_id=? AND u.id<>? AND u.is_demo=TRUE AND u.is_active=TRUE FOR UPDATE",
          [org, uid],
        );
        if (!roster.some((x) => x.role === target.role))
          fail(409, "Retain another active synthetic member of this role");
        await execute(
          tx,
          "DELETE FROM organization_members WHERE organization_id=? AND user_id=?",
          [org, uid],
        );
        await execute(
          tx,
          "UPDATE sessions SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE user_id=?",
          [uid],
        );
      }
      const action = b.member ? "MEMBER_ADDED" : "MEMBER_REMOVED";
      await execute(
        tx,
        "INSERT INTO demo_admin_organization_events(organization_id,revision,actor_id,member_id,action,reason) VALUES(?,?,?,?,?,?)",
        [org, rev, u.id, uid, action, b.reason],
      );
      await audit(
        tx,
        u.id,
        action.toLowerCase(),
        "demo_admin_organization",
        org,
      );
      return rev;
    });
    send(
      res,
      { revision },
      "Synthetic membership changed, global role unchanged",
    );
  },
);
demoAdminOversight.patch("/organizations/:id/review", async (req, res) => {
  const u = admin(req),
    org = id.parse(req.params.id),
    b = z
      .object({
        ...actionFields,
        reviewStatus: z.enum(["REVIEWED", "NEEDS_CHANGES"]),
      })
      .strict()
      .parse(req.body);
  const revision = await transaction(async (tx) => {
    await lockAdmin(tx, u.id);
    await lockOrganization(tx, org);
    const rev = nextRevision(await orgEvent(tx, org), b.expectedRevision);
    await execute(
      tx,
      "INSERT INTO demo_admin_organization_events(organization_id,revision,actor_id,action,reason) VALUES(?,?,?,?,?)",
      [org, rev, u.id, b.reviewStatus, b.reason],
    );
    await audit(tx, u.id, "training_review", "demo_admin_organization", org);
    return rev;
  });
  send(
    res,
    { revision },
    "Training review recorded; actual verification unchanged",
  );
});
demoAdminOversight.get("/organizations/:id/history", async (req, res) => {
  admin(req);
  const org = id.parse(req.params.id);
  send(
    res,
    await transaction(async (tx) => {
      await lockOrganization(tx, org);
      return rows(
        tx,
        "SELECT revision,action,reason,actor_id AS actorId,member_id AS memberId,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt FROM demo_admin_organization_events WHERE organization_id=? ORDER BY revision DESC LIMIT 1000",
        [org],
      );
    }),
  );
});

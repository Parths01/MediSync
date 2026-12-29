import { config } from "../config/config.js";
import { rows, transaction, type Sql } from "../db/database.js";
import { listQuery, scopedPage } from "../http/scoped-pagination.js";
import { fail } from "../http/errors.js";
import { id } from "../http/validation.js";
import type { User } from "../accounts/auth.js";

const kinds = {
  pharmacy: {
    role: "pharmacist",
    table: "pharmacy_requests",
    org: "pharmacy_id",
    title: "CONCAT(o.name,' / ',m.name)",
    join: "JOIN medicines m ON m.id=r.medicine_id AND m.is_demo=TRUE AND m.prescription_required=FALSE",
  },
  laboratory: {
    role: "lab_technician",
    table: "lab_requests",
    org: "lab_id",
    title: "CONCAT(o.name,' / ',m.name)",
    join: "JOIN lab_tests m ON m.id=r.test_id AND m.is_demo=TRUE",
  },
  insurer: {
    role: "insurance_manager",
    table: "insurance_requests",
    org: "insurer_id",
    title: "'Fictional insurance request'",
    join: "",
  },
} as const;
type Kind = keyof typeof kinds;
const query = listQuery.extend({ organizationId: id.optional() }).strict();
const statuses = ["REQUESTED", "REVIEWED", "DECLINED", "CANCELLED"];
function check(u: User, kind: Kind) {
  if (
    config.NODE_ENV === "production" ||
    !config.ENABLE_DEMO_DATA ||
    !u.isDemo ||
    (u.role !== "patient" && u.role !== kinds[kind].role)
  )
    fail(403, "Synthetic service workspace only");
}
async function scope(tx: Sql, u: User, kind: Kind, organizationId?: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role=? AND is_demo=TRUE AND is_active=TRUE FOR SHARE",
        [u.id, u.role],
      )
    ).length
  )
    fail(403, "Active synthetic account required");
  const k = kinds[kind];
  const args: unknown[] = [kind];
  // Unassigned fictional insurance requests remain visible to their owner only.
  let source =
    " FROM " +
    k.table +
    " r LEFT JOIN organizations o ON o.id=r." +
    k.org +
    " AND o.type=? AND o.is_demo=TRUE JOIN users p ON p.id=r.patient_id AND p.is_demo=TRUE AND p.role='patient' AND p.is_active=TRUE " +
    k.join +
    " WHERE r.is_demo=TRUE AND " +
    (kind === "insurer"
      ? "(r.insurer_id IS NULL OR o.id IS NOT NULL)"
      : "o.id IS NOT NULL");
  if (u.role === "patient") {
    source += " AND r.patient_id=?";
    args.push(u.id);
  } else {
    if (
      organizationId !== undefined &&
      !(
        await rows(
          tx,
          "SELECT o.id FROM organizations o JOIN organization_members m ON m.organization_id=o.id WHERE o.id=? AND o.type=? AND o.is_demo=TRUE AND m.user_id=? FOR SHARE",
          [organizationId, kind, u.id],
        )
      ).length
    )
      fail(404, "Scoped synthetic organization unavailable");
    source +=
      " AND EXISTS(SELECT 1 FROM organization_members m WHERE m.user_id=? AND m.organization_id=o.id)";
    args.push(u.id);
  }
  if (organizationId !== undefined) {
    source += " AND o.id=?";
    args.push(organizationId);
  }
  return { source, args };
}
export async function servicePage(u: User, kind: Kind, raw: unknown) {
  check(u, kind);
  const q = query.parse(raw);
  if (q.status && q.status !== "all" && !statuses.includes(q.status))
    fail(400, "Unsupported list status");
  return transaction(async (tx) => {
    const { source, args } = await scope(tx, u, kind, q.organizationId);
    return scopedPage(
      tx,
      "SELECT r.id," +
        kinds[kind].title +
        " AS title,r.status,r.created_at AS observedAt,o.id AS organizationId" +
        source,
      args,
      q,
      "x.id,x.title,x.status,x.organizationId,CONCAT(DATE_FORMAT(x.observedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS observedAt",
    );
  });
}
export async function pharmacyHistory(
  u: User,
  requestId: number,
  raw: unknown,
) {
  check(u, "pharmacy");
  const q = listQuery.strict().parse(raw);
  if (q.status && q.status !== "all" && !statuses.includes(q.status))
    fail(400, "Unsupported history status");
  return transaction(async (tx) => {
    const { source, args } = await scope(tx, u, "pharmacy");
    if (
      !(
        await rows(tx, "SELECT r.id" + source + " AND r.id=? FOR SHARE", [
          ...args,
          requestId,
        ])
      ).length
    )
      fail(404, "Scoped synthetic request unavailable");
    return scopedPage(
      tx,
      "SELECT id,status AS title,status,previous_status AS previousStatus,created_at AS observedAt FROM demo_pharmacy_request_history WHERE request_id=?",
      [requestId],
      q,
      "x.id,x.status,x.previousStatus,CONCAT(DATE_FORMAT(x.observedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS observedAt",
    );
  });
}

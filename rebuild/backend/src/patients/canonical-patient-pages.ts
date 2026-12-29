import { config } from "../config/config.js";
import { rows, execute, transaction } from "../db/database.js";
import { listQuery, scopedPage } from "../http/scoped-pagination.js";
import { fail } from "../http/errors.js";
import type { User } from "../accounts/auth.js";
import { domains } from "../owner-lists/catalog.js";

const specs = {
  appointments: { statuses: domains.appointments.statuses },
  records: { statuses: domains.records.statuses },
  reminders: { statuses: domains.reminders.statuses },
  health: { statuses: ["RECORDED"] },
  consents: { statuses: ["ACTIVE", "EXPIRED", "REVOKED"] },
} as const;
type Kind = keyof typeof specs;

export async function canonicalPatientPage(u: User, kind: Kind, raw: unknown) {
  if (
    config.NODE_ENV === "production" ||
    !config.ENABLE_DEMO_DATA ||
    !u.isDemo ||
    (u.role !== "patient" && !(kind === "appointments" && u.role === "doctor"))
  )
    fail(403, "Synthetic account workspace only");
  const q = listQuery.parse(raw);
  if (
    q.status &&
    q.status !== "all" &&
    !(specs[kind].statuses as readonly string[]).includes(q.status)
  )
    fail(400, "Unsupported list status");
  return transaction(async (tx) => {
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
    let source: string;
    if (kind === "appointments") {
      source =
        "SELECT a.id," +
        (u.role === "doctor"
          ? "a.consultation_type"
          : "provider.display_name") +
        " AS title,a.status,sl.starts_at AS observedAt FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users provider ON provider.id=d.user_id AND provider.role='doctor' AND provider.is_demo=TRUE AND provider.is_active=TRUE JOIN users p ON p.id=a.patient_id AND p.role='patient' AND p.is_demo=TRUE AND p.is_active=TRUE WHERE " +
        (u.role === "doctor" ? "d.user_id=?" : "a.patient_id=?");
    } else {
      source = {
        records:
          "SELECT id,title,category AS status,created_at AS observedAt FROM medical_records WHERE patient_id=?",
        reminders:
          "SELECT id,medicine_name AS title,CASE WHEN enabled THEN 'ENABLED' ELSE 'DISABLED' END AS status,created_at AS observedAt FROM medication_reminders WHERE patient_id=?",
        health:
          "SELECT id,metric AS title,'RECORDED' AS status,measured_at AS observedAt FROM health_measurements WHERE patient_id=? AND source='patient_entered'",
        consents:
          "SELECT c.id,c.scope AS title,CASE WHEN c.revoked_at IS NOT NULL THEN 'REVOKED' WHEN c.expires_at<=UTC_TIMESTAMP() THEN 'EXPIRED' ELSE 'ACTIVE' END AS status,c.created_at AS observedAt FROM consent_records c JOIN users g ON g.id=c.grantee_id AND g.is_demo=TRUE AND g.role='doctor' WHERE c.patient_id=?",
      }[kind];
    }
    const result = await scopedPage(
      tx,
      source,
      [u.id],
      q,
      "x.id,x.title,x.status,CONCAT(DATE_FORMAT(x.observedAt,'%Y-%m-%dT%H:%i:%s'),'Z') AS observedAt",
    );
    if (kind === "records")
      await execute(
        tx,
        "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'read','medical_records',?)",
        [u.id, String(u.id)],
      );
    return result;
  });
}

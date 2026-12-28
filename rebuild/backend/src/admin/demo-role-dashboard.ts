import { Router } from "express";
import { config } from "../config/config.js";
import { current, requireAuth } from "../accounts/auth.js";
import { rows, transaction } from "../db/database.js";
import { fail, send } from "../http/errors.js";
export const demoRoleDashboard = Router();
demoRoleDashboard.use(requireAuth);
type Scope = "own" | "organization" | "synthetic_admin" | "consented_queue";
type Metric = {
  key: string;
  label: string;
  value: number | null;
  href: string;
  scope: Scope;
};
const base = "/dashboard/";
demoRoleDashboard.get("/", async (req, res) => {
  const u = current(req);
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Fictional role dashboard only");
  const data = await transaction(async (tx) => {
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM users WHERE id=? AND role=? AND is_demo=TRUE AND is_active=TRUE FOR SHARE",
          [u.id, u.role],
        )
      ).length
    )
      fail(403, "Fictional account unavailable");
    const metrics: Metric[] = [];
    const add = async (
      key: string,
      label: string,
      href: string,
      scope: Scope,
      sql: string,
      params: unknown[] = [u.id],
    ) => {
      const [r] = await rows<{ n: number | null }>(tx, sql, params);
      metrics.push({
        key,
        label,
        value: r?.n == null ? null : Number(r.n),
        href: base + href,
        scope,
      });
    };
    const own = async (
      key: string,
      label: string,
      href: string,
      sql: string,
      params: unknown[] = [u.id],
    ) => add(key, label, href, "own", sql, params);
    const admin = async (
      key: string,
      label: string,
      href: string,
      sql: string,
    ) => add(key, label, href, "synthetic_admin", sql, []);
    const memberType: { [role: string]: string } = {
      hospital_admin: "hospital",
      receptionist: "hospital",
      pharmacist: "pharmacy",
      lab_technician: "laboratory",
      insurance_manager: "insurer",
      ambulance_operator: "ambulance",
    };
    const members = memberType[u.role]
      ? await rows<{ id: number }>(
          tx,
          "SELECT o.id FROM organization_members m JOIN organizations o ON o.id=m.organization_id AND o.is_demo=TRUE AND o.type=? WHERE m.user_id=? ORDER BY o.id LIMIT 100 FOR SHARE",
          [memberType[u.role], u.id],
        )
      : [];
    const ids = members.map((m) => m.id),
      set = ids.length ? ids.map(() => "?").join(",") : "NULL";
    const scoped = async (
      key: string,
      label: string,
      href: string,
      sql: string,
    ) => {
      if (!ids.length) {
        metrics.push({
          key,
          label,
          value: 0,
          href: base + href,
          scope: "organization",
        });
        return;
      }
      await add(
        key,
        label,
        href,
        "organization",
        sql.replaceAll("{ids}", set),
        ids,
      );
    };
    let nextAppointment: unknown = null;
    if (u.role === "patient") {
      await own(
        "upcoming_appointments",
        "Upcoming fictional appointments",
        "appointments",
        "SELECT COUNT(*) AS n FROM appointments a JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors d ON d.id=s.doctor_id AND d.is_demo=TRUE WHERE a.patient_id=? AND a.active_slot IS NOT NULL AND s.ends_at>UTC_TIMESTAMP()",
      );
      const [next] = await rows(
        tx,
        "SELECT a.id AS appointmentId,CONCAT(DATE_FORMAT(s.starts_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS startsAt,du.display_name AS doctorName,a.status FROM appointments a JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors d ON d.id=s.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.is_active=TRUE WHERE a.patient_id=? AND a.active_slot IS NOT NULL AND s.starts_at>UTC_TIMESTAMP() ORDER BY s.starts_at LIMIT 1",
        [u.id],
      );
      nextAppointment = next ?? null;
      await own(
        "owned_notes",
        "Own recorded notes",
        "records",
        "SELECT COUNT(*) AS n FROM medical_records WHERE patient_id=?",
      );
      await own(
        "measurements",
        "Own fictional measurements",
        "health",
        "SELECT (SELECT COUNT(*) FROM health_measurements WHERE patient_id=?)+(SELECT COUNT(*) FROM demo_extra_measurements m WHERE m.patient_id=? AND (m.metric<>'cycle_day' OR EXISTS(SELECT 1 FROM demo_private_measurement_preferences p WHERE p.patient_id=m.patient_id AND p.cycle_enabled=TRUE))) AS n",
        [u.id, u.id],
      );
      await own(
        "active_reminders",
        "Enabled reminder schedules",
        "reminders",
        "SELECT COUNT(*) AS n FROM medication_reminders WHERE patient_id=? AND enabled=TRUE",
      );
      await own(
        "family_profiles",
        "Own fictional family profiles",
        "family",
        "SELECT COUNT(*) AS n FROM family_profiles WHERE owner_id=? AND is_demo=TRUE",
      );
      await own(
        "passport_shares",
        "Active private share links",
        "passport",
        "SELECT COUNT(*) AS n FROM passport_shares WHERE patient_id=? AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP()",
      );
      await own(
        "active_consents",
        "Active sharing grants",
        "consents",
        "SELECT COUNT(*) AS n FROM consent_records WHERE patient_id=? AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP()",
      );
      await own(
        "pharmacy_requests",
        "Open fictional pharmacy requests",
        "orders",
        "SELECT COUNT(*) AS n FROM pharmacy_requests WHERE patient_id=? AND status='REQUESTED' AND is_demo=TRUE",
      );
      await own(
        "lab_requests",
        "Open fictional lab requests",
        "lab-bookings",
        "SELECT COUNT(*) AS n FROM lab_requests WHERE patient_id=? AND status='REQUESTED' AND is_demo=TRUE",
      );
      await own(
        "hospital_intakes",
        "Open fictional intake requests",
        "intake",
        "SELECT COUNT(*) AS n FROM hospital_intake_requests WHERE patient_id=? AND is_demo=TRUE AND status IN ('REQUESTED','RESERVED')",
      );
      await own(
        "insurance_claims",
        "Open fictional policy exercises",
        "insurance",
        "SELECT COUNT(*) AS n FROM demo_insurance_claims c JOIN demo_insurance_policies p ON p.id=c.policy_id WHERE p.patient_id=? AND c.status IN ('REQUESTED','NEEDS_INFORMATION')",
      );
      await own(
        "invoice_exercises",
        "Fictional invoice exercises",
        "integrations",
        "SELECT COUNT(*) AS n FROM demo_training_invoices WHERE patient_id=?",
      );
      await own(
        "shared_drafts",
        "Shared fictional draft metadata",
        "appointments",
        "SELECT COUNT(*) AS n FROM prescription_demo_drafts d JOIN appointments a ON a.id=d.appointment_id WHERE a.patient_id=? AND d.status='SHARED' AND d.is_demo=TRUE",
      );
      await own(
        "support_tickets",
        "Open own support tickets",
        "support",
        "SELECT COUNT(*) AS n FROM support_tickets WHERE user_id=? AND status IN ('OPEN','IN_PROGRESS')",
      );
    } else if (u.role === "doctor") {
      const dbase =
        " FROM appointments a JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors d ON d.id=s.doctor_id AND d.is_demo=TRUE JOIN users p ON p.id=a.patient_id AND p.is_demo=TRUE WHERE d.user_id=?";
      await own(
        "pending_appointments",
        "Pending fictional appointment requests",
        "appointments",
        "SELECT COUNT(*) AS n" + dbase + " AND a.status='PENDING'",
      );
      await own(
        "completed_appointments",
        "Completed fictional appointments",
        "appointments",
        "SELECT COUNT(*) AS n" + dbase + " AND a.status='COMPLETED'",
      );
      await own(
        "future_slots",
        "Enabled future slot records",
        "availability",
        "SELECT COUNT(*) AS n FROM appointment_slots s JOIN doctors d ON d.id=s.doctor_id AND d.is_demo=TRUE WHERE d.user_id=? AND s.enabled=TRUE AND s.starts_at>UTC_TIMESTAMP()",
      );
      await own(
        "leave",
        "Active fictional leave intervals",
        "leave",
        "SELECT COUNT(*) AS n FROM demo_provider_leaves l JOIN doctors d ON d.id=l.doctor_id WHERE d.user_id=? AND l.status='ACTIVE'",
      );
      await own(
        "coordination_plans",
        "Own open fictional coordination proposals",
        "appointments",
        "SELECT COUNT(*) AS n FROM demo_provider_coordination_plans cp JOIN appointments a ON a.id=cp.source_appointment_id JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors d ON d.id=s.doctor_id WHERE d.user_id=? AND cp.status='PROPOSED'",
      );
      await own(
        "published_reviews",
        "Published moderated fictional feedback",
        "provider-reviews",
        "SELECT COUNT(*) AS n FROM demo_appointment_reviews r JOIN doctors d ON d.id=r.doctor_id AND d.is_demo=TRUE JOIN users p ON p.id=r.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE JOIN appointments a ON a.id=r.appointment_id AND a.patient_id=r.patient_id AND a.status='COMPLETED' JOIN appointment_slots s ON s.id=a.slot_id AND s.doctor_id=d.id WHERE d.user_id=? AND r.is_demo=TRUE AND r.status='PUBLISHED'",
      );
    } else if (u.role === "hospital_admin" || u.role === "receptionist") {
      await scoped(
        "intake_open",
        "Scoped fictional intake requests",
        "intake",
        "SELECT COUNT(*) AS n FROM hospital_intake_requests r JOIN users p ON p.id=r.patient_id AND p.is_demo=TRUE WHERE r.is_demo=TRUE AND r.hospital_id IN ({ids}) AND r.status IN ('REQUESTED','RESERVED')",
      );
      await scoped(
        "queue_waiting",
        "Scoped waiting/called exercise tickets",
        "queue",
        "SELECT COUNT(*) AS n FROM demo_appointment_queue q JOIN appointments a ON a.id=q.appointment_id JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors d ON d.id=s.doctor_id AND d.is_demo=TRUE WHERE d.organization_id IN ({ids}) AND q.status IN ('WAITING','CALLED')",
      );
      await scoped(
        "waitlist",
        "Scoped fictional waitlist",
        "waitlist",
        "SELECT COUNT(*) AS n FROM demo_appointment_waitlist w JOIN doctors d ON d.id=w.doctor_id AND d.is_demo=TRUE WHERE d.organization_id IN ({ids}) AND w.status IN ('WAITING','REVIEWED')",
      );
      if (u.role === "hospital_admin") {
        await scoped(
          "branches",
          "Scoped active fictional branches",
          "intake",
          "SELECT COUNT(*) AS n FROM demo_hospital_branches WHERE hospital_id IN ({ids}) AND status='ACTIVE'",
        );
        await scoped(
          "staff_assignments",
          "Scoped active fictional staff placement",
          "intake",
          "SELECT COUNT(*) AS n FROM demo_hospital_staff_assignments WHERE hospital_id IN ({ids}) AND status='ACTIVE'",
        );
        await scoped(
          "shifts",
          "Scoped active training shifts",
          "intake",
          "SELECT COUNT(*) AS n FROM demo_hospital_shifts WHERE hospital_id IN ({ids}) AND status='ACTIVE'",
        );
      }
    } else if (u.role === "pharmacist") {
      await scoped(
        "pharmacy_open",
        "Scoped pending fictional pharmacy requests",
        "orders",
        "SELECT COUNT(*) AS n FROM pharmacy_requests WHERE pharmacy_id IN ({ids}) AND is_demo=TRUE AND status='REQUESTED'",
      );
      await scoped(
        "pharmacy_review",
        "Scoped reviewed administrative exercises",
        "orders",
        "SELECT COUNT(*) AS n FROM pharmacy_requests WHERE pharmacy_id IN ({ids}) AND is_demo=TRUE AND status='REVIEWED'",
      );
      await scoped(
        "pharmacy_purchases",
        "Scoped requested training purchases",
        "orders",
        "SELECT COUNT(*) AS n FROM demo_pharmacy_purchases WHERE organization_id IN ({ids}) AND status='REQUESTED'",
      );
    } else if (u.role === "lab_technician") {
      await scoped(
        "lab_open",
        "Scoped pending fictional lab requests",
        "lab-bookings",
        "SELECT COUNT(*) AS n FROM lab_requests WHERE lab_id IN ({ids}) AND is_demo=TRUE AND status='REQUESTED'",
      );
      await scoped(
        "lab_samples",
        "Scoped unfinished fictional sample stages",
        "lab-bookings",
        "SELECT COUNT(*) AS n FROM demo_lab_samples s JOIN lab_requests r ON r.id=s.request_id WHERE r.lab_id IN ({ids}) AND s.stage NOT IN ('COMPLETED','CANCELLED')",
      );
      await own(
        "owned_assignments",
        "Own assigned training sample records",
        "lab-bookings",
        "SELECT COUNT(*) AS n FROM demo_lab_sample_assignments a JOIN demo_lab_samples s ON s.request_id=a.request_id JOIN lab_requests r ON r.id=s.request_id JOIN organization_members m ON m.organization_id=r.lab_id AND m.user_id=a.assigned_technician_id JOIN organizations o ON o.id=m.organization_id AND o.is_demo=TRUE AND o.type='laboratory' WHERE a.assigned_technician_id=? AND s.stage NOT IN ('COMPLETED','CANCELLED')",
      );
    } else if (u.role === "insurance_manager") {
      await scoped(
        "insurance_open",
        "Scoped fictional insurance requests",
        "insurance",
        "SELECT COUNT(*) AS n FROM insurance_requests WHERE insurer_id IN ({ids}) AND is_demo=TRUE AND status='REQUESTED'",
      );
      await scoped(
        "claims_review",
        "Scoped open claim exercises",
        "insurance",
        "SELECT COUNT(*) AS n FROM demo_insurance_claims c JOIN demo_insurance_policies p ON p.id=c.policy_id WHERE p.insurer_id IN ({ids}) AND c.status IN ('REQUESTED','NEEDS_INFORMATION')",
      );
    } else if (u.role === "ambulance_operator") {
      await scoped(
        "emergency_exercises",
        "Scoped local emergency training exercises",
        "emergency-training",
        "SELECT COUNT(*) AS n FROM demo_emergency_exercises WHERE organization_id IN ({ids}) AND is_demo=TRUE",
      );
    } else if (u.role === "support_executive") {
      await own(
        "support_assigned",
        "Own assigned open consented tickets",
        "support-queue",
        "SELECT COUNT(*) AS n FROM demo_support_ticket_operations o JOIN support_demo_scope s ON s.ticket_id=o.ticket_id JOIN support_tickets t ON t.id=s.ticket_id JOIN users p ON p.id=t.user_id AND p.is_demo=TRUE AND p.is_active=TRUE WHERE o.assigned_worker_id=? AND t.status IN ('OPEN','IN_PROGRESS')",
      );
      await add(
        "support_unassigned",
        "Unassigned active consented training tickets",
        "support-queue",
        "consented_queue",
        "SELECT COUNT(*) AS n FROM support_demo_scope s JOIN support_tickets t ON t.id=s.ticket_id JOIN users p ON p.id=t.user_id AND p.is_demo=TRUE AND p.is_active=TRUE LEFT JOIN demo_support_ticket_operations o ON o.ticket_id=s.ticket_id WHERE o.assigned_worker_id IS NULL AND t.status IN ('OPEN','IN_PROGRESS')",
        [],
      );
    } else if (u.role === "super_admin") {
      await admin(
        "active_accounts",
        "Active fictional accounts",
        "audit",
        "SELECT COUNT(*) AS n FROM users WHERE is_demo=TRUE AND is_active=TRUE",
      );
      await admin(
        "onboarding",
        "Pending fictional organization applications",
        "organizations",
        "SELECT COUNT(*) AS n FROM organization_applications WHERE is_demo=TRUE AND status='REQUESTED'",
      );
      await admin(
        "review_queue",
        "Pending moderated fictional feedback",
        "admin-reviews",
        "SELECT COUNT(*) AS n FROM demo_appointment_reviews WHERE is_demo=TRUE AND status='PENDING'",
      );
      await admin(
        "provider_review",
        "Pending fictional provider profile review",
        "admin-reviews",
        "SELECT COUNT(*) AS n FROM demo_provider_training_profiles m JOIN doctors d ON d.id=m.doctor_id AND d.is_demo=TRUE JOIN users u ON u.id=d.user_id AND u.is_demo=TRUE AND u.is_active=TRUE WHERE m.review_status='PENDING'",
      );
      await admin(
        "draft_articles",
        "Fictional platform-help drafts",
        "admin-articles",
        "SELECT COUNT(*) AS n FROM demo_help_articles WHERE is_demo=TRUE AND status='DRAFT'",
      );
      await admin(
        "imports",
        "Actual fictional import receipts",
        "audit",
        "SELECT COUNT(*) AS n FROM demo_dataset_imports",
      );
    }
    const [n] = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) AS n FROM notification_events WHERE user_id=? AND read_at IS NULL",
      [u.id],
    );
    const activity = await rows(
      tx,
      "SELECT action,resource_type AS resourceType,CONCAT(DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt FROM audit_logs WHERE actor_id=? ORDER BY id DESC LIMIT 15",
      [u.id],
    );
    return {
      role: u.role,
      metrics,
      activity,
      nextAppointment,
      unreadCount: Number(n?.n ?? 0),
      notice:
        "Actual local fictional workspace metadata only. No clinical conclusions, care guarantees, patient identity or actual revenue.",
    };
  });
  send(res, data);
});

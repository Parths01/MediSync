import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth } from "../accounts/auth.js";
import { rows, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { occurrenceStatus, todayIST } from "./patient-extended.js";
const DAY = 86400000;
export const demoPatientOverview = Router();
demoPatientOverview.use(requireAuth);
const iso = (column: string) =>
  `CONCAT(DATE_FORMAT(${column},'%Y-%m-%dT%H:%i:%s'),'Z')`;
async function reminderSummary(tx: Sql, uid: number, now: number) {
  const from = todayIST(now - 6 * DAY),
    to = todayIST(now),
    time = new Date(now + 19800000).toISOString().slice(11, 19);
  const [d] = await rows<{ dueCount: number; todayScheduled: number }>(
    tx,
    "SELECT COUNT(*) AS todayScheduled,COALESCE(SUM(r.reminder_time<=? AND NOT EXISTS(SELECT 1 FROM medication_logs l WHERE l.reminder_id=r.id AND l.occurrence_date=?) AND NOT EXISTS(SELECT 1 FROM demo_reminder_snoozes s WHERE s.reminder_id=r.id AND s.occurrence_date=? AND s.snoozed_until>?)),0) AS dueCount FROM medication_reminders r WHERE r.patient_id=? AND r.enabled=TRUE AND r.start_date<=? AND (r.end_date IS NULL OR r.end_date>=?)",
    [
      time,
      to,
      to,
      new Date(now).toISOString().slice(0, 19).replace("T", " "),
      uid,
      to,
      to,
    ],
  );
  const schedules = await rows<{
    id: number;
    reminderTime: string;
    startDate: string;
    endDate: string | null;
    enabled: number;
  }>(
    tx,
    "SELECT id,TIME_FORMAT(reminder_time,'%H:%i') AS reminderTime,DATE_FORMAT(start_date,'%Y-%m-%d') AS startDate,DATE_FORMAT(end_date,'%Y-%m-%d') AS endDate,enabled FROM medication_reminders WHERE patient_id=? ORDER BY id LIMIT 101",
    [uid],
  );
  const base = {
    from,
    to,
    timezone: "Asia/Kolkata",
    dueCount: Number(d?.dueCount ?? 0),
    todayScheduled: Number(d?.todayScheduled ?? 0),
    basis:
      "Current schedule and elapsed recorded/missed occurrences; not medication advice",
  };
  if (schedules.length > 100)
    return {
      ...base,
      adherenceAvailable: false,
      eligibleDue: null,
      eligibleTaken: null,
      adherencePercentage: null,
    };
  const logs = await rows<{ id: number; date: string; status: string }>(
    tx,
    "SELECT l.reminder_id AS id,DATE_FORMAT(l.occurrence_date,'%Y-%m-%d') AS date,l.status FROM medication_logs l JOIN medication_reminders r ON r.id=l.reminder_id WHERE r.patient_id=? AND l.occurrence_date BETWEEN ? AND ?",
    [uid, from, to],
  );
  const snoozes = await rows<{ id: number; date: string; until: string }>(
    tx,
    `SELECT s.reminder_id AS id,DATE_FORMAT(s.occurrence_date,'%Y-%m-%d') AS date,${iso("s.snoozed_until")} AS until FROM demo_reminder_snoozes s JOIN medication_reminders r ON r.id=s.reminder_id WHERE r.patient_id=? AND s.occurrence_date BETWEEN ? AND ?`,
    [uid, from, to],
  );
  const lm = new Map(logs.map((x) => [x.id + ":" + x.date, x.status])),
    sm = new Map(snoozes.map((x) => [x.id + ":" + x.date, x.until]));
  let eligibleDue = 0,
    eligibleTaken = 0;
  for (let i = 6; i >= 0; i--) {
    const date = todayIST(now - i * DAY);
    for (const r of schedules) {
      if (date < r.startDate || (r.endDate && date > r.endDate)) continue;
      const key = r.id + ":" + date,
        log = lm.get(key) ?? null,
        snooze = sm.get(key) ?? null;
      if (!r.enabled && !log && !snooze) continue;
      const status = occurrenceStatus(date, r.reminderTime, log, snooze, now);
      if (
        Date.parse(date + "T" + r.reminderTime + ":00+05:30") <= now &&
        ["TAKEN", "SKIPPED", "MISSED"].includes(status)
      ) {
        eligibleDue++;
        if (status === "TAKEN") eligibleTaken++;
      }
    }
  }
  return {
    ...base,
    adherenceAvailable: true,
    eligibleDue,
    eligibleTaken,
    adherencePercentage: eligibleDue
      ? Math.round((1000 * eligibleTaken) / eligibleDue) / 10
      : null,
  };
}
demoPatientOverview.get("/", async (req, res) => {
  const u = current(req, "patient");
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Fictional patient overview only");
  z.object({}).strict().parse(req.query);
  const result = await transaction(async (tx) => {
    const [owner] = await rows<{
      displayName: string;
      emailVerified: number;
      city: string | null;
      language: string | null;
      preferencesSaved: number;
    }>(
      tx,
      "SELECT u.display_name AS displayName,u.email_verified_at IS NOT NULL AS emailVerified,p.city,COALESCE(l.language,p.preferred_language) AS language,x.patient_id IS NOT NULL AS preferencesSaved FROM users u LEFT JOIN patient_profiles p ON p.user_id=u.id LEFT JOIN demo_ui_preferences l ON l.user_id=u.id LEFT JOIN demo_patient_preferences x ON x.patient_id=u.id WHERE u.id=? AND u.role='patient' AND u.is_demo=TRUE AND u.is_active=TRUE FOR SHARE",
      [u.id],
    );
    if (!owner) fail(403, "Fictional patient unavailable");
    const uid = u.id,
      now = Date.now(),
      today = todayIST(now),
      from = todayIST(now - 6 * DAY);
    const count = async (sql: string, params: unknown[] = [uid]) => {
      const [r] = await rows<{ n: number }>(tx, sql, params);
      return Number(r?.n ?? 0);
    };
    const fields = [
      { key: "displayName", completed: Boolean(owner.displayName.trim()) },
      { key: "emailVerified", completed: Boolean(owner.emailVerified) },
      { key: "city", completed: Boolean(owner.city?.trim()) },
      {
        key: "interfaceLanguage",
        completed: ["en", "hi", "mr", "gu"].includes(owner.language ?? ""),
      },
      {
        key: "accessibilityPreferences",
        completed: Boolean(owner.preferencesSaved),
      },
    ];
    const completed = fields.filter((x) => x.completed).length;
    const profile = {
      completed,
      total: fields.length,
      percent: Math.round((completed * 100) / fields.length),
      fields,
    };
    const apptFrom =
      " FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.is_active=TRUE WHERE a.patient_id=? AND a.active_slot IS NOT NULL AND sl.starts_at>UTC_TIMESTAMP()";
    const upcomingCount = await count("SELECT COUNT(*) n" + apptFrom);
    const [next] = await rows<{
      appointmentId: number;
      startsAt: string;
      status: string;
    }>(
      tx,
      `SELECT a.id AS appointmentId,${iso("sl.starts_at")} AS startsAt,a.status` +
        apptFrom +
        " ORDER BY sl.starts_at,a.id LIMIT 1",
      [uid],
    );
    const measurements = await rows<{
      metric: string;
      value: string | number;
      unit: string;
      measuredAt: string;
    }>(
      tx,
      `SELECT metric,value,unit,${iso("measured_at")} AS measuredAt FROM (SELECT metric,value,unit,measured_at,ROW_NUMBER() OVER(PARTITION BY metric,unit ORDER BY measured_at DESC,id DESC) AS rn FROM (SELECT id,metric,value,unit,measured_at FROM health_measurements WHERE patient_id=? AND source='patient_entered' UNION ALL SELECT id,metric,value,unit,measured_at FROM demo_extra_measurements WHERE patient_id=? AND metric<>'cycle_day') m) latest WHERE rn=1 ORDER BY metric,unit LIMIT 24`,
      [uid, uid],
    );
    const trendRows = await rows<{
      date: string;
      metric: string;
      value: string | number;
      unit: string;
    }>(
      tx,
      "SELECT DATE_FORMAT(DATE_ADD(measured_at,INTERVAL 330 MINUTE),'%Y-%m-%d') AS date,metric,ROUND(AVG(value),3) AS value,unit FROM health_measurements WHERE patient_id=? AND source='patient_entered' AND metric IN ('weight','steps','water','sleep') AND measured_at>=DATE_SUB(CONCAT(?,' 00:00:00'),INTERVAL 330 MINUTE) AND measured_at<DATE_SUB(DATE_ADD(CONCAT(?,' 00:00:00'),INTERVAL 1 DAY),INTERVAL 330 MINUTE) GROUP BY date,metric,unit ORDER BY date,metric,unit",
      [uid, from, today],
    );
    const reminders = await reminderSummary(tx, uid, now);
    const records = {
      noteCount: await count(
        "SELECT COUNT(*) n FROM medical_records WHERE patient_id=?",
      ),
      attachmentCount: await count(
        "SELECT COUNT(*) n FROM record_demo_attachments x JOIN medical_records r ON r.id=x.record_id AND r.patient_id=x.owner_id WHERE x.owner_id=? AND x.is_demo=TRUE",
      ),
    };
    const prescriptions = {
      sharedDraftCount: await count(
        "SELECT COUNT(*) n FROM prescription_demo_drafts p JOIN appointments a ON a.id=p.appointment_id WHERE a.patient_id=? AND p.status='SHARED' AND p.is_demo=TRUE",
      ),
    };
    const reportFrom =
      " FROM lab_demo_reports r JOIN lab_requests l ON l.id=r.request_id WHERE l.patient_id=? AND l.is_demo=TRUE AND r.is_demo=TRUE AND r.status='SHARED'";
    const sharedCount = await count("SELECT COUNT(*) n" + reportFrom);
    const recent = await rows(
      tx,
      `SELECT r.title,${iso("r.shared_at")} AS sharedAt` +
        reportFrom +
        " ORDER BY r.shared_at DESC,r.id DESC LIMIT 3",
      [uid],
    );
    const plannedCount = await count(
        "SELECT COUNT(*) n FROM demo_vaccination_plans WHERE patient_id=? AND status='PLANNED' AND planned_date>=?",
        [uid, today],
      ),
      recordedCount = await count(
        "SELECT COUNT(*) n FROM demo_vaccination_plans WHERE patient_id=? AND status='RECORDED'",
      );
    const [nextV] = await rows(
      tx,
      "SELECT DATE_FORMAT(planned_date,'%Y-%m-%d') AS plannedDate,label FROM demo_vaccination_plans WHERE patient_id=? AND status='PLANNED' AND planned_date>=? ORDER BY planned_date,id LIMIT 1",
      [uid, today],
    );
    const family = {
      ownedCount: await count(
        "SELECT COUNT(*) n FROM family_profiles WHERE owner_id=? AND is_demo=TRUE",
      ),
      delegatedCount: await count(
        "SELECT COUNT(DISTINCT g.family_id) n FROM demo_family_grants g JOIN family_profiles f ON f.id=g.family_id AND f.is_demo=TRUE JOIN users owner ON owner.id=f.owner_id AND owner.is_demo=TRUE AND owner.is_active=TRUE WHERE g.delegate_id=? AND g.revoked_at IS NULL AND g.expires_at>UTC_TIMESTAMP()",
      ),
    };
    const notifications = {
      unreadCount: await count(
        "SELECT COUNT(*) n FROM notification_events WHERE user_id=? AND read_at IS NULL",
      ),
    };
    const [invoice] = await rows<Record<string, number | string | null>>(
      tx,
      "SELECT COUNT(*) AS invoiceCount,COALESCE(SUM(status='PENDING'),0) AS pendingCount,COALESCE(SUM(status='SUCCEEDED'),0) AS succeededCount,COALESCE(SUM(status='DECLINED'),0) AS declinedCount,COALESCE(SUM(status='REFUNDED'),0) AS refundedCount,COALESCE(SUM(CASE WHEN status='PENDING' THEN total_paise ELSE 0 END),0) AS pendingInvoicePaise,COALESCE(SUM(CASE WHEN status='SUCCEEDED' THEN total_paise ELSE 0 END),0) AS succeededInvoicePaise,COALESCE(SUM(CASE WHEN status='DECLINED' THEN total_paise ELSE 0 END),0) AS declinedInvoicePaise,COALESCE(SUM(CASE WHEN status='REFUNDED' THEN total_paise ELSE 0 END),0) AS refundedInvoicePaise FROM demo_training_invoices WHERE patient_id=?",
      [uid],
    );
    const [payments] = await rows<Record<string, number | string | null>>(
      tx,
      "SELECT COALESCE(SUM(CASE WHEN status='SIMULATED_SUCCESS' THEN amount_paise ELSE 0 END),0) AS simulatedSuccessPaise,COALESCE(SUM(CASE WHEN status='SIMULATED_DECLINED' THEN amount_paise ELSE 0 END),0) AS simulatedDeclinedPaise FROM demo_payment_simulations WHERE patient_id=?",
      [uid],
    );
    const billing = Object.fromEntries(
      Object.entries({ ...invoice, ...payments }).map(([key, value]) => [
        key,
        Number(value ?? 0),
      ]),
    );
    const insurance = {
      trackingCount: await count(
        "SELECT COUNT(*) n FROM demo_insurance_policies WHERE patient_id=? AND status='TRACKING'",
      ),
      currentCount: await count(
        "SELECT COUNT(*) n FROM demo_insurance_policies WHERE patient_id=? AND status='TRACKING' AND valid_from<=? AND valid_to>=?",
        [uid, today, today],
      ),
      openClaimCount: await count(
        "SELECT COUNT(*) n FROM demo_insurance_claims c JOIN demo_insurance_policies p ON p.id=c.policy_id WHERE p.patient_id=? AND c.status IN ('REQUESTED','NEEDS_INFORMATION')",
      ),
    };
    const favorites = {
      count: await count(
        "SELECT (SELECT COUNT(*) FROM favorite_doctors WHERE patient_id=?)+(SELECT COUNT(*) FROM favorite_hospitals WHERE patient_id=?) n",
        [uid, uid],
      ),
    };
    const support = {
      openCount: await count(
        "SELECT COUNT(*) n FROM support_tickets WHERE user_id=? AND status IN ('OPEN','IN_PROGRESS')",
      ),
      resolvedCount: await count(
        "SELECT COUNT(*) n FROM support_tickets WHERE user_id=? AND status='RESOLVED'",
      ),
    };
    const requestGroups = [
      ["pharmacy", "Pharmacy", "pharmacy_requests"],
      ["laboratory", "Laboratory", "lab_requests"],
      ["insurance", "Insurance", "insurance_requests"],
      ["intake", "Hospital intake", "hospital_intake_requests"],
      ["journey", "Hospital journey", "demo_hospital_journeys"],
    ] as const;
    const requests = [];
    for (const [kind, label, table] of requestGroups) {
      const group = await rows<{ status: string; count: number }>(
        tx,
        `SELECT status,COUNT(*) AS count FROM ${table} WHERE patient_id=? GROUP BY status ORDER BY status`,
        [uid],
      );
      for (const r of group)
        requests.push({
          kind,
          label,
          status: r.status,
          count: Number(r.count),
        });
    }
    const activity = await rows(
      tx,
      `SELECT action,resource_type AS resourceType,${iso("created_at")} AS createdAt FROM audit_logs WHERE actor_id=? ORDER BY id DESC LIMIT 8`,
      [uid],
    );
    const emergency = {
      exerciseCount: await count(
        "SELECT COUNT(*) n FROM demo_emergency_exercises WHERE patient_id=? AND is_demo=TRUE",
      ),
      readinessSaved: Boolean(
        await count(
          "SELECT COUNT(*) n FROM demo_readiness_cards WHERE patient_id=?",
        ),
      ),
    };
    const navigationHelp = {
      savedResponseCount: await count(
        "SELECT COUNT(*) n FROM demo_navigation_queries WHERE user_id=?",
      ),
    };
    return {
      profile,
      appointments: { upcomingCount, next: next ?? null },
      prescriptions,
      reports: { sharedCount, recent },
      measurements: measurements.map((x) => ({ ...x, value: Number(x.value) })),
      trends: {
        from,
        to: today,
        points: trendRows.map((x) => ({ ...x, value: Number(x.value) })),
      },
      reminders,
      records,
      vaccination: { plannedCount, recordedCount, next: nextV ?? null },
      family,
      notifications,
      billing,
      insurance,
      favorites,
      support,
      requests,
      activity,
      emergency,
      navigationHelp,
      notice:
        "Own fictional training data only; no diagnosis, clinical interpretation, official prescription, coverage, real payment, emergency dispatch or medical AI.",
    };
  });
  send(res, result);
});

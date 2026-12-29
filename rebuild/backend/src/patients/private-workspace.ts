import { assertDemoHospitalGate } from "../organizations/demo-hospital-policy.js";
import { Router } from "express";
import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { fail, send } from "../http/errors.js";
import { config } from "../config/config.js";
import {
  id,
  text,
  date,
  canIntakeTransition,
  type IntakeStatus,
} from "../http/validation.js";
export const family = Router(),
  passport = Router(),
  selfAccount = Router(),
  hospitalBeds = Router(),
  hospitalIntake = Router();
const stamp = (table: string, column: string) =>
  `CONCAT(DATE_FORMAT(${table}.${column},'%Y-%m-%dT%H:%i:%s'),'Z')`;
async function lockPatient(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_active=TRUE FOR UPDATE",
        [u.id],
      )
    ).length
  )
    fail(403, "Account inactive");
}
function demo(u: User) {
  if (!config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "This synthetic workflow is available only to demo accounts");
}
async function audit(
  tx: Sql,
  userId: number,
  action: string,
  resource: string,
  resourceId: number,
) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,?,?)",
    [userId, action, resource, String(resourceId)],
  );
}
async function notify(tx: Sql, userId: number, title: string, body: string) {
  await execute(
    tx,
    "INSERT INTO notification_events(user_id,title,body) VALUES(?,?,?)",
    [userId, title, body],
  );
}
const demoName = z
  .string()
  .trim()
  .min(5)
  .max(120)
  .regex(/^demo\b/i, "Use a fictional name beginning with Demo");
const familyInput = z
  .object({
    name: demoName,
    relationship: z.enum(["partner", "child", "parent", "sibling", "other"]),
    ageBand: z.enum(["child", "adolescent", "adult", "older_adult"]),
  })
  .strict();
const familyProj = `f.id,f.name,f.relationship,f.age_band AS ageBand,${stamp("f", "created_at")} AS createdAt`;
family.use(requireAuth);
family.get("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  send(
    res,
    await rows(
      pool,
      `SELECT ${familyProj} FROM family_profiles f WHERE f.owner_id=? AND f.is_demo=TRUE ORDER BY f.created_at DESC LIMIT 100`,
      [u.id],
    ),
  );
});
family.post("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const b = familyInput.parse(req.body);
  const r = await transaction(async (tx) => {
    await lockPatient(tx, u);
    const r = await execute(
      tx,
      "INSERT INTO family_profiles(owner_id,name,relationship,age_band) VALUES(?,?,?,?)",
      [u.id, b.name, b.relationship, b.ageBand],
    );
    await audit(tx, u.id, "create", "demo_family", r.insertId);
    return r;
  });
  send(
    res,
    { id: r.insertId },
    "Synthetic family profile saved; no dependent account or clinical access",
    201,
  );
});
family.patch("/:id", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const f = id.parse(req.params.id),
    b = familyInput.parse(req.body);
  await transaction(async (tx) => {
    const [owner] = await rows(
      tx,
      "SELECT id FROM family_profiles WHERE id=? AND owner_id=? AND is_demo=TRUE FOR UPDATE",
      [f, u.id],
    );
    if (!owner) fail(404, "Family profile not found");
    await execute(
      tx,
      "UPDATE family_profiles SET name=?,relationship=?,age_band=? WHERE id=?",
      [b.name, b.relationship, b.ageBand, f],
    );
    await audit(tx, u.id, "update", "demo_family", f);
  });
  send(res, null, "Synthetic profile updated");
});
family.delete("/:id", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const f = id.parse(req.params.id);
  await transaction(async (tx) => {
    await lockPatient(tx, u);
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM family_profiles WHERE id=? AND owner_id=? AND is_demo=TRUE FOR UPDATE",
          [f, u.id],
        )
      ).length
    )
      fail(404, "Family profile not found");
    const [linked] = await rows<{ n: number }>(
      tx,
      "SELECT ((SELECT COUNT(*) FROM demo_family_grants WHERE family_id=?)+(SELECT COUNT(*) FROM demo_family_bookings WHERE family_id=?)+(SELECT COUNT(*) FROM demo_family_schedule_markers WHERE family_id=?)) AS n",
      [f, f, f],
    );
    if (Number(linked?.n || 0) > 0)
      fail(
        409,
        "Linked fictional schedule history retained; revoke grants or cancel eligible records instead of deleting",
      );
    const r = await execute(
      tx,
      "DELETE FROM family_profiles WHERE id=? AND owner_id=? AND is_demo=TRUE",
      [f, u.id],
    );
    if (!r.affectedRows) fail(404, "Family profile not found");
    await audit(tx, u.id, "delete", "demo_family", f);
  });
  send(res, null, "Synthetic profile removed");
});
const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const passportProjection = `p.id,p.label,${stamp("p", "expires_at")} AS expiresAt,${stamp("p", "revoked_at")} AS revokedAt,${stamp("p", "created_at")} AS createdAt`;
passport.get("/share", async (req, res) => {
  if (!config.ENABLE_DEMO_DATA) fail(404, "Demo share unavailable");
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(
    req.get("Authorization") || "",
  );
  if (!match?.[1]) fail(404, "Invalid or expired demo passport");
  const data = await transaction(async (tx) => {
    const [p] = await rows<{ id: number; label: string; expiresAt: string }>(
      tx,
      `SELECT p.id,p.label,${stamp("p", "expires_at")} AS expiresAt FROM passport_shares p JOIN users u ON u.id=p.patient_id WHERE p.token_hash=? AND p.is_demo=TRUE AND p.revoked_at IS NULL AND p.expires_at>UTC_TIMESTAMP() AND u.is_demo=TRUE AND u.is_active=TRUE FOR SHARE`,
      [hashToken(match[1]!)],
    );
    if (!p) fail(404, "Invalid or expired demo passport");
    await execute(
      tx,
      "INSERT INTO passport_access_events(share_id) VALUES(?)",
      [p.id],
    );
    return {
      label: p.label,
      expiresAt: p.expiresAt,
      notice:
        "Synthetic learning passport only. No patient identity, diagnosis, prescription or medical data is shared.",
    };
  });
  res.set("Referrer-Policy", "no-referrer");
  send(res, data);
});
passport.use(requireAuth);
passport.get("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  send(
    res,
    await rows(
      pool,
      `SELECT ${passportProjection} FROM passport_shares p WHERE p.patient_id=? AND p.is_demo=TRUE ORDER BY p.created_at DESC LIMIT 100`,
      [u.id],
    ),
  );
});
passport.post("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const b = z
    .object({
      label: demoName,
      expiresMinutes: z.number().int().min(5).max(60),
    })
    .strict()
    .parse(req.body);
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + b.expiresMinutes * 60_000);
  const r = await transaction(async (tx) => {
    await lockPatient(tx, u);
    const r = await execute(
      tx,
      "INSERT INTO passport_shares(patient_id,label,token_hash,expires_at) VALUES(?,?,?,?)",
      [
        u.id,
        b.label,
        hashToken(token),
        expires.toISOString().slice(0, 19).replace("T", " "),
      ],
    );
    await audit(tx, u.id, "create", "demo_passport", r.insertId);
    return r;
  });
  send(
    res,
    { id: r.insertId, token, expiresAt: expires.toISOString() },
    "Demo share token created; keep private and copy now",
    201,
  );
});
passport.patch("/:id/revoke", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const shareId = id.parse(req.params.id);
  await transaction(async (tx) => {
    const r = await execute(
      tx,
      "UPDATE passport_shares SET revoked_at=UTC_TIMESTAMP() WHERE id=? AND patient_id=? AND is_demo=TRUE AND revoked_at IS NULL",
      [shareId, u.id],
    );
    if (!r.affectedRows) fail(404, "Active share not found");
    await audit(tx, u.id, "revoke", "demo_passport", shareId);
  });
  send(res, null, "Share revoked");
});
hospitalBeds.get("/", async (req, res) => {
  if (!config.ENABLE_DEMO_DATA) send(res, []);
  else {
    const hospitalId = id.parse(req.query.hospitalId);
    const data = await rows(
      pool,
      "SELECT b.id,w.hospital_id AS hospitalId,w.name AS wardName,b.bed_label AS bedLabel,b.bed_type AS bedType,CASE WHEN b.maintenance THEN 'MAINTENANCE' WHEN r.id IS NOT NULL THEN 'RESERVED' ELSE 'AVAILABLE' END AS status FROM hospital_beds b JOIN hospital_wards w ON w.id=b.ward_id JOIN organizations o ON o.id=w.hospital_id LEFT JOIN hospital_intake_requests r ON r.reserved_bed=b.id WHERE w.hospital_id=? AND o.type='hospital' AND o.is_demo=TRUE AND w.is_demo=TRUE AND b.is_demo=TRUE ORDER BY w.name,b.bed_label LIMIT 100",
      [hospitalId],
    );
    send(res, data);
  }
});
const intakeProjection = `r.id,o.name AS hospitalName,b.bed_label AS bedLabel,DATE_FORMAT(r.requested_date,'%Y-%m-%d') AS requestedDate,r.notes,r.status,${stamp("r", "created_at")} AS createdAt`;
hospitalIntake.use(requireAuth);
hospitalIntake.get("/", async (req, res) => {
  const u = current(req, "patient", "hospital_admin", "receptionist");
  demo(u);
  const where =
    u.role === "patient"
      ? "r.patient_id=?"
      : "EXISTS(SELECT 1 FROM organization_members m JOIN organizations h ON h.id=m.organization_id WHERE m.user_id=? AND m.organization_id=r.hospital_id AND h.type='hospital' AND h.is_demo=TRUE)";
  send(
    res,
    await rows(
      pool,
      `SELECT ${intakeProjection} FROM hospital_intake_requests r JOIN organizations o ON o.id=r.hospital_id JOIN hospital_beds b ON b.id=r.bed_id WHERE r.is_demo=TRUE AND ${where} ORDER BY r.created_at DESC LIMIT 100`,
      [u.id],
    ),
  );
});
hospitalIntake.post("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const b = z
    .object({
      hospitalId: id,
      bedId: id,
      requestedDate: date,
      notes: text(1000),
    })
    .strict()
    .parse(req.body);
  const now = Date.now() + 5.5 * 3600000;
  if (
    b.requestedDate < new Date(now).toISOString().slice(0, 10) ||
    b.requestedDate > new Date(now + 90 * 86400000).toISOString().slice(0, 10)
  )
    fail(400, "Choose date within 90 days");
  const r = await transaction(async (tx) => {
    await lockPatient(tx, u);
    await assertDemoHospitalGate(tx, b.hospitalId, "training_intake_open");
    const [bed] = await rows(
      tx,
      "SELECT b.id FROM hospital_beds b JOIN hospital_wards w ON w.id=b.ward_id JOIN organizations o ON o.id=w.hospital_id LEFT JOIN hospital_intake_requests r ON r.reserved_bed=b.id WHERE b.id=? AND w.hospital_id=? AND o.type='hospital' AND o.is_demo=TRUE AND b.is_demo=TRUE AND w.is_demo=TRUE AND NOT b.maintenance AND r.id IS NULL FOR SHARE",
      [b.bedId, b.hospitalId],
    );
    if (!bed) fail(409, "Selected demo bed unavailable");
    const r = await execute(
      tx,
      "INSERT INTO hospital_intake_requests(patient_id,hospital_id,bed_id,requested_date,notes) VALUES(?,?,?,?,?)",
      [u.id, b.hospitalId, b.bedId, b.requestedDate, b.notes],
    );
    await audit(tx, u.id, "create", "demo_hospital_intake", r.insertId);
    await notify(
      tx,
      u.id,
      "Demo intake request created",
      "No hospital admission, clinical decision or real bed reservation.",
    );
    return r;
  });
  send(
    res,
    { id: r.insertId },
    "Synthetic hospital intake request created",
    201,
  );
});
hospitalIntake.patch("/:id/status", async (req, res) => {
  const u = current(req, "patient", "hospital_admin", "receptionist");
  demo(u);
  const intakeId = id.parse(req.params.id);
  const next = z
    .object({
      status: z.enum(["RESERVED", "DECLINED", "CANCELLED", "RELEASED"]),
    })
    .strict()
    .parse(req.body).status;
  await transaction(async (tx) => {
    const [r] = await rows<{
      status: IntakeStatus;
      requestedDate: string;
      patientId: number;
      hospitalId: number;
      bedId: number;
    }>(
      tx,
      "SELECT status,DATE_FORMAT(requested_date,'%Y-%m-%d') AS requestedDate,patient_id AS patientId,hospital_id AS hospitalId,bed_id AS bedId FROM hospital_intake_requests WHERE id=? AND is_demo=TRUE FOR UPDATE",
      [intakeId],
    );
    if (!r) fail(404, "Request not found");
    const provider = u.role !== "patient";
    if (!provider && Number(r.patientId) !== u.id)
      fail(404, "Request not found");
    if (provider) {
      if (
        !(
          await rows(
            tx,
            "SELECT m.user_id FROM organization_members m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=? AND m.organization_id=? AND o.type='hospital' AND o.is_demo=TRUE FOR SHARE",
            [u.id, r.hospitalId],
          )
        ).length
      )
        fail(404, "Request not found");
    }
    if (!canIntakeTransition(r.status, next, provider))
      fail(409, "Invalid intake status transition");
    if (next === "RESERVED") {
      if (
        r.requestedDate <
        new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10)
      )
        fail(409, "Requested date has passed; decline and request a new date");
      const [bed] = await rows(
        tx,
        "SELECT b.id FROM hospital_beds b JOIN hospital_wards w ON w.id=b.ward_id JOIN organizations o ON o.id=w.hospital_id WHERE b.id=? AND w.hospital_id=? AND b.is_demo=TRUE AND w.is_demo=TRUE AND o.is_demo=TRUE AND o.type='hospital' AND NOT b.maintenance FOR UPDATE",
        [r.bedId, r.hospitalId],
      );
      if (
        !bed ||
        (
          await rows(
            tx,
            "SELECT id FROM hospital_intake_requests WHERE reserved_bed=?",
            [r.bedId],
          )
        ).length
      )
        fail(409, "Demo bed already reserved or unavailable");
    }
    await execute(
      tx,
      "UPDATE hospital_intake_requests SET status=? WHERE id=?",
      [next, intakeId],
    );
    await audit(tx, u.id, next.toLowerCase(), "demo_hospital_intake", intakeId);
    await notify(
      tx,
      r.patientId,
      "Demo intake status updated",
      "Synthetic coordination state only; no real hospital admission or bed assignment.",
    );
  });
  send(res, null, "Demo intake status updated");
});
selfAccount.use(requireAuth);
selfAccount.get("/me/export", async (req, res) => {
  const u = current(req);
  const data: Record<string, unknown> = {
    account: u,
    exportedAt: new Date().toISOString(),
    scope:
      "Own account data only; no provider patient data, credential hashes or share tokens; attachments exported as metadata and downloaded individually",
  };
  // Read a consistent owner-scoped snapshot; bound each list, report limits explicitly.
  const result = await transaction(async (tx) => {
    const specs: [string, string, any[]][] = [
      [
        "ownFictionalDemographics",
        "SELECT avatar,training_dob AS trainingDob,gender,blood_group AS bloodGroup,height_cm AS heightCm,weight_kg AS weightKg,allergy_label AS allergyLabel,condition_label AS conditionLabel,history_label AS historyLabel,updated_at AS updatedAt FROM demo_patient_demographics WHERE patient_id=?",
        [u.id],
      ],
      [
        "ownFictionalIdentity",
        "SELECT fictional_alias AS alias,fictional_birth_date AS birthDate,fictional_phone AS phone,portrait,portrait_theme AS customPortraitTheme,portrait_style AS customPortraitStyle,portrait_accent AS customPortraitAccent,history_event AS historyEvent,history_date AS historyDate,updated_at AS updatedAt FROM demo_patient_identity WHERE patient_id=?",
        [u.id],
      ],
      [
        "ownFictionalProviderFeeExercises",
        "SELECT e.appointment_id AS appointmentId,e.profile_revision AS profileRevision,e.fee_paise AS feePaise,e.recorded_at AS recordedAt FROM demo_provider_fee_exercises e JOIN appointments a ON a.id=e.appointment_id JOIN doctors d ON d.id=e.doctor_id WHERE d.user_id=? ORDER BY e.recorded_at,e.appointment_id",
        [u.id],
      ],
      [
        "ownNavigationHelpHistory",
        "SELECT id,topic,response_version AS version,created_at AS createdAt FROM demo_navigation_queries WHERE user_id=? ORDER BY id",
        [u.id],
      ],
      [
        "ownBookingReviewReceipts",
        "SELECT r.appointment_id AS appointmentId,r.slot_id AS slotId,r.doctor_id AS doctorId,r.provider_name AS providerName,r.starts_at AS startsAt,r.ends_at AS endsAt,r.consultation_type AS consultationType,r.scope,CASE WHEN r.grant_id IS NULL OR EXISTS(SELECT 1 FROM demo_family_grants g WHERE g.id=r.grant_id AND g.delegate_id=r.patient_id AND g.revoked_at IS NULL AND g.expires_at>UTC_TIMESTAMP()) THEN r.family_name ELSE NULL END AS familyName,r.attachment_kind AS attachmentKind,r.booked_at AS bookedAt FROM demo_booking_reviews r WHERE r.patient_id=? AND r.appointment_id IS NOT NULL ORDER BY r.booked_at",
        [u.id],
      ],
      [
        "ownHospitalJourneys",
        "SELECT id,hospital_id AS hospitalId,status,revision,created_at AS createdAt,updated_at AS updatedAt FROM demo_hospital_journeys WHERE patient_id=? ORDER BY id",
        [u.id],
      ],
      [
        "ownHospitalJourneyEvents",
        "SELECT e.journey_id AS journeyId,e.revision,e.status,e.actor_role AS actorRole,e.created_at AS createdAt FROM demo_hospital_journey_events e JOIN demo_hospital_journeys j ON j.id=e.journey_id WHERE j.patient_id=? ORDER BY e.journey_id,e.revision",
        [u.id],
      ],
      [
        "ownLocalEventPreference",
        "SELECT enabled,automatic_enabled AS automatic,appointment_reminders_enabled AS appointmentReminders FROM demo_event_delivery_preferences WHERE user_id=?",
        [u.id],
      ],
      [
        "ownFictionalProviderAvailabilitySubscriptions",
        "SELECT doctor_id AS doctorId,created_at AS createdAt FROM demo_provider_availability_subscriptions WHERE patient_id=? ORDER BY doctor_id",
        [u.id],
      ],
      [
        "ownLocalEventHistory",
        "SELECT event_type AS event,status,attempts,created_at AS createdAt,updated_at AS updatedAt FROM demo_event_outbox WHERE user_id=? ORDER BY id",
        [u.id],
      ],
      [
        "ownAccessibilityAddressPreferences",
        "SELECT timezone,text_scale AS textScale,reduced_motion AS reducedMotion,high_contrast AS highContrast,address_city AS city,address_state AS state,address_pin AS pin,updated_at AS updatedAt FROM demo_patient_preferences WHERE patient_id=?",
        [u.id],
      ],
      [
        "accountActionMetadata",
        "SELECT purpose,expires_at AS expiresAt,consumed_at AS consumedAt,revoked_at AS revokedAt,created_at AS createdAt FROM account_action_tokens WHERE user_id=? ORDER BY id",
        [u.id],
      ],
      [
        "loginHistory",
        "SELECT event,device_label AS deviceLabel,created_at AS createdAt FROM login_history WHERE user_id=? ORDER BY id",
        [u.id],
      ],
      [
        "sessionMetadata",
        "SELECT device_label AS deviceLabel,created_at AS createdAt,last_seen_at AS lastSeenAt,expiry AS expiresAt,revoked_at AS revokedAt FROM sessions WHERE user_id=? ORDER BY created_at",
        [u.id],
      ],
      [
        "notificationPreferences",
        "SELECT unread_only AS unreadOnly,page_size AS pageSize FROM notification_preferences WHERE user_id=?",
        [u.id],
      ],
      [
        "notifications",
        "SELECT n.title,n.body,COALESCE(t.category,'general') AS category,n.read_at AS readAt,n.created_at AS createdAt FROM notification_events n LEFT JOIN demo_notification_event_types t ON t.notification_id=n.id WHERE n.user_id=? ORDER BY n.id",
        [u.id],
      ],
      [
        "ownSyntheticAppointmentReadReceipt",
        "SELECT appointment_id AS appointmentId,message_id AS messageId,updated_at AS updatedAt FROM demo_appointment_message_receipts WHERE user_id=? ORDER BY appointment_id",
        [u.id],
      ],
      [
        "ownSyntheticSupportReadReceipt",
        "SELECT ticket_id AS ticketId,message_id AS messageId,updated_at AS updatedAt FROM demo_support_message_receipts WHERE user_id=? ORDER BY ticket_id",
        [u.id],
      ],
      [
        "demoUiPreference",
        "SELECT language,updated_at AS updatedAt FROM demo_ui_preferences WHERE user_id=?",
        [u.id],
      ],
      [
        "ownSyntheticSecurityAlerts",
        "SELECT kind,device_label AS deviceLabel,created_at AS createdAt,read_at AS readAt FROM demo_security_alerts WHERE user_id=? ORDER BY id",
        [u.id],
      ],
      [
        "ownFictionalVaccinationPlans",
        "SELECT id,label,planned_date AS plannedDate,status,recorded_date AS recordedDate FROM demo_vaccination_plans WHERE patient_id=? ORDER BY id",
        [u.id],
      ],
      [
        "ownSyntheticPharmacyWishlist",
        "SELECT pharmacy_id AS pharmacyId,medicine_id AS medicineId,created_at AS createdAt FROM demo_pharmacy_wishlist WHERE patient_id=? ORDER BY pharmacy_id,medicine_id",
        [u.id],
      ],
      [
        "ownSyntheticPharmacyCart",
        "SELECT pharmacy_id AS pharmacyId,medicine_id AS medicineId,quantity FROM demo_pharmacy_cart WHERE patient_id=? ORDER BY pharmacy_id,medicine_id",
        [u.id],
      ],
      [
        "ownSyntheticPharmacyCheckoutItems",
        "SELECT c.id AS checkoutId,c.illustrative_total_paise AS illustrativeTotalPaise,i.request_id AS requestId,i.illustrative_unit_paise AS illustrativeUnitPaise,c.created_at AS createdAt FROM demo_pharmacy_checkouts c JOIN demo_pharmacy_checkout_items i ON i.checkout_id=c.id WHERE c.patient_id=? ORDER BY c.id,i.request_id",
        [u.id],
      ],
      [
        "ownSyntheticLabPackageBookings",
        "SELECT id,package_id AS packageId,lab_id AS labId,requested_date AS requestedDate,status,illustrative_price_paise AS illustrativePricePaise FROM demo_lab_package_bookings WHERE patient_id=? ORDER BY id",
        [u.id],
      ],
      [
        "ownSyntheticHospitalStaffPlacement",
        "SELECT hospital_id AS hospitalId,branch_id AS branchId,department_id AS departmentId,status,updated_at AS updatedAt FROM demo_hospital_staff_assignments WHERE staff_id=? ORDER BY hospital_id",
        [u.id],
      ],
      [
        "ownSyntheticNoteRevisions",
        "SELECT v.record_id AS recordId,v.revision,v.category,v.title,v.content,v.amended_at AS amendedAt FROM demo_record_note_revisions v JOIN medical_records r ON r.id=v.record_id WHERE r.patient_id=? AND r.created_by=r.patient_id ORDER BY v.record_id,v.revision",
        [u.id],
      ],
      [
        "ownSyntheticPolicyTracking",
        "SELECT id,insurer_id AS insurerId,reference,valid_from AS validFrom,valid_to AS validTo,renewal_reminder_date AS renewalReminderDate,status FROM demo_insurance_policies WHERE patient_id=? ORDER BY id",
        [u.id],
      ],
      [
        "ownSyntheticClaimTracking",
        "SELECT c.id,c.policy_id AS policyId,c.reference,c.scenario,c.status,c.created_at AS createdAt FROM demo_insurance_claims c JOIN demo_insurance_policies p ON p.id=c.policy_id WHERE p.patient_id=? ORDER BY c.id",
        [u.id],
      ],
      [
        "ownAuthoredConsultationRevisions",
        "SELECT v.draft_id AS draftId,v.revision,v.label,v.body AS text,v.created_at AS createdAt FROM demo_consultation_revisions v JOIN consultation_demo_notes d ON d.id=v.draft_id WHERE d.author_id=? AND d.is_demo=TRUE ORDER BY v.draft_id,v.revision",
        [u.id],
      ],
      [
        "ownAuthoredPrescriptionRevisions",
        "SELECT v.draft_id AS draftId,v.revision,v.label,v.body AS text,v.demo_item AS demoItem,v.created_at AS createdAt FROM demo_prescription_revisions v JOIN prescription_demo_drafts d ON d.id=v.draft_id WHERE d.author_id=? AND d.is_demo=TRUE ORDER BY v.draft_id,v.revision",
        [u.id],
      ],
      [
        "syntheticReadinessCard",
        "SELECT card_id AS cardId,know_emergency_number AS knowEmergencyNumber,know_contact_plan AS knowContactPlan,know_demo_limits AS knowDemoLimits,updated_at AS updatedAt FROM demo_readiness_cards WHERE patient_id=?",
        [u.id],
      ],
      [
        "demoContactPreferences",
        "SELECT contact_label AS contactLabel,relationship,contact_email AS contactEmail,preferred_contact AS preferredContact FROM demo_patient_contact_preferences WHERE patient_id=?",
        [u.id],
      ],
      [
        "ownSyntheticStockMovementMetadata",
        "SELECT batch_id AS batchId,action,quantity,balance_after AS balanceAfter,reason,created_at AS createdAt FROM demo_pharmacy_stock_movements WHERE actor_id=? ORDER BY id",
        [u.id],
      ],
      [
        "ownSyntheticLabSampleEvents",
        "SELECT request_id AS requestId,stage,created_at AS createdAt FROM demo_lab_sample_events WHERE actor_id=? ORDER BY id",
        [u.id],
      ],
      [
        "ownSyntheticShiftAssignments",
        "SELECT hospital_id AS hospitalId,shift_date AS shiftDate,start_time AS startTime,end_time AS endTime,status FROM demo_hospital_shifts WHERE staff_id=? ORDER BY id",
        [u.id],
      ],
      [
        "demoArticleLibrary",
        "SELECT article_id AS articleId,bookmarked,last_read_at AS readAt FROM demo_article_library WHERE user_id=? ORDER BY article_id",
        [u.id],
      ],
      [
        "demoReviewReports",
        "SELECT review_id AS reviewId,review_revision AS revision,reason,status,resolution,created_at AS createdAt FROM demo_review_reports WHERE reporter_id=? ORDER BY id",
        [u.id],
      ],
      [
        "ownDemoProviderReplies",
        "SELECT review_id AS reviewId,review_revision AS revision,reply_version AS replyVersion,reply_text AS replyText,status FROM demo_review_provider_replies WHERE author_id=? ORDER BY review_id,review_revision",
        [u.id],
      ],
      [
        "ownSupportWorkflow",
        "SELECT t.id AS ticketId,o.priority,o.escalation,o.assigned_worker_id IS NOT NULL AS assigned,o.updated_at AS updatedAt FROM demo_support_ticket_operations o JOIN support_tickets t ON t.id=o.ticket_id WHERE t.user_id=? ORDER BY t.id",
        [u.id],
      ],
      [
        "supportTickets",
        "SELECT subject,message,status,created_at AS createdAt FROM support_tickets WHERE user_id=? ORDER BY id",
        [u.id],
      ],
      [
        "supportMessages",
        "SELECT m.ticket_id AS ticketId,m.sender_role AS senderRole,m.body,m.created_at AS createdAt FROM support_messages m JOIN support_tickets t ON t.id=m.ticket_id WHERE t.user_id=? ORDER BY m.id",
        [u.id],
      ],
      [
        "organizationMemberships",
        "SELECT o.id,o.name,o.type,o.city,o.is_demo AS isDemo FROM organizations o JOIN organization_members m ON m.organization_id=o.id WHERE m.user_id=?",
        [u.id],
      ],
    ];
    if (u.role === "patient")
      specs.push(
        [
          "demoPaymentSimulations",
          "SELECT reference,amount_paise AS amountPaise,currency,status,created_at AS createdAt FROM demo_payment_simulations WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "demoAppointmentWaitlist",
          "SELECT id,doctor_id AS doctorId,requested_date AS requestedDate,status,created_at AS createdAt FROM demo_appointment_waitlist WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "demoAppointmentQueue",
          "SELECT q.id,q.appointment_id AS appointmentId,q.status,q.created_at AS createdAt FROM demo_appointment_queue q JOIN appointments a ON a.id=q.appointment_id WHERE a.patient_id=? ORDER BY q.id",
          [u.id],
        ],
        [
          "favoriteDoctors",
          "SELECT doctor_id AS doctorId,created_at AS createdAt FROM favorite_doctors WHERE patient_id=?",
          [u.id],
        ],
        [
          "favoriteHospitals",
          "SELECT hospital_id AS hospitalId,created_at AS createdAt FROM favorite_hospitals WHERE patient_id=?",
          [u.id],
        ],
        [
          "profile",
          "SELECT phone,city,preferred_language AS preferredLanguage FROM patient_profiles WHERE user_id=?",
          [u.id],
        ],
        [
          "appointments",
          "SELECT a.id,a.status,a.consultation_type AS consultationType,a.reason,sl.starts_at AS startsAt,sl.ends_at AS endsAt,d.user_id AS doctorAccountReference FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id WHERE a.patient_id=? ORDER BY a.id",
          [u.id],
        ],
        [
          "appointmentReschedules",
          "SELECT appointment_id AS appointmentId,previous_slot_id AS previousSlotId,new_slot_id AS newSlotId,created_at AS createdAt FROM appointment_reschedules WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "medicalNotes",
          "SELECT id,title,category,content,created_at AS createdAt FROM medical_records WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "recordAttachmentMetadata",
          "SELECT a.id,a.record_id AS recordId,a.file_name AS fileName,a.size_bytes AS sizeBytes,a.sha256,a.created_at AS createdAt FROM record_demo_attachments a WHERE a.owner_id=? ORDER BY a.id",
          [u.id],
        ],
        [
          "appointmentMessages",
          "SELECT m.appointment_id AS appointmentId,m.sender_role AS senderRole,m.body,m.created_at AS createdAt FROM appointment_messages m JOIN appointments a ON a.id=m.appointment_id WHERE a.patient_id=? ORDER BY m.id",
          [u.id],
        ],
        [
          "sharedDemoConsultationNotes",
          "SELECT n.appointment_id AS appointmentId,n.title,n.summary,n.created_at AS createdAt FROM consultation_demo_notes n JOIN appointments a ON a.id=n.appointment_id WHERE a.patient_id=? AND n.status='SHARED' ORDER BY n.id",
          [u.id],
        ],
        [
          "sharedDemoPrescriptionDrafts",
          "SELECT n.appointment_id AS appointmentId,n.label,n.demo_item AS demoItem,n.instructions,n.created_at AS createdAt FROM prescription_demo_drafts n JOIN appointments a ON a.id=n.appointment_id WHERE a.patient_id=? AND n.status='SHARED' ORDER BY n.id",
          [u.id],
        ],
        [
          "sharedDemoLabReports",
          "SELECT n.request_id AS requestId,n.title,n.summary,n.created_at AS createdAt FROM lab_demo_reports n JOIN lab_requests r ON r.id=n.request_id WHERE r.patient_id=? AND n.status='SHARED' ORDER BY n.id",
          [u.id],
        ],
        [
          "healthMeasurements",
          "SELECT metric,value,unit,source,measured_at AS measuredAt FROM health_measurements WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "demoHealthGoals",
          "SELECT id,metric,target,unit,direction,start_date AS startDate,end_date AS endDate,status,created_at AS createdAt,updated_at AS updatedAt FROM demo_health_goals WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "demoNotificationDeliveryPreferences",
          "SELECT reminder_delivery AS reminderDelivery,quiet_start AS quietStart,quiet_end AS quietEnd FROM demo_notification_delivery_preferences WHERE user_id=?",
          [u.id],
        ],
        [
          "reminders",
          "SELECT id,medicine_name AS medicineName,dose_text AS doseText,instructions,reminder_time AS reminderTime,start_date AS startDate,end_date AS endDate,enabled FROM medication_reminders WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "demoReminderSnoozes",
          "SELECT s.reminder_id AS reminderId,s.occurrence_date AS date,s.snoozed_until AS snoozedUntil FROM demo_reminder_snoozes s JOIN medication_reminders m ON m.id=s.reminder_id WHERE m.patient_id=? ORDER BY s.occurrence_date,s.reminder_id",
          [u.id],
        ],
        [
          "demoReminderRefills",
          "SELECT f.reminder_id AS reminderId,f.refill_due_date AS refillDueDate FROM demo_reminder_refills f JOIN medication_reminders m ON m.id=f.reminder_id WHERE m.patient_id=? ORDER BY f.reminder_id",
          [u.id],
        ],
        [
          "demoReminderDeliveryReceipts",
          "SELECT d.reminder_id AS reminderId,d.occurrence_date AS date,d.created_at AS createdAt FROM demo_reminder_delivery_receipts d JOIN medication_reminders m ON m.id=d.reminder_id WHERE m.patient_id=? ORDER BY d.occurrence_date,d.reminder_id",
          [u.id],
        ],
        [
          "medicationLogs",
          "SELECT l.reminder_id AS reminderId,l.occurrence_date AS date,l.status FROM medication_logs l JOIN medication_reminders m ON m.id=l.reminder_id WHERE m.patient_id=? ORDER BY l.occurrence_date",
          [u.id],
        ],
        [
          "consentGrants",
          "SELECT id,scope,expires_at AS expiresAt,revoked_at AS revokedAt FROM consent_records WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "familyProfiles",
          `SELECT ${familyProj} FROM family_profiles f WHERE f.owner_id=? ORDER BY f.id`,
          [u.id],
        ],
        [
          "passportShares",
          `SELECT ${passportProjection} FROM passport_shares p WHERE p.patient_id=? ORDER BY p.id`,
          [u.id],
        ],
        [
          "passportAccessEvents",
          "SELECT a.share_id AS shareId,a.accessed_at AS accessedAt FROM passport_access_events a JOIN passport_shares p ON p.id=a.share_id WHERE p.patient_id=? ORDER BY a.id",
          [u.id],
        ],
        [
          "demoPharmacyRequestHistory",
          "SELECT h.request_id AS requestId,h.previous_status AS previousStatus,h.status,h.created_at AS createdAt FROM demo_pharmacy_request_history h JOIN pharmacy_requests r ON r.id=h.request_id WHERE r.patient_id=? AND r.is_demo=TRUE ORDER BY h.id",
          [u.id],
        ],
        [
          "demoPharmacyRequests",
          "SELECT id,medicine_id AS medicineId,pharmacy_id AS pharmacyId,quantity,status FROM pharmacy_requests WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "demoLabRequests",
          "SELECT id,lab_id AS labId,test_id AS testId,requested_date AS requestedDate,status FROM lab_requests WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "demoInsuranceRequests",
          "SELECT id,provider_name AS providerName,policy_reference AS policyReference,description,status FROM insurance_requests WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "demoOrgApplications",
          "SELECT id,name,type,city,requested_role AS requestedRole,documents_note AS documentsNote,status FROM organization_applications WHERE applicant_id=? ORDER BY id",
          [u.id],
        ],
        [
          "demoReviews",
          "SELECT r.id,r.appointment_id AS appointmentId,r.doctor_id AS doctorId,r.rating,r.comment,r.status,COALESCE(v.revision,1) AS revision FROM demo_appointment_reviews r LEFT JOIN demo_review_revision_state v ON v.review_id=r.id WHERE r.patient_id=? ORDER BY r.id",
          [u.id],
        ],
        [
          "demoEmergencyExercises",
          "SELECT id,organization_id AS organizationId,scenario,status FROM demo_emergency_exercises WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "demoHospitalIntakes",
          "SELECT id,hospital_id AS hospitalId,bed_id AS bedId,requested_date AS requestedDate,notes,status FROM hospital_intake_requests WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
      );
    if (u.role === "patient" && u.isDemo)
      specs.push(
        [
          "ownExtraFictionalMeasurements",
          "SELECT id,metric,value,unit,measured_at AS measuredAt FROM demo_extra_measurements WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "ownPrivateMeasurementPreference",
          "SELECT cycle_enabled AS cycleEnabled FROM demo_private_measurement_preferences WHERE patient_id=?",
          [u.id],
        ],
        [
          "ownDescriptiveGoals",
          "SELECT id,metric,target,direction,start_date AS startDate,end_date AS endDate,status FROM demo_descriptive_goals WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "ownMeasurementReminders",
          "SELECT id,metric,reminder_time AS reminderTime,start_date AS startDate,end_date AS endDate,enabled FROM demo_measurement_reminders WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "ownMeasurementReminderReceipts",
          "SELECT d.reminder_id AS reminderId,d.occurrence_date AS occurrenceDate,d.notified_at AS notifiedAt,d.marked_at AS markedAt FROM demo_measurement_reminder_receipts d JOIN demo_measurement_reminders r ON r.id=d.reminder_id WHERE r.patient_id=? ORDER BY d.reminder_id,d.occurrence_date",
          [u.id],
        ],
        [
          "ownReminderExpiry",
          "SELECT e.reminder_id AS reminderId,e.expiry_date AS expiryDate FROM demo_reminder_expiry e JOIN medication_reminders r ON r.id=e.reminder_id WHERE r.patient_id=? ORDER BY e.reminder_id",
          [u.id],
        ],
        [
          "ownReminderImportProvenance",
          "SELECT e.reminder_id AS reminderId,e.source_draft_id AS sourceDraftId,e.source_revision AS sourceRevision,e.created_at AS createdAt FROM demo_reminder_imports e JOIN medication_reminders r ON r.id=e.reminder_id WHERE r.patient_id=? ORDER BY e.reminder_id",
          [u.id],
        ],
        [
          "ownFamilyGrantMetadata",
          "SELECT g.id,g.family_id AS familyId,g.expires_at AS expiresAt,g.revoked_at AS revokedAt FROM demo_family_grants g JOIN family_profiles f ON f.id=g.family_id WHERE f.owner_id=? ORDER BY g.id",
          [u.id],
        ],
        [
          "ownFamilyBookingMetadata",
          "SELECT b.appointment_id AS appointmentId,b.family_id AS familyId,b.created_at AS createdAt FROM demo_family_bookings b JOIN appointments a ON a.id=b.appointment_id WHERE a.patient_id=? ORDER BY b.appointment_id",
          [u.id],
        ],
        [
          "ownFamilyMarkerMetadata",
          "SELECT m.id,m.family_id AS familyId,m.kind,m.planned_date AS plannedDate,m.status FROM demo_family_schedule_markers m JOIN family_profiles f ON f.id=m.family_id WHERE f.owner_id=? ORDER BY m.id",
          [u.id],
        ],
      );
    if (u.isDemo)
      specs.push(
        [
          "ownFictionalNewsletterConsent",
          "SELECT subscribed,consented_at AS consentedAt,unsubscribed_at AS unsubscribedAt FROM demo_newsletter_preferences WHERE user_id=?",
          [u.id],
        ],
        [
          "ownServiceFeedbackReports",
          "SELECT review_id AS reviewId,revision,reason,status FROM demo_service_feedback_reports WHERE reporter_id=? ORDER BY id",
          [u.id],
        ],
        [
          "ownServiceFeedbackReplies",
          "SELECT review_id AS reviewId,revision,comment,status FROM demo_service_feedback_replies WHERE author_id=? ORDER BY review_id",
          [u.id],
        ],
      );
    if (u.isDemo && u.role === "patient")
      specs.push([
        "ownServiceFeedback",
        "SELECT id,kind,organization_id AS organizationId,COALESCE(pharmacy_request_id,lab_request_id,intake_id) AS serviceId,rating,comment,status,revision FROM demo_service_feedback WHERE patient_id=? ORDER BY id",
        [u.id],
      ]);
    if (u.isDemo && u.role === "doctor")
      specs.push([
        "ownFictionalProviderPresentation",
        "SELECT m.revision,m.review_status AS reviewStatus,m.proposed_specialty_id AS proposedSpecialtyId,m.proposed_city AS proposedCity,m.proposed_bio AS proposedBio,m.illustrative_fee_paise AS consultationFeePaise,m.consultation_types AS consultationTypes,m.languages,m.accessibility,m.qualifications,m.affiliation_id AS affiliationId,m.reviewed_at AS reviewedAt FROM demo_provider_training_profiles m JOIN doctors d ON d.id=m.doctor_id WHERE d.user_id=?",
        [u.id],
      ]);
    if (u.isDemo && (u.role === "doctor" || u.role === "patient"))
      specs.push([
        "ownFictionalCoordinationPlans",
        "SELECT cp.id,cp.kind,cp.source_appointment_id AS sourceAppointmentId,cp.target_doctor_id AS targetDoctorId,cp.slot_id AS slotId,cp.consultation_type AS consultationType,cp.status,cp.booked_appointment_id AS bookedAppointmentId FROM demo_provider_coordination_plans cp JOIN appointments a ON a.id=cp.source_appointment_id JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id WHERE " +
          (u.role === "doctor" ? "d.user_id=?" : "a.patient_id=?") +
          " ORDER BY cp.id",
        [u.id],
      ]);
    if (u.isDemo && u.role === "patient")
      specs.push(
        [
          "ownFictionalInvoiceExercises",
          "SELECT id,reference,status,line_label AS lineLabel,quantity,unit_paise AS unitPaise,total_paise AS totalPaise,currency,payment_simulation_id AS paymentSimulationId,created_at AS createdAt,updated_at AS updatedAt FROM demo_training_invoices WHERE patient_id=? ORDER BY id",
          [u.id],
        ],
        [
          "ownFictionalInvoiceEvents",
          "SELECT e.invoice_id AS invoiceId,e.status,e.created_at AS createdAt FROM demo_training_invoice_events e JOIN demo_training_invoices i ON i.id=e.invoice_id WHERE i.patient_id=? ORDER BY e.id",
          [u.id],
        ],
      );
    if (u.isDemo)
      specs.push(
        [
          "ownFictionalPublicSearchRecents",
          "SELECT category,item_id AS itemId,saved_at AS savedAt FROM demo_public_search_recents WHERE user_id=? ORDER BY saved_at,category,item_id",
          [u.id],
        ],
        [
          "ownRealtimeNotificationPreference",
          "SELECT enabled FROM demo_realtime_notification_preferences WHERE user_id=?",
          [u.id],
        ],
      );
    if (u.isDemo && u.role === "patient")
      specs.push([
        "ownCopiedFictionalInstructionMetadata",
        "SELECT c.reminder_id AS reminderId,c.source_item AS sourceItem,c.source_instructions AS sourceInstructions,c.copied_at AS copiedAt FROM demo_reminder_instruction_copies c JOIN medication_reminders r ON r.id=c.reminder_id WHERE r.patient_id=? ORDER BY c.reminder_id",
        [u.id],
      ]);
    if (u.isDemo)
      specs.push([
        "ownSyntheticAdministrativeStatusHistory",
        "SELECT revision,action,reason,created_at AS createdAt FROM demo_admin_account_events WHERE user_id=? ORDER BY revision",
        [u.id],
      ]);
    const limited: string[] = [];
    for (const [key, query, args] of specs) {
      const result = await rows(tx, query + " LIMIT 1001", args);
      if (result.length > 1000) limited.push(key);
      data[key] = result.slice(0, 1000);
    }
    data.limitedSections = limited;
    await audit(tx, u.id, "export", "self_account", u.id);
    return data;
  });
  res.set("Cache-Control", "no-store");
  send(res, result, "Own-account snapshot exported; see limitedSections");
});
selfAccount.post("/me/deactivate", async (req, res) => {
  const u = current(req);
  const b = z
    .object({
      password: z
        .string()
        .min(1)
        .max(72)
        .refine((x) => Buffer.byteLength(x, "utf8") <= 72),
      confirm: z.literal("DEACTIVATE"),
    })
    .strict()
    .parse(req.body);
  if (u.role !== "patient")
    fail(
      403,
      "Provider and administrator account deactivation requires supervised review",
    );
  await transaction(async (tx) => {
    const [account] = await rows<{ hash: string }>(
      tx,
      "SELECT password_hash AS hash FROM users WHERE id=? AND is_active=TRUE FOR UPDATE",
      [u.id],
    );
    if (!account || !(await bcrypt.compare(b.password, account.hash)))
      fail(401, "Password did not match");
    const [blocked] = await rows<{ n: number }>(
      tx,
      "SELECT ((SELECT COUNT(*) FROM appointments a JOIN appointment_slots s ON s.id=a.slot_id WHERE a.patient_id=? AND a.active_slot IS NOT NULL AND s.ends_at>UTC_TIMESTAMP())+(SELECT COUNT(*) FROM pharmacy_requests WHERE patient_id=? AND status='REQUESTED')+(SELECT COUNT(*) FROM lab_requests WHERE patient_id=? AND status='REQUESTED')+(SELECT COUNT(*) FROM insurance_requests WHERE patient_id=? AND status='REQUESTED')+(SELECT COUNT(*) FROM organization_applications WHERE applicant_id=? AND status='REQUESTED')+(SELECT COUNT(*) FROM hospital_intake_requests WHERE patient_id=? AND status IN ('REQUESTED','RESERVED'))+(SELECT COUNT(*) FROM demo_insurance_claims c JOIN demo_insurance_policies p ON p.id=c.policy_id WHERE p.patient_id=? AND c.status IN ('REQUESTED','NEEDS_INFORMATION'))+(SELECT COUNT(*) FROM demo_lab_package_bookings WHERE patient_id=? AND status='REQUESTED')+(SELECT COUNT(*) FROM demo_hospital_journeys WHERE active_patient=?)) AS n",
      [u.id, u.id, u.id, u.id, u.id, u.id, u.id, u.id, u.id],
    );
    if (Number(blocked?.n || 0) > 0)
      fail(409, "Resolve active appointments or requests before deactivation");
    await execute(
      tx,
      "UPDATE demo_appointment_waitlist SET status='CANCELLED' WHERE patient_id=? AND status IN ('WAITING','REVIEWED')",
      [u.id],
    );
    await execute(
      tx,
      "UPDATE demo_appointment_queue q JOIN appointments a ON a.id=q.appointment_id SET q.status='CANCELLED' WHERE a.patient_id=? AND q.status IN ('WAITING','CALLED')",
      [u.id],
    );
    await execute(
      tx,
      "UPDATE account_action_tokens SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE user_id=? AND consumed_at IS NULL",
      [u.id],
    );
    await execute(
      tx,
      "DELETE sc FROM support_demo_scope sc JOIN support_tickets t ON t.id=sc.ticket_id WHERE t.user_id=?",
      [u.id],
    );
    await execute(
      tx,
      "UPDATE demo_support_ticket_operations SET assigned_worker_id=NULL WHERE assigned_worker_id=?",
      [u.id],
    );
    await execute(
      tx,
      "UPDATE demo_checkin_tokens t JOIN appointments a ON a.id=t.appointment_id SET t.revoked_at=COALESCE(t.revoked_at,UTC_TIMESTAMP()) WHERE a.patient_id=? AND t.consumed_at IS NULL",
      [u.id],
    );
    await execute(
      tx,
      "UPDATE demo_hospital_staff_assignments SET status='RELEASED' WHERE staff_id=? AND status='ACTIVE'",
      [u.id],
    );
    if (u.isDemo) {
      await execute(
        tx,
        "DELETE FROM demo_public_search_recents WHERE user_id=?",
        [u.id],
      );
      await execute(
        tx,
        "UPDATE demo_event_delivery_preferences SET enabled=FALSE,automatic_enabled=FALSE,appointment_reminders_enabled=FALSE WHERE user_id=?",
        [u.id],
      );
      await execute(
        tx,
        "DELETE FROM demo_provider_availability_subscriptions WHERE patient_id=?",
        [u.id],
      );
      await execute(
        tx,
        "UPDATE demo_event_outbox SET status='CANCELLED' WHERE user_id=? AND status IN ('PENDING','RETRY')",
        [u.id],
      );
      await execute(
        tx,
        "UPDATE demo_realtime_notification_preferences SET enabled=FALSE WHERE user_id=?",
        [u.id],
      );
    }
    if (u.isDemo)
      await execute(
        tx,
        "UPDATE demo_provider_coordination_plans cp JOIN appointments a ON a.id=cp.source_appointment_id SET cp.status='CANCELLED',cp.updated_at=UTC_TIMESTAMP() WHERE a.patient_id=? AND cp.status='PROPOSED'",
        [u.id],
      );
    if (u.isDemo)
      await execute(
        tx,
        "UPDATE demo_newsletter_preferences SET subscribed=FALSE,unsubscribed_at=UTC_TIMESTAMP() WHERE user_id=? AND subscribed=TRUE",
        [u.id],
      );
    if (u.isDemo)
      await execute(
        tx,
        "UPDATE demo_family_grants g JOIN family_profiles f ON f.id=g.family_id SET g.revoked_at=COALESCE(g.revoked_at,UTC_TIMESTAMP()) WHERE f.owner_id=? OR g.delegate_id=?",
        [u.id, u.id],
      );
    await execute(tx, "UPDATE users SET is_active=FALSE WHERE id=?", [u.id]);
    await execute(
      tx,
      "UPDATE sessions SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE user_id=?",
      [u.id],
    );
    await execute(
      tx,
      "UPDATE passport_shares SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE patient_id=?",
      [u.id],
    );
    await execute(
      tx,
      "UPDATE consent_records SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP()) WHERE patient_id=?",
      [u.id],
    );
    await audit(tx, u.id, "deactivate", "self_account", u.id);
  });
  const cookie = {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/api/v1",
  };
  res.clearCookie("ms_access", cookie);
  res.clearCookie("ms_refresh", cookie);
  send(
    res,
    null,
    "Account deactivated and all sessions revoked. Records retained; no deletion claimed.",
  );
});

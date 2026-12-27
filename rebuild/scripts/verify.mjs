import { db } from "./db.mjs";
const c = await db();
try {
  for (const table of [
    "schema_migrations",
    "sessions",
    "login_history",
    "favorite_doctors",
    "favorite_hospitals",
    "demo_appointment_waitlist",
    "demo_appointment_queue",
    "notification_preferences",
    "demo_payment_simulations",
    "account_action_tokens",
    "demo_provider_leaves",
    "demo_mfa_credentials",
    "demo_mfa_backup_codes",
    "users",
    "specialties",
    "doctors",
    "appointment_slots",
    "appointments",
    "medical_records",
    "health_measurements",
    "organizations",
    "organization_members",
    "medicines",
    "pharmacy_catalog",
    "lab_tests",
    "lab_catalog",
    "pharmacy_requests",
    "lab_requests",
    "insurance_requests",
    "organization_applications",
    "appointment_reschedules",
    "family_profiles",
    "passport_shares",
    "passport_access_events",
    "hospital_wards",
    "hospital_beds",
    "hospital_intake_requests",
    "appointment_messages",
    "consultation_demo_notes",
    "prescription_demo_drafts",
    "lab_demo_reports",
    "support_demo_scope",
    "support_messages",
    "record_demo_attachments",
    "demo_help_articles",
    "demo_appointment_reviews",
    "demo_emergency_exercises",
  ]) {
    const [rows] = await c.query("SELECT COUNT(*) AS count FROM " + table);
    console.log(table, rows[0].count);
  }
} finally {
  await c.end();
}

import { db } from "./db.mjs";
const c = await db();
try {
  for (const table of [
    "schema_migrations",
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
  ]) {
    const [rows] = await c.query("SELECT COUNT(*) AS count FROM " + table);
    console.log(table, rows[0].count);
  }
} finally {
  await c.end();
}

import { db } from "./db.mjs";
import bcrypt from "bcryptjs";
if (
  process.env.NODE_ENV === "production" ||
  process.env.ENABLE_DEMO_DATA !== "true" ||
  !process.env.DEMO_PASSWORD ||
  process.env.DEMO_PASSWORD.length < 12
)
  throw new Error(
    "Demo seeding requires non-production, ENABLE_DEMO_DATA=true, and DEMO_PASSWORD of >=12 characters",
  );
const c = await db();
try {
  await c.beginTransaction();
  const hash = await bcrypt.hash(process.env.DEMO_PASSWORD, 12);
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
  ];
  for (const role of roles) {
    const email = role + "@demo.invalid";
    const name = "Demo " + role.replaceAll("_", " ");
    await c.execute(
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE email=email",
      [email, hash, name, role],
    );
  }
  const [[p]] = await c.execute(
    "SELECT id FROM users WHERE email=? AND is_demo=TRUE",
    ["patient@demo.invalid"],
  );
  const [[d]] = await c.execute(
    "SELECT id FROM users WHERE email=? AND is_demo=TRUE",
    ["doctor@demo.invalid"],
  );
  await c.execute(
    "INSERT IGNORE INTO patient_profiles(user_id,city) VALUES(?,?)",
    [p.id, "Pune (demo)"],
  );
  const [[s]] = await c.execute(
    "SELECT id FROM specialties WHERE name='General Practice'",
  );
  await c.execute(
    "INSERT INTO doctors(user_id,specialty_id,bio,city,verified,is_demo) VALUES(?,?,?,?,FALSE,TRUE) ON DUPLICATE KEY UPDATE user_id=user_id",
    [
      d.id,
      s.id,
      "Synthetic educational profile. Not a real practitioner.",
      "Pune",
    ],
  );
  const [[d2]] = await c.execute("SELECT id FROM doctors WHERE user_id=?", [
    d.id,
  ]);
  for (let i = 1; i <= 7; i++) {
    await c.execute(
      "INSERT IGNORE INTO appointment_slots(doctor_id,starts_at,ends_at) VALUES(?,TIMESTAMP(DATE_ADD(UTC_DATE(),INTERVAL ? DAY),'09:00:00'),TIMESTAMP(DATE_ADD(UTC_DATE(),INTERVAL ? DAY),'09:30:00'))",
      [d2.id, i, i],
    );
  }
  await c.commit();
  console.log(
    "Synthetic development accounts and slots seeded (never publish).",
  );
} catch (e) {
  await c.rollback();
  throw e;
} finally {
  await c.end();
}

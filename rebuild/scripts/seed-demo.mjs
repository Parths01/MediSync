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
  const [[lock]] = await c.query(
    "SELECT GET_LOCK(CONCAT(DATABASE(),':demo_seed'),10) AS acquired",
  );
  if (lock.acquired !== 1) throw new Error("Demo seed already running");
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
  // Dedicated unverified synthetic account makes local verification exercise
  // possible without altering any real user or resetting an existing verified state.
  await c.execute(
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',TRUE,NULL) ON DUPLICATE KEY UPDATE email=email",
    ["verification_patient@demo.invalid", hash, "Demo verification patient"],
  );
  const [[verificationPatient]] = await c.execute(
    "SELECT id FROM users WHERE email='verification_patient@demo.invalid' AND is_demo=TRUE",
  );
  await c.execute(
    "INSERT IGNORE INTO patient_profiles(user_id,city) VALUES(?,?)",
    [verificationPatient.id, "Pune (demo)"],
  );
  await c.execute(
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',TRUE,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE email=email",
    ["mfa_patient@demo.invalid", hash, "Demo MFA patient"],
  );
  const [[mfaPatient]] = await c.execute(
    "SELECT id FROM users WHERE email='mfa_patient@demo.invalid' AND is_demo=TRUE",
  );
  await c.execute(
    "INSERT IGNORE INTO patient_profiles(user_id,city) VALUES(?,?)",
    [mfaPatient.id, "Pune (demo)"],
  );
  // Dedicated fictional governance browser fixture; deliberately has no
  // organizations, active exercises or other linked workflows.
  await c.execute(
    "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'patient',TRUE,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE email=email",
    ["governance_patient@demo.invalid", hash, "Demo governance patient"],
  );
  const [[governancePatient]] = await c.execute(
    "SELECT id FROM users WHERE email='governance_patient@demo.invalid' AND is_demo=TRUE",
  );
  await c.execute(
    "INSERT IGNORE INTO patient_profiles(user_id,city) VALUES(?,?)",
    [governancePatient.id, "Pune (demo)"],
  );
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
  const organizations = [
    [
      "Demo City Hospital",
      "hospital",
      ["doctor", "hospital_admin", "receptionist"],
    ],
    ["Demo Learning Pharmacy", "pharmacy", ["pharmacist"]],
    ["Demo Testing Laboratory", "laboratory", ["lab_technician"]],
    ["Demo Transit Agency", "ambulance", ["ambulance_operator"]],
    ["Demo Assurance", "insurer", ["insurance_manager"]],
  ];
  const orgByType = {};
  for (const [name, type, memberRoles] of organizations) {
    // Only synthetic records, and only exact seeded name/type pairs.
    let [[org]] = await c.execute(
      "SELECT id FROM organizations WHERE name=? AND type=? AND is_demo=TRUE LIMIT 1 FOR UPDATE",
      [name, type],
    );
    if (!org) {
      const [ins] = await c.execute(
        "INSERT INTO organizations(name,type,city,verified,is_demo) VALUES(?,?,?,FALSE,TRUE)",
        [name, type, "Pune"],
      );
      org = { id: ins.insertId };
    }
    orgByType[type] = org.id;
    for (const role of memberRoles) {
      const [[u]] = await c.execute(
        "SELECT id FROM users WHERE email=? AND role=? AND is_demo=TRUE",
        [role + "@demo.invalid", role],
      );
      await c.execute(
        "INSERT IGNORE INTO organization_members(organization_id,user_id) VALUES(?,?)",
        [org.id, u.id],
      );
    }
  }
  await c.execute(
    "UPDATE doctors SET organization_id=? WHERE user_id=? AND is_demo=TRUE",
    [orgByType.hospital, d.id],
  );
  for (const [name, category, restricted] of [
    ["Demo first-aid pack", "Educational example", false],
    ["Demo prescription-only item", "Restricted example", true],
  ]) {
    await c.execute(
      "INSERT IGNORE INTO medicines(name,category,prescription_required,is_demo,source_reference) VALUES(?,?,?,TRUE,'Synthetic seed; no real medication')",
      [name, category, restricted],
    );
    const [[item]] = await c.execute(
      "SELECT id FROM medicines WHERE name=? AND is_demo=TRUE",
      [name],
    );
    await c.execute(
      "INSERT IGNORE INTO pharmacy_catalog(pharmacy_id,medicine_id) VALUES(?,?)",
      [orgByType.pharmacy, item.id],
    );
  }
  for (const name of [
    "Demo sample processing exercise",
    "Demo laboratory workflow exercise",
  ]) {
    await c.execute(
      "INSERT IGNORE INTO lab_tests(name,category,is_demo,source_reference) VALUES(?,'Educational example',TRUE,'Synthetic seed; no clinical test')",
      [name],
    );
    const [[item]] = await c.execute(
      "SELECT id FROM lab_tests WHERE name=? AND is_demo=TRUE",
      [name],
    );
    await c.execute(
      "INSERT IGNORE INTO lab_catalog(lab_id,test_id) VALUES(?,?)",
      [orgByType.laboratory, item.id],
    );
  }
  await c.execute(
    "INSERT IGNORE INTO hospital_wards(hospital_id,name) VALUES(?,?)",
    [orgByType.hospital, "Demo General Ward"],
  );
  const [[ward]] = await c.execute(
    "SELECT id FROM hospital_wards WHERE hospital_id=? AND name=? AND is_demo=TRUE",
    [orgByType.hospital, "Demo General Ward"],
  );
  for (const [label, type] of [
    ["DEMO-G01", "general"],
    ["DEMO-G02", "general"],
    ["DEMO-P01", "private"],
  ]) {
    await c.execute(
      "INSERT IGNORE INTO hospital_beds(ward_id,bed_label,bed_type) VALUES(?,?,?)",
      [ward.id, label, type],
    );
  }
  // Illustrative city-center exercise anchors. They are not clinic or user coordinates.
  for (const [city, latitude, longitude] of [
    ["Pune", 18.52, 73.86],
    ["Mumbai", 19.08, 72.88],
    ["Delhi", 28.61, 77.21],
    ["Bengaluru", 12.97, 77.59],
    ["Hyderabad", 17.39, 78.49],
    ["Chennai", 13.08, 80.27],
    ["Nagpur", 21.15, 79.09],
    ["Ahmedabad", 23.03, 72.58],
    ["Kolkata", 22.57, 88.36],
  ])
    await c.execute(
      "INSERT IGNORE INTO demo_search_city_anchors(city,latitude,longitude) VALUES(?,?,?)",
      [city, latitude, longitude],
    );
  await c.commit();
  console.log(
    "Synthetic development accounts and slots seeded (never publish).",
  );
} catch (e) {
  await c.rollback();
  throw e;
} finally {
  try {
    await c.query("SELECT RELEASE_LOCK(CONCAT(DATABASE(),':demo_seed'))");
  } finally {
    await c.end();
  }
}

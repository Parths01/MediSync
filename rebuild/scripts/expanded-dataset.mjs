// Deterministic, original fictional fixture generator. No external data or credentials.
import { createHash } from "node:crypto";
import {
  arraySpecs,
  expectedLabel,
  fixtures,
  cities,
  specialties,
  SCHEMA_VERSION,
  validateDataset,
} from "./dataset-schema.mjs";
const DAY = 86400000;
export const EXPANDED_SOURCE = "medisync-original-expanded-generator-v1";
const DATASET_ID = "demo_dataset_820001";
const seq = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const suffix = (i) => String(820001 + i).padStart(6, "0");
const id = (key, i) => arraySpecs[key].prefix + "_" + suffix(i);
const own = (key, i, extra) => ({ id: id(key, i), isDemo: true, ...extra });
const hash = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const canonical = (x) =>
  Array.isArray(x)
    ? x.map(canonical)
    : x && typeof x === "object"
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, canonical(x[k])]),
        )
      : x;
export const manifestChecksum = (x) => hash(canonical(x));
export function expandedDataset(referenceDate) {
  if (
    typeof referenceDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(referenceDate)
  )
    throw Error("EXPANDED_REFERENCE_DATE_REQUIRED");
  const start = Date.parse(referenceDate + "T00:00:00Z");
  if (
    !Number.isFinite(start) ||
    new Date(start).toISOString().slice(0, 10) !== referenceDate
  )
    throw Error("EXPANDED_REFERENCE_DATE_INVALID");
  const at = (d, h = 9, m = 0) =>
    new Date(start + d * DAY + h * 3600000 + m * 60000)
      .toISOString()
      .replace(".000Z", "Z");
  const org = (key, n) =>
    seq(n, (i) =>
      own(key, i, {
        name: expectedLabel(key, id(key, i)),
        city: cities[i % cities.length],
      }),
    );
  const base = {
    schemaVersion: SCHEMA_VERSION,
    datasetId: DATASET_ID,
    isDemo: true,
    referenceDate,
    patients: seq(100, (i) =>
      own("patients", i, {
        email: id("patients", i) + "@demo.invalid",
        displayName: expectedLabel("patients", id("patients", i)),
        city: cities[i % cities.length],
        preferredLanguage: ["en", "hi", "mr", "gu"][i % 4],
      }),
    ),
    doctors: seq(30, (i) =>
      own("doctors", i, {
        email: id("doctors", i) + "@demo.invalid",
        displayName: expectedLabel("doctors", id("doctors", i)),
        city: cities[i % 10],
        hospitalId: id("hospitals", i % 10),
        specialty: specialties[i % specialties.length],
        bio: fixtures.doctorBio,
        consultationFeePaise: 0,
      }),
    ),
    hospitals: org("hospitals", 10),
    pharmacies: org("pharmacies", 10),
    laboratories: org("laboratories", 10),
    insurers: org("insurers", 5),
    appointment_slots: seq(200, (i) => {
      const past = i < 100,
        n = i % 100,
        d = (past ? -1 : 1) * (1 + Math.floor(n / 30));
      return own("appointment_slots", i, {
        doctorId: id("doctors", n % 30),
        startsAt: at(d, 9),
        endsAt: at(d, 9, 30),
        enabled: true,
      });
    }),
    appointments: seq(200, (i) =>
      own("appointments", i, {
        patientId: id("patients", i % 100),
        slotId: id("appointment_slots", i),
        consultationType: i % 2 ? "online" : "in_person",
        status: i < 100 ? "COMPLETED" : "PENDING",
        reason: fixtures.appointmentReason,
      }),
    ),
    lab_test_catalog: seq(20, (i) =>
      own("lab_test_catalog", i, {
        laboratoryId: id("laboratories", i % 10),
        name: expectedLabel("lab_test_catalog", id("lab_test_catalog", i)),
        category: "Educational example",
      }),
    ),
    medicine_catalog: seq(20, (i) =>
      own("medicine_catalog", i, {
        pharmacyId: id("pharmacies", i % 10),
        name: expectedLabel("medicine_catalog", id("medicine_catalog", i)),
        category: i % 2 ? "Restricted example" : "Educational example",
        prescriptionRequired: Boolean(i % 2),
      }),
    ),
    health_logs: seq(100, (i) =>
      own("health_logs", i, {
        patientId: id("patients", i),
        metric: "steps",
        unit: "steps",
        value: 100 + i,
        measuredAt: at(-1, 8),
      }),
    ),
    support_tickets: seq(10, (i) =>
      own("support_tickets", i, {
        patientId: id("patients", i),
        subject: fixtures.supportSubject,
        message: fixtures.supportMessage,
        status: "OPEN",
        shareWithSupport: false,
      }),
    ),
    help_articles: Object.entries(fixtures.articleTemplates).map(
      ([category, t], i) =>
        own("help_articles", i, {
          title: t.title + " " + suffix(i),
          summary: t.summary,
          body: t.body,
          category,
          status: "DRAFT",
        }),
    ),
    reviews: seq(10, (i) =>
      own("reviews", i, {
        appointmentId: id("appointments", i),
        rating: 1 + (i % 5),
        comment: fixtures.reviewComment,
        status: "PENDING",
      }),
    ),
  };
  const safe = validateDataset(base);
  if (!safe.ok)
    throw Error("EXPANDED_BASE_CONTRACT_INVALID:" + safe.issueCount);
  const extras = {
    labStaff: seq(10, (i) => ({
      id: "demo_exp_staff_" + suffix(i),
      isDemo: true,
      labId: id("laboratories", i),
      email: "demo_exp_staff_" + suffix(i) + "@demo.invalid",
      displayName: "Demo expanded lab staff " + suffix(i),
    })),
    prescriptions: seq(100, (i) => ({
      id: "demo_exp_prescription_" + suffix(i),
      isDemo: true,
      appointmentId: id("appointments", i),
      label: "Demo educational draft " + suffix(i),
      demoItem: "Demo fictional item",
      instructions:
        "Demo platform exercise only; no medication, dose, treatment or timing.",
      status: "DRAFT",
    })),
    reports: seq(100, (i) => ({
      id: "demo_exp_report_" + suffix(i),
      requestId: "demo_exp_lab_request_" + suffix(i),
      isDemo: true,
      patientId: id("patients", i),
      labId: id("laboratories", i % 10),
      testId: id("lab_test_catalog", i % 20),
      staffId: "demo_exp_staff_" + suffix(i % 10),
      requestedDate: at(-1).slice(0, 10),
      title: "Demo fictional report metadata " + suffix(i),
      summary:
        "Synthetic workflow metadata only. No sample, diagnosis, result, or treatment.",
      status: "DRAFT",
    })),
    transactions: seq(100, (i) => ({
      id: "demo_exp_payment_" + suffix(i),
      isDemo: true,
      patientId: id("patients", i),
      reference:
        "DEMO-" +
        hash(DATASET_ID + ":" + i)
          .slice(0, 24)
          .toUpperCase(),
      status: i % 2 ? "SIMULATED_DECLINED" : "SIMULATED_SUCCESS",
      amountPaise: 10000,
      currency: "INR",
    })),
    notifications: seq(50, (i) => ({
      id: "demo_exp_notification_" + suffix(i),
      isDemo: true,
      patientId: id("patients", i),
      title: "Fictional training update",
      body: "Synthetic workflow notification only; no actual care, payment or dispatch.",
    })),
  };
  const counts = {
    patients: 100,
    doctors: 30,
    hospitals: 10,
    pharmacies: 10,
    laboratories: 10,
    appointments: 200,
    prescriptions: 100,
    medicalReports: 100,
    transactions: 100,
    notifications: 50,
    labRequests: 100,
    labStaff: 10,
  };
  return {
    format: "medisync-expanded-fixture/1",
    isDemo: true,
    source: {
      id: EXPANDED_SOURCE,
      kind: "LOCAL_FICTIONAL_GENERATOR",
      permission: "ORIGINAL_SYNTHETIC_ONLY",
      licenseNote:
        "Original fictional training data; no external source or actual patient material.",
      sourceUrl: null,
      referenceDate,
    },
    base,
    extras,
    counts,
  };
}
export function validateExpanded(input) {
  try {
    if (
      !input ||
      input.format !== "medisync-expanded-fixture/1" ||
      input.isDemo !== true
    )
      throw Error();
    const expected = expandedDataset(input.source?.referenceDate);
    if (manifestChecksum(input) !== manifestChecksum(expected)) throw Error();
    return {
      ok: true,
      manifest: expected,
      checksum: manifestChecksum(expected),
      counts: expected.counts,
      baseRows: validateDataset(expected.base).totalRows,
      extraRows: 460,
    };
  } catch {
    return { ok: false, code: "EXPANDED_MANIFEST_MISMATCH" };
  }
}
const targets = {
  lab_staff: "users",
  educational_draft: "prescription_demo_drafts",
  lab_request: "lab_requests",
  educational_report: "lab_demo_reports",
  payment_exercise: "demo_payment_simulations",
  notification: "notification_events",
};
export async function verifyExpandedReceipt(c, expanded) {
  const [[receipt]] = await c.execute(
    "SELECT manifest_checksum AS checksum,base_rows AS baseRows,extra_rows AS extraRows FROM demo_expanded_dataset_runs WHERE dataset_id=? FOR UPDATE",
    [expanded.manifest.base.datasetId],
  );
  if (
    !receipt ||
    receipt.checksum !== expanded.checksum ||
    Number(receipt.baseRows) !== expanded.baseRows ||
    Number(receipt.extraRows) !== expanded.extraRows
  )
    throw Error("EXPANDED_RECEIPT_MISMATCH");
  const [[base]] = await c.execute(
    "SELECT COUNT(*) AS n FROM demo_dataset_entities WHERE dataset_id=?",
    [expanded.manifest.base.datasetId],
  );
  if (Number(base.n) !== expanded.baseRows)
    throw Error("EXPANDED_BASE_MAPPING_DRIFT");
  const expected = {
    lab_staff: 10,
    educational_draft: 100,
    lab_request: 100,
    educational_report: 100,
    payment_exercise: 100,
    notification: 50,
  };
  for (const [kind, table] of Object.entries(targets)) {
    const [[row]] = await c.execute(
      `SELECT COUNT(*) AS n FROM demo_expanded_dataset_entities e JOIN ${table} t ON t.id=e.internal_id WHERE e.dataset_id=? AND e.kind=?`,
      [expanded.manifest.base.datasetId, kind],
    );
    if (Number(row.n) !== expected[kind]) throw Error("EXPANDED_MAPPING_DRIFT");
  }

  const m = expanded.manifest,
    ds = m.base.datasetId;
  const [[source]] = await c.execute(
    "SELECT s.source_kind,s.permission_scope,s.license_note FROM demo_expanded_dataset_runs r JOIN demo_local_dataset_sources s ON s.source_id=r.source_id WHERE r.dataset_id=? AND s.source_id=?",
    [ds, m.source.id],
  );
  if (
    !source ||
    source.source_kind !== m.source.kind ||
    source.permission_scope !== m.source.permission ||
    source.license_note !== m.source.licenseNote
  )
    throw Error("EXPANDED_SOURCE_DRIFT");
  const [baseMaps] = await c.execute(
    "SELECT external_id,internal_id FROM demo_dataset_entities WHERE dataset_id=?",
    [ds],
  );
  const [extraMaps] = await c.execute(
    "SELECT external_id,internal_id FROM demo_expanded_dataset_entities WHERE dataset_id=?",
    [ds],
  );
  const bm = new Map(
      baseMaps.map((r) => [r.external_id, Number(r.internal_id)]),
    ),
    em = new Map(extraMaps.map((r) => [r.external_id, Number(r.internal_id)]));
  const confirm = async (sql, args) => {
    const [[row]] = await c.execute(sql, args);
    if (!row || Number(row.n) !== 1) throw Error("EXPANDED_CONTENT_DRIFT");
  };

  const sqlTime = (x) =>
    new Date(x).toISOString().slice(0, 19).replace("T", " ");
  for (const [key, type] of [
    ["hospitals", "hospital"],
    ["pharmacies", "pharmacy"],
    ["laboratories", "laboratory"],
    ["insurers", "insurer"],
  ])
    for (const r of m.base[key])
      await confirm(
        "SELECT COUNT(*) n FROM organizations WHERE id=? AND name=? AND city=? AND type=? AND is_demo=TRUE AND verified=FALSE",
        [bm.get(r.id), r.name, r.city, type],
      );
  for (const r of m.base.patients)
    await confirm(
      "SELECT COUNT(*) n FROM users u JOIN patient_profiles p ON p.user_id=u.id WHERE u.id=? AND u.email=? AND u.display_name=? AND u.role='patient' AND u.is_demo=TRUE AND p.city=? AND p.preferred_language=?",
      [bm.get(r.id), r.email, r.displayName, r.city, r.preferredLanguage],
    );
  for (const r of m.base.doctors)
    await confirm(
      "SELECT COUNT(*) n FROM doctors d JOIN users u ON u.id=d.user_id JOIN specialties s ON s.id=d.specialty_id JOIN organization_members x ON x.user_id=u.id AND x.organization_id=d.organization_id WHERE d.id=? AND d.organization_id=? AND u.email=? AND u.display_name=? AND u.role='doctor' AND u.is_demo=TRUE AND d.is_demo=TRUE AND d.verified=FALSE AND d.bio=? AND d.city=? AND d.consultation_fee_paise=? AND s.name=?",
      [
        bm.get(r.id),
        bm.get(r.hospitalId),
        r.email,
        r.displayName,
        r.bio,
        r.city,
        r.consultationFeePaise,
        r.specialty,
      ],
    );
  for (const r of m.base.appointment_slots)
    await confirm(
      "SELECT COUNT(*) n FROM appointment_slots WHERE id=? AND doctor_id=? AND starts_at=? AND ends_at=? AND enabled=?",
      [
        bm.get(r.id),
        bm.get(r.doctorId),
        sqlTime(r.startsAt),
        sqlTime(r.endsAt),
        r.enabled,
      ],
    );
  for (const r of m.base.appointments)
    await confirm(
      "SELECT COUNT(*) n FROM appointments WHERE id=? AND patient_id=? AND slot_id=? AND consultation_type=? AND status=? AND reason=?",
      [
        bm.get(r.id),
        bm.get(r.patientId),
        bm.get(r.slotId),
        r.consultationType,
        r.status,
        r.reason,
      ],
    );
  for (const r of m.base.medicine_catalog)
    await confirm(
      "SELECT COUNT(*) n FROM medicines m JOIN pharmacy_catalog p ON p.medicine_id=m.id WHERE m.id=? AND p.pharmacy_id=? AND m.name=? AND m.category=? AND m.prescription_required=? AND m.is_demo=TRUE",
      [
        bm.get(r.id),
        bm.get(r.pharmacyId),
        r.name,
        r.category,
        r.prescriptionRequired,
      ],
    );
  for (const r of m.base.lab_test_catalog)
    await confirm(
      "SELECT COUNT(*) n FROM lab_tests t JOIN lab_catalog c ON c.test_id=t.id WHERE t.id=? AND c.lab_id=? AND t.name=? AND t.category=? AND t.is_demo=TRUE",
      [bm.get(r.id), bm.get(r.laboratoryId), r.name, r.category],
    );
  for (const r of m.base.health_logs)
    await confirm(
      "SELECT COUNT(*) n FROM health_measurements WHERE id=? AND patient_id=? AND metric=? AND value=? AND unit=? AND measured_at=? AND source='patient_entered'",
      [
        bm.get(r.id),
        bm.get(r.patientId),
        r.metric,
        r.value,
        r.unit,
        sqlTime(r.measuredAt),
      ],
    );
  for (const r of m.base.support_tickets)
    await confirm(
      "SELECT COUNT(*) n FROM support_tickets t WHERE id=? AND user_id=? AND subject=? AND message=? AND status='OPEN' AND NOT EXISTS(SELECT 1 FROM support_demo_scope s WHERE s.ticket_id=t.id)",
      [bm.get(r.id), bm.get(r.patientId), r.subject, r.message],
    );
  for (const r of m.base.help_articles)
    await confirm(
      "SELECT COUNT(*) n FROM demo_help_articles WHERE id=? AND title=? AND summary=? AND body=? AND category=? AND status='DRAFT' AND is_demo=TRUE",
      [bm.get(r.id), r.title, r.summary, r.body, r.category],
    );
  for (const r of m.base.reviews)
    await confirm(
      "SELECT COUNT(*) n FROM demo_appointment_reviews WHERE id=? AND appointment_id=? AND rating=? AND comment=? AND status='PENDING' AND is_demo=TRUE",
      [bm.get(r.id), bm.get(r.appointmentId), r.rating, r.comment],
    );
  for (const r of m.extras.labStaff)
    await confirm(
      "SELECT COUNT(*) n FROM users u JOIN organization_members x ON x.user_id=u.id WHERE u.id=? AND x.organization_id=? AND u.email=? AND u.display_name=? AND u.role='lab_technician' AND u.is_demo=TRUE AND u.is_active=TRUE",
      [em.get(r.id), bm.get(r.labId), r.email, r.displayName],
    );
  for (const r of m.extras.prescriptions)
    await confirm(
      "SELECT COUNT(*) n FROM prescription_demo_drafts p JOIN appointments a ON a.id=p.appointment_id JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.user_id=p.author_id WHERE p.id=? AND p.appointment_id=? AND p.label=? AND p.demo_item=? AND p.instructions=? AND p.status='DRAFT'",
      [
        em.get(r.id),
        bm.get(r.appointmentId),
        r.label,
        r.demoItem,
        r.instructions,
      ],
    );
  for (const r of m.extras.reports) {
    await confirm(
      "SELECT COUNT(*) n FROM lab_requests WHERE id=? AND patient_id=? AND lab_id=? AND test_id=? AND requested_date=? AND status='REVIEWED'",
      [
        em.get(r.requestId),
        bm.get(r.patientId),
        bm.get(r.labId),
        bm.get(r.testId),
        r.requestedDate,
      ],
    );
    await confirm(
      "SELECT COUNT(*) n FROM lab_demo_reports WHERE id=? AND request_id=? AND author_id=? AND title=? AND summary=? AND status='DRAFT'",
      [
        em.get(r.id),
        em.get(r.requestId),
        em.get(r.staffId),
        r.title,
        r.summary,
      ],
    );
  }
  for (const r of m.extras.transactions)
    await confirm(
      "SELECT COUNT(*) n FROM demo_payment_simulations WHERE id=? AND patient_id=? AND reference=? AND amount_paise=? AND currency=? AND status=?",
      [
        em.get(r.id),
        bm.get(r.patientId),
        r.reference,
        r.amountPaise,
        r.currency,
        r.status,
      ],
    );
  for (const r of m.extras.notifications)
    await confirm(
      "SELECT COUNT(*) n FROM notification_events WHERE id=? AND user_id=? AND title=? AND body=?",
      [em.get(r.id), bm.get(r.patientId), r.title, r.body],
    );
  return {
    status: "already_imported",
    totalRows: expanded.baseRows + expanded.extraRows,
    checksum: expanded.checksum,
    counts: expanded.counts,
  };
}
export async function applyExpandedExtras(
  c,
  expanded,
  { get, insert, hash: passwordHash },
) {
  // Only a freshly deterministic, validated manifest enters this transaction.
  const m = expanded.manifest,
    e = m.extras,
    ds = m.base.datasetId;
  await c.execute(
    "INSERT IGNORE INTO demo_local_dataset_sources(source_id,source_kind,permission_scope,license_note) VALUES(?,'LOCAL_FICTIONAL_GENERATOR','ORIGINAL_SYNTHETIC_ONLY',?)",
    [m.source.id, m.source.licenseNote],
  );
  const [[source]] = await c.execute(
    "SELECT source_kind,permission_scope,license_note FROM demo_local_dataset_sources WHERE source_id=? FOR SHARE",
    [m.source.id],
  );
  if (
    source.source_kind !== m.source.kind ||
    source.permission_scope !== m.source.permission ||
    source.license_note !== m.source.licenseNote
  )
    throw Error("EXPANDED_SOURCE_CHANGED");
  await c.execute(
    "INSERT INTO demo_expanded_dataset_runs(dataset_id,source_id,manifest_checksum,reference_date,base_rows,extra_rows) VALUES(?,?,?,?,?,?)",
    [
      ds,
      m.source.id,
      expanded.checksum,
      m.source.referenceDate,
      expanded.baseRows,
      expanded.extraRows,
    ],
  );
  const staff = new Map();
  let count = 0;
  const put = async (kind, external, internal) => {
    if (!internal || !Number.isSafeInteger(internal))
      throw Error("EXPANDED_INVALID_MAPPING");
    await c.execute(
      "INSERT INTO demo_expanded_dataset_entities(dataset_id,kind,external_id,internal_id) VALUES(?,?,?,?)",
      [ds, kind, external, internal],
    );
    count++;
  };
  for (const r of e.labStaff) {
    const uid = await insert(
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,'lab_technician',TRUE,UTC_TIMESTAMP())",
      [r.email, passwordHash, r.displayName],
    );
    await c.execute(
      "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?)",
      [get(r.labId), uid],
    );
    staff.set(r.id, uid);
    await put("lab_staff", r.id, uid);
  }
  for (const r of e.prescriptions) {
    const [[d]] = await c.execute(
      "SELECT d.user_id AS author FROM appointments a JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors d ON d.id=s.doctor_id AND d.is_demo=TRUE WHERE a.id=? AND a.status='COMPLETED'",
      [get(r.appointmentId)],
    );
    if (!d) throw Error("EXPANDED_DRAFT_SCOPE");
    const n = await insert(
      "INSERT INTO prescription_demo_drafts(appointment_id,author_id,label,demo_item,instructions,status) VALUES(?,?,?,?,?,'DRAFT')",
      [get(r.appointmentId), d.author, r.label, r.demoItem, r.instructions],
    );
    await put("educational_draft", r.id, n);
  }
  for (const r of e.reports) {
    const uid = staff.get(r.staffId);
    if (!uid) throw Error("EXPANDED_STAFF_SCOPE");
    const [[member]] = await c.execute(
      "SELECT user_id FROM organization_members WHERE organization_id=? AND user_id=?",
      [get(r.labId), uid],
    );
    if (!member) throw Error("EXPANDED_STAFF_SCOPE");
    const requestId = await insert(
      "INSERT INTO lab_requests(patient_id,lab_id,test_id,requested_date,status) VALUES(?,?,?,?,'REVIEWED')",
      [get(r.patientId), get(r.labId), get(r.testId), r.requestedDate],
    );
    await put("lab_request", r.requestId, requestId);
    const n = await insert(
      "INSERT INTO lab_demo_reports(request_id,author_id,title,summary,status) VALUES(?,?,?,?,'DRAFT')",
      [requestId, uid, r.title, r.summary],
    );
    await put("educational_report", r.id, n);
  }
  for (const r of e.transactions) {
    const n = await insert(
      "INSERT INTO demo_payment_simulations(patient_id,reference,amount_paise,currency,status) VALUES(?,?,?,?,?)",
      [get(r.patientId), r.reference, r.amountPaise, r.currency, r.status],
    );
    await put("payment_exercise", r.id, n);
  }
  for (const r of e.notifications) {
    const n = await insert(
      "INSERT INTO notification_events(user_id,title,body) VALUES(?,?,?)",
      [get(r.patientId), r.title, r.body],
    );
    await put("notification", r.id, n);
  }
  if (count !== expanded.extraRows)
    throw Error("EXPANDED_ROW_ACCOUNTING_MISMATCH");
  return {
    status: "imported",
    totalRows: expanded.baseRows + count,
    checksum: expanded.checksum,
    counts: expanded.counts,
  };
}

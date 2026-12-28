export const domains = {
  appointments: {
    source:
      "SELECT a.id,du.display_name AS title,a.status,sl.starts_at AS observed_at FROM appointments a JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors d ON d.id=sl.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE WHERE a.patient_id=?",
    statuses: [
      "PENDING",
      "CONFIRMED",
      "CHECKED_IN",
      "IN_PROGRESS",
      "COMPLETED",
      "CANCELLED",
      "NO_SHOW",
    ],
  },
  records: {
    source:
      "SELECT id,title,category AS status,created_at AS observed_at FROM medical_records WHERE patient_id=?",
    statuses: [
      "patient_note",
      "consultation",
      "laboratory",
      "imaging",
      "vaccination",
      "allergy",
      "other",
    ],
  },
  notifications: {
    source:
      "SELECT id,title,CASE WHEN read_at IS NULL THEN 'UNREAD' ELSE 'READ' END AS status,created_at AS observed_at FROM notification_events WHERE user_id=?",
    statuses: ["READ", "UNREAD"],
  },
  reminders: {
    source:
      "SELECT id,medicine_name AS title,CASE WHEN enabled THEN 'ENABLED' ELSE 'DISABLED' END AS status,created_at AS observed_at FROM medication_reminders WHERE patient_id=?",
    statuses: ["ENABLED", "DISABLED"],
  },
  support: {
    source:
      "SELECT id,subject AS title,status,created_at AS observed_at FROM support_tickets WHERE user_id=?",
    statuses: ["OPEN", "IN_PROGRESS", "RESOLVED"],
  },
  invoices: {
    source:
      "SELECT id,reference AS title,status,created_at AS observed_at FROM demo_training_invoices WHERE patient_id=?",
    statuses: ["PENDING", "SUCCEEDED", "DECLINED", "REFUNDED"],
  },
  pharmacy: {
    source:
      "SELECT id,'Fictional pharmacy request' AS title,status,created_at AS observed_at FROM pharmacy_requests WHERE patient_id=? AND is_demo=TRUE",
    statuses: ["REQUESTED", "REVIEWED", "DECLINED", "CANCELLED"],
  },
  laboratory: {
    source:
      "SELECT id,'Fictional laboratory request' AS title,status,created_at AS observed_at FROM lab_requests WHERE patient_id=? AND is_demo=TRUE",
    statuses: ["REQUESTED", "REVIEWED", "DECLINED", "CANCELLED"],
  },
  insurance: {
    source:
      "SELECT id,'Fictional insurance request' AS title,status,created_at AS observed_at FROM insurance_requests WHERE patient_id=? AND is_demo=TRUE",
    statuses: ["REQUESTED", "REVIEWED", "DECLINED", "CANCELLED"],
  },
  intake: {
    source:
      "SELECT id,'Fictional intake request' AS title,status,created_at AS observed_at FROM hospital_intake_requests WHERE patient_id=? AND is_demo=TRUE",
    statuses: ["REQUESTED", "RESERVED", "DECLINED", "CANCELLED", "RELEASED"],
  },
  vaccinations: {
    source:
      "SELECT id,'Fictional vaccination plan' AS title,status,created_at AS observed_at FROM demo_vaccination_plans WHERE patient_id=?",
    statuses: ["PLANNED", "RECORDED", "CANCELLED"],
  },
  policies: {
    source:
      "SELECT p.id,'Fictional policy tracking' AS title,p.status,p.created_at AS observed_at FROM demo_insurance_policies p JOIN organizations o ON o.id=p.insurer_id AND o.type='insurer' AND o.is_demo=TRUE WHERE p.patient_id=?",
    statuses: ["TRACKING", "ARCHIVED"],
  },
  claims: {
    source:
      "SELECT c.id,'Fictional claim exercise' AS title,c.status,c.created_at AS observed_at FROM demo_insurance_claims c JOIN demo_insurance_policies p ON p.id=c.policy_id JOIN organizations o ON o.id=p.insurer_id AND o.type='insurer' AND o.is_demo=TRUE WHERE p.patient_id=?",
    statuses: ["REQUESTED", "REVIEWED", "NEEDS_INFORMATION", "CANCELLED"],
  },
  healthgoals: {
    source:
      "SELECT id,'Fictional health goal' AS title,status,created_at AS observed_at FROM demo_health_goals WHERE patient_id=?",
    statuses: ["ACTIVE", "ARCHIVED"],
  },
  descriptivegoals: {
    source:
      "SELECT id,'Fictional descriptive goal' AS title,status,created_at AS observed_at FROM demo_descriptive_goals WHERE patient_id=?",
    statuses: ["ACTIVE", "ARCHIVED"],
  },
  measurementreminders: {
    source:
      "SELECT id,'Fictional measurement reminder' AS title,CASE WHEN enabled THEN 'ENABLED' ELSE 'DISABLED' END AS status,created_at AS observed_at FROM demo_measurement_reminders WHERE patient_id=?",
    statuses: ["ENABLED", "DISABLED"],
  },
  measurements: {
    source:
      "SELECT id,'Fictional patient-entered measurement' AS title,'RECORDED' AS status,measured_at AS observed_at FROM health_measurements WHERE patient_id=? AND source='patient_entered'",
    statuses: ["RECORDED"],
  },
  familyprofiles: {
    source:
      "SELECT id,'Fictional family profile' AS title,'RECORDED' AS status,created_at AS observed_at FROM family_profiles WHERE owner_id=? AND is_demo=TRUE",
    statuses: ["RECORDED"],
  },
  familymarkers: {
    source:
      "SELECT m.id,'Fictional family schedule marker' AS title,m.status,m.created_at AS observed_at FROM demo_family_schedule_markers m JOIN family_profiles f ON f.id=m.family_id AND f.is_demo=TRUE WHERE f.owner_id=?",
    statuses: ["PLANNED", "RECORDED", "CANCELLED"],
  },
  passportshares: {
    source:
      "SELECT id,'Fictional passport sharing record' AS title, CASE WHEN revoked_at IS NOT NULL THEN 'REVOKED' WHEN expires_at<=UTC_TIMESTAMP() THEN 'EXPIRED' ELSE 'ACTIVE' END AS status,created_at AS observed_at FROM passport_shares WHERE patient_id=? AND is_demo=TRUE",
    statuses: ["ACTIVE", "EXPIRED", "REVOKED"],
  },
  pharmacycheckouts: {
    source:
      "SELECT id,'Fictional pharmacy checkout' AS title,'RECORDED' AS status,created_at AS observed_at FROM demo_pharmacy_checkouts WHERE patient_id=?",
    statuses: ["RECORDED"],
  },
  journey: {
    source:
      "SELECT id,'Fictional hospital journey' AS title,status,created_at AS observed_at FROM demo_hospital_journeys WHERE patient_id=?",
    statuses: [
      "REQUESTED",
      "ACCEPTED",
      "CHECKED_IN",
      "OPD_COMPLETED",
      "ADMISSION_PROPOSED",
      "ADMISSION_CONFIRMED",
      "ADMITTED",
      "DISCHARGED",
      "DECLINED",
      "CANCELLED",
    ],
  },
} as const;

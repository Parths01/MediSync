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

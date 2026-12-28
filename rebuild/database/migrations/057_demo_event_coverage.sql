-- Additional fixed synthetic application events and explicit due preferences.
ALTER TABLE demo_event_outbox MODIFY event_type ENUM('ACCOUNT_VERIFIED','ACCOUNT_RECOVERY','INVOICE_CREATED','PAYMENT_EXERCISE','REFUND_EXERCISE','CLAIM_CREATED','CLAIM_STATUS','HOSPITAL_JOURNEY','EMERGENCY_EXERCISE','WAITLIST_STATUS','QUEUE_STATUS','PASSWORD_CHANGED','APPOINTMENT_CONFIRMED','APPOINTMENT_RESCHEDULED','APPOINTMENT_CANCELLED','APPOINTMENT_REMINDER','PROVIDER_AVAILABILITY_CHANGED','PRESCRIPTION_SHARED','LAB_REPORT_SHARED','PHARMACY_REQUEST_UPDATED','NEW_MESSAGE','SECURITY_ALERT','SUPPORT_TICKET_UPDATED') NOT NULL;
ALTER TABLE demo_event_delivery_preferences ADD COLUMN appointment_reminders_enabled BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE demo_provider_availability_subscriptions (
 patient_id BIGINT UNSIGNED NOT NULL,doctor_id BIGINT UNSIGNED NOT NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(patient_id,doctor_id),
 FOREIGN KEY(patient_id,doctor_id) REFERENCES favorite_doctors(patient_id,doctor_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Internal source relation enables current authorization/freshness checks at delivery;
-- never returned in event history or user export.
CREATE TABLE demo_event_due_sources (
 outbox_id BIGINT UNSIGNED PRIMARY KEY,
 kind ENUM('APPOINTMENT_REMINDER','PROVIDER_AVAILABILITY_CHANGED') NOT NULL,
 appointment_id BIGINT UNSIGNED NULL,slot_id BIGINT UNSIGNED NOT NULL,doctor_id BIGINT UNSIGNED NOT NULL,
 reschedule_id BIGINT UNSIGNED NULL,
 FOREIGN KEY(outbox_id) REFERENCES demo_event_outbox(id) ON DELETE CASCADE,
 FOREIGN KEY(appointment_id) REFERENCES appointments(id),FOREIGN KEY(slot_id) REFERENCES appointment_slots(id),
 FOREIGN KEY(doctor_id) REFERENCES doctors(id),FOREIGN KEY(reschedule_id) REFERENCES appointment_reschedules(id),
 CHECK((kind='APPOINTMENT_REMINDER' AND appointment_id IS NOT NULL) OR (kind='PROVIDER_AVAILABILITY_CHANGED' AND appointment_id IS NULL AND reschedule_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

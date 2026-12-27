CREATE TABLE demo_booking_reviews (
 review_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,
 slot_id BIGINT UNSIGNED NOT NULL,doctor_id BIGINT UNSIGNED NOT NULL,provider_name VARCHAR(120) NOT NULL,
 starts_at DATETIME NOT NULL,ends_at DATETIME NOT NULL,consultation_type ENUM('in_person','online') NOT NULL,
 scope ENUM('self','family') NOT NULL,family_id BIGINT UNSIGNED NULL,family_name VARCHAR(100) NULL,
 family_access ENUM('OWNER','DELEGATE') NULL,grant_id BIGINT UNSIGNED NULL,grant_expires_at DATETIME NULL,
 attachment_kind ENUM('none','training_checklist','schedule_context') NOT NULL,
 expires_at DATETIME NOT NULL,appointment_id BIGINT UNSIGNED NULL UNIQUE,booked_at DATETIME NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((scope='self' AND family_id IS NULL AND family_name IS NULL AND family_access IS NULL AND grant_id IS NULL AND grant_expires_at IS NULL) OR (scope='family' AND family_id IS NOT NULL AND family_name IS NOT NULL AND family_access IS NOT NULL)),
 FOREIGN KEY(patient_id) REFERENCES users(id),FOREIGN KEY(slot_id) REFERENCES appointment_slots(id),FOREIGN KEY(doctor_id) REFERENCES doctors(id),
 -- Family/grant IDs are immutable snapshot metadata; current scope is rechecked at confirm.
 FOREIGN KEY(appointment_id) REFERENCES appointments(id),INDEX(patient_id,expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

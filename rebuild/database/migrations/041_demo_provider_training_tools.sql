CREATE TABLE IF NOT EXISTS demo_provider_training_profiles (
 doctor_id BIGINT UNSIGNED PRIMARY KEY,revision SMALLINT UNSIGNED NOT NULL DEFAULT 1 CHECK(revision BETWEEN 1 AND 1000),
 review_status ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',proposed_specialty_id BIGINT UNSIGNED NOT NULL,proposed_city VARCHAR(100) NOT NULL,proposed_bio VARCHAR(500) NOT NULL,illustrative_fee_paise INT UNSIGNED NOT NULL CHECK(illustrative_fee_paise<=100000),
 consultation_types JSON NOT NULL,languages JSON NOT NULL,accessibility JSON NOT NULL,qualifications JSON NOT NULL,
 affiliation_id BIGINT UNSIGNED NULL,reviewed_by BIGINT UNSIGNED NULL,reviewed_at DATETIME NULL,updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(doctor_id) REFERENCES doctors(id),FOREIGN KEY(proposed_specialty_id) REFERENCES specialties(id),FOREIGN KEY(affiliation_id) REFERENCES organizations(id),FOREIGN KEY(reviewed_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_provider_coordination_plans (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,kind ENUM('FOLLOW_UP','REFERRAL') NOT NULL,source_appointment_id BIGINT UNSIGNED NOT NULL,
 target_doctor_id BIGINT UNSIGNED NOT NULL,slot_id BIGINT UNSIGNED NOT NULL,consultation_type ENUM('in_person','online') NOT NULL,
 status ENUM('PROPOSED','BOOKED','CANCELLED') NOT NULL DEFAULT 'PROPOSED',booked_appointment_id BIGINT UNSIGNED NULL UNIQUE,
 active_source_kind VARCHAR(64) GENERATED ALWAYS AS (CASE WHEN status='PROPOSED' THEN CONCAT(source_appointment_id,':',kind) ELSE NULL END) STORED UNIQUE,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((status='BOOKED' AND booked_appointment_id IS NOT NULL) OR (status<>'BOOKED' AND booked_appointment_id IS NULL)),
 FOREIGN KEY(source_appointment_id) REFERENCES appointments(id),FOREIGN KEY(target_doctor_id) REFERENCES doctors(id),FOREIGN KEY(slot_id) REFERENCES appointment_slots(id),FOREIGN KEY(booked_appointment_id) REFERENCES appointments(id),INDEX(source_appointment_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

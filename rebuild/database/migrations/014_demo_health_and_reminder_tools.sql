-- Owner-only synthetic tracking metadata, never clinical advice or actual medication delivery.
CREATE TABLE IF NOT EXISTS demo_health_goals (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,
 metric ENUM('weight','heart_rate','blood_glucose','temperature','oxygen_saturation','sleep','water','steps','systolic_bp','diastolic_bp') NOT NULL,
 target DECIMAL(10,3) NOT NULL,unit VARCHAR(24) NOT NULL,direction ENUM('at_least','at_most','track_only') NOT NULL,
 start_date DATE NOT NULL,end_date DATE NOT NULL,status ENUM('ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK(target>=0),CHECK(end_date>=start_date),FOREIGN KEY(patient_id) REFERENCES users(id),INDEX(patient_id,status,metric,start_date,end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_reminder_snoozes (
 reminder_id BIGINT UNSIGNED NOT NULL,occurrence_date DATE NOT NULL,snoozed_until DATETIME NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY(reminder_id,occurrence_date),FOREIGN KEY(reminder_id) REFERENCES medication_reminders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_reminder_refills (
 reminder_id BIGINT UNSIGNED PRIMARY KEY,refill_due_date DATE NULL,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(reminder_id) REFERENCES medication_reminders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

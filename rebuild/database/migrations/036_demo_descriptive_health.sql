CREATE TABLE IF NOT EXISTS demo_private_measurement_preferences (
 patient_id BIGINT UNSIGNED PRIMARY KEY,cycle_enabled BOOLEAN NOT NULL DEFAULT FALSE,
 FOREIGN KEY(patient_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_extra_measurements (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,
 metric ENUM('height','bmi','activity_minutes','recorded_calories','mood_score','cycle_day') NOT NULL,
 value DECIMAL(10,3) NOT NULL,unit VARCHAR(20) NOT NULL,measured_at DATETIME NOT NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 CHECK(value>=0),FOREIGN KEY(patient_id) REFERENCES users(id),INDEX(patient_id,metric,measured_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_descriptive_goals (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,metric VARCHAR(40) NOT NULL,target DECIMAL(10,3) NOT NULL,
 direction ENUM('at_least','at_most') NOT NULL,start_date DATE NOT NULL,end_date DATE NOT NULL,status ENUM('ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(patient_id) REFERENCES users(id),CHECK(end_date>=start_date),INDEX(patient_id,status,metric)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_measurement_reminders (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,metric VARCHAR(40) NOT NULL,
 reminder_time TIME NOT NULL,start_date DATE NOT NULL,end_date DATE NOT NULL,enabled BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(patient_id) REFERENCES users(id),CHECK(end_date>=start_date),INDEX(patient_id,enabled,start_date,end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_measurement_reminder_receipts (
 reminder_id BIGINT UNSIGNED NOT NULL,occurrence_date DATE NOT NULL,notification_id BIGINT UNSIGNED NULL UNIQUE,
 notified_at DATETIME NULL,marked_at DATETIME NULL,PRIMARY KEY(reminder_id,occurrence_date),
 FOREIGN KEY(reminder_id) REFERENCES demo_measurement_reminders(id) ON DELETE CASCADE,FOREIGN KEY(notification_id) REFERENCES notification_events(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

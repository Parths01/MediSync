-- Fictional authenticated scheduling scope. No real dependent identity or care.
CREATE TABLE IF NOT EXISTS demo_family_grants (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,family_id BIGINT UNSIGNED NOT NULL,delegate_id BIGINT UNSIGNED NOT NULL,
 expires_at DATETIME NOT NULL,revoked_at DATETIME NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(id,family_id),FOREIGN KEY(family_id) REFERENCES family_profiles(id),
 FOREIGN KEY(delegate_id) REFERENCES users(id),INDEX(family_id,delegate_id,expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_family_bookings (
 appointment_id BIGINT UNSIGNED PRIMARY KEY,family_id BIGINT UNSIGNED NOT NULL,grant_id BIGINT UNSIGNED NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(appointment_id) REFERENCES appointments(id),FOREIGN KEY(family_id) REFERENCES family_profiles(id),
 FOREIGN KEY(grant_id,family_id) REFERENCES demo_family_grants(id,family_id),INDEX(family_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_family_schedule_markers (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,family_id BIGINT UNSIGNED NOT NULL,created_by BIGINT UNSIGNED NOT NULL,grant_id BIGINT UNSIGNED NULL,
 kind ENUM('vaccination','medicine') NOT NULL,planned_date DATE NOT NULL,status ENUM('PLANNED','RECORDED','CANCELLED') NOT NULL DEFAULT 'PLANNED',
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(family_id) REFERENCES family_profiles(id),FOREIGN KEY(created_by) REFERENCES users(id),
 FOREIGN KEY(grant_id,family_id) REFERENCES demo_family_grants(id,family_id),INDEX(family_id,planned_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

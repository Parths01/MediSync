-- Owner-only local preferences and explicitly fictional contact metadata. No actual emergency contact or delivery.
CREATE TABLE IF NOT EXISTS demo_ui_preferences (
 user_id BIGINT UNSIGNED PRIMARY KEY,language ENUM('en','hi','mr') NOT NULL DEFAULT 'en',updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_patient_contact_preferences (
 patient_id BIGINT UNSIGNED PRIMARY KEY,contact_label VARCHAR(60) NULL,relationship ENUM('family','friend','other') NULL,contact_email VARCHAR(80) NULL,
 preferred_contact ENUM('in_app','email_placeholder') NOT NULL DEFAULT 'in_app',updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK((contact_label IS NULL AND relationship IS NULL AND contact_email IS NULL) OR (contact_label IS NOT NULL AND relationship IS NOT NULL AND contact_email IS NOT NULL)),
 FOREIGN KEY(patient_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

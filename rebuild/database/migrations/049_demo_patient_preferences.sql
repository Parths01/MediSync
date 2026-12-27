ALTER TABLE demo_ui_preferences MODIFY language ENUM('en','hi','mr','gu') NOT NULL DEFAULT 'en';
CREATE TABLE demo_patient_preferences (
 patient_id BIGINT UNSIGNED PRIMARY KEY,
 timezone ENUM('Asia/Kolkata','UTC') NOT NULL DEFAULT 'Asia/Kolkata',
 text_scale ENUM('standard','large') NOT NULL DEFAULT 'standard',
 reduced_motion BOOLEAN NOT NULL DEFAULT FALSE,
 high_contrast BOOLEAN NOT NULL DEFAULT FALSE,
 address_city VARCHAR(32) NULL,address_state VARCHAR(32) NULL,address_pin CHAR(6) NULL,
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK((address_city IS NULL AND address_state IS NULL AND address_pin IS NULL) OR (address_city IS NOT NULL AND address_state IS NOT NULL AND address_pin IS NOT NULL)),
 FOREIGN KEY(patient_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

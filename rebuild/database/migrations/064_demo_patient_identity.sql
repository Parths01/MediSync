CREATE TABLE demo_patient_identity (
 patient_id BIGINT UNSIGNED PRIMARY KEY,
 fictional_alias VARCHAR(48) NULL,
 fictional_birth_date DATE NULL,
 fictional_phone CHAR(14) NULL,
 portrait ENUM('coral','ocean','forest') NULL,
 history_event ENUM('TRAINING_VISIT','TRAINING_PROCEDURE','TRAINING_REVIEW') NULL,
 history_date DATE NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT demo_identity_history_pair CHECK ((history_event IS NULL AND history_date IS NULL) OR (history_event IS NOT NULL AND history_date IS NOT NULL)),
 FOREIGN KEY(patient_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS demo_operation_theatres (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 hospital_id BIGINT UNSIGNED NOT NULL,
 theatre_code VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 created_by BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(hospital_id,theatre_code), UNIQUE(hospital_id,id),
 FOREIGN KEY(hospital_id) REFERENCES organizations(id),
 FOREIGN KEY(created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_surgery_schedules (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 hospital_id BIGINT UNSIGNED NOT NULL,
 theatre_id BIGINT UNSIGNED NOT NULL,
 rehearsal_date DATE NOT NULL,
 starts_at TIME NOT NULL, ends_at TIME NOT NULL,
 purpose ENUM('ROOM_LAYOUT','ACCESS_WALKTHROUGH','INVENTORY_CHECK') NOT NULL,
 status ENUM('RESERVED','CANCELLED') NOT NULL DEFAULT 'RESERVED',
 created_by BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 cancelled_by BIGINT UNSIGNED NULL, cancelled_at TIMESTAMP NULL,
 UNIQUE(hospital_id,theatre_id,rehearsal_date,id),
 FOREIGN KEY(hospital_id,theatre_id) REFERENCES demo_operation_theatres(hospital_id,id),
 FOREIGN KEY(created_by) REFERENCES users(id),
 FOREIGN KEY(cancelled_by) REFERENCES users(id),
 CHECK (starts_at >= '00:00:00' AND ends_at <= '23:45:00' AND ends_at > starts_at),
 CHECK (MOD(TIME_TO_SEC(starts_at),900)=0 AND MOD(TIME_TO_SEC(ends_at),900)=0),
 CHECK (TIME_TO_SEC(ends_at)-TIME_TO_SEC(starts_at) BETWEEN 900 AND 14400),
 CHECK ((status='RESERVED' AND cancelled_by IS NULL AND cancelled_at IS NULL) OR (status='CANCELLED' AND cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL)),
 INDEX(hospital_id,status,id), INDEX(theatre_id,rehearsal_date,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_theatre_rehearsal_slots (
 hospital_id BIGINT UNSIGNED NOT NULL, theatre_id BIGINT UNSIGNED NOT NULL,
 rehearsal_date DATE NOT NULL, slot_start TIME NOT NULL, schedule_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(hospital_id,theatre_id,rehearsal_date,slot_start),
 FOREIGN KEY(hospital_id,theatre_id,rehearsal_date,schedule_id) REFERENCES demo_surgery_schedules(hospital_id,theatre_id,rehearsal_date,id),
 CHECK (slot_start BETWEEN '00:00:00' AND '23:30:00' AND MOD(TIME_TO_SEC(slot_start),900)=0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS demo_hospital_branches (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,hospital_id BIGINT UNSIGNED NOT NULL,label VARCHAR(100) NOT NULL,city VARCHAR(40) NOT NULL,status ENUM('ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(hospital_id,label),FOREIGN KEY(hospital_id) REFERENCES organizations(id),INDEX(hospital_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_departments (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,branch_id BIGINT UNSIGNED NOT NULL,label VARCHAR(100) NOT NULL,type ENUM('administration','outpatient_training','lab_training','facility') NOT NULL,status ENUM('ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(branch_id,label),FOREIGN KEY(branch_id) REFERENCES demo_hospital_branches(id),INDEX(branch_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_hours (
 hospital_id BIGINT UNSIGNED NOT NULL,`day` TINYINT UNSIGNED NOT NULL CHECK(`day`<=6),closed BOOLEAN NOT NULL,opens_at TIME NULL,closes_at TIME NULL,
 PRIMARY KEY(hospital_id,`day`),FOREIGN KEY(hospital_id) REFERENCES organizations(id),CHECK((closed=TRUE AND opens_at IS NULL AND closes_at IS NULL) OR (closed=FALSE AND opens_at IS NOT NULL AND closes_at>opens_at))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_service_settings (
 hospital_id BIGINT UNSIGNED PRIMARY KEY,appointments_open BOOLEAN NOT NULL DEFAULT TRUE,training_intake_open BOOLEAN NOT NULL DEFAULT TRUE,staff_scheduling_open BOOLEAN NOT NULL DEFAULT TRUE,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,FOREIGN KEY(hospital_id) REFERENCES organizations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_staff_assignments (
 hospital_id BIGINT UNSIGNED NOT NULL,staff_id BIGINT UNSIGNED NOT NULL,branch_id BIGINT UNSIGNED NOT NULL,department_id BIGINT UNSIGNED NOT NULL,status ENUM('ACTIVE','RELEASED') NOT NULL DEFAULT 'ACTIVE',updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY(hospital_id,staff_id),FOREIGN KEY(hospital_id,staff_id) REFERENCES organization_members(organization_id,user_id),FOREIGN KEY(branch_id) REFERENCES demo_hospital_branches(id),FOREIGN KEY(department_id) REFERENCES demo_hospital_departments(id),INDEX(branch_id,status),INDEX(department_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_maintenance (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,equipment_id BIGINT UNSIGNED NOT NULL,planned_date DATE NOT NULL,status ENUM('PLANNED','COMPLETED','CANCELLED') NOT NULL DEFAULT 'PLANNED',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 active_equipment BIGINT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status='PLANNED' THEN equipment_id ELSE NULL END) STORED,UNIQUE(active_equipment),FOREIGN KEY(equipment_id) REFERENCES demo_hospital_equipment(id),INDEX(equipment_id,planned_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_training_rooms (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,branch_id BIGINT UNSIGNED NOT NULL,label VARCHAR(100) NOT NULL,status ENUM('ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(branch_id,label),FOREIGN KEY(branch_id) REFERENCES demo_hospital_branches(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_training_room_sessions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,room_id BIGINT UNSIGNED NOT NULL,session_date DATE NOT NULL,starts_at TIME NOT NULL,ends_at TIME NOT NULL,status ENUM('PLANNED','COMPLETED','CANCELLED') NOT NULL DEFAULT 'PLANNED',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(room_id) REFERENCES demo_hospital_training_rooms(id),CHECK(ends_at>starts_at),INDEX(room_id,session_date,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

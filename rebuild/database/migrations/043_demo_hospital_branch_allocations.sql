-- Explicit current administrative resource allocations. Never infer an appointment branch.
CREATE TABLE IF NOT EXISTS demo_hospital_ward_branches (
 ward_id BIGINT UNSIGNED PRIMARY KEY,branch_id BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(ward_id) REFERENCES hospital_wards(id),FOREIGN KEY(branch_id) REFERENCES demo_hospital_branches(id),INDEX(branch_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_equipment_branches (
 equipment_id BIGINT UNSIGNED PRIMARY KEY,branch_id BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(equipment_id) REFERENCES demo_hospital_equipment(id),FOREIGN KEY(branch_id) REFERENCES demo_hospital_branches(id),INDEX(branch_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_shift_branches (
 shift_id BIGINT UNSIGNED PRIMARY KEY,branch_id BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(shift_id) REFERENCES demo_hospital_shifts(id),FOREIGN KEY(branch_id) REFERENCES demo_hospital_branches(id),INDEX(branch_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

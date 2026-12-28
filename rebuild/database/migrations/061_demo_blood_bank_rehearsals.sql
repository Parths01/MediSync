CREATE TABLE IF NOT EXISTS demo_blood_bank_rehearsals (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 hospital_id BIGINT UNSIGNED NOT NULL,
 created_by BIGINT UNSIGNED NOT NULL,
 scenario ENUM('CATALOG_LAYOUT','LABEL_FORMAT','PAPERWORK_REVIEW') NOT NULL,
 status ENUM('RECORDED','ARCHIVED') NOT NULL DEFAULT 'RECORDED',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 archived_by BIGINT UNSIGNED NULL,
 archived_at TIMESTAMP NULL,
 FOREIGN KEY(hospital_id) REFERENCES organizations(id),
 FOREIGN KEY(created_by) REFERENCES users(id),
 FOREIGN KEY(archived_by) REFERENCES users(id),
 CHECK((status='RECORDED' AND archived_by IS NULL AND archived_at IS NULL) OR
       (status='ARCHIVED' AND archived_by IS NOT NULL AND archived_at IS NOT NULL)),
 INDEX(hospital_id,status,created_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Local original fictional generator provenance only; never external source collection.
CREATE TABLE IF NOT EXISTS demo_local_dataset_sources (
 source_id VARCHAR(80) PRIMARY KEY,source_kind ENUM('LOCAL_FICTIONAL_GENERATOR') NOT NULL,
 permission_scope ENUM('ORIGINAL_SYNTHETIC_ONLY') NOT NULL,license_note VARCHAR(160) NOT NULL,
 registered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_expanded_dataset_runs (
 dataset_id VARCHAR(80) PRIMARY KEY,source_id VARCHAR(80) NOT NULL,manifest_checksum CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 reference_date DATE NOT NULL,base_rows INT UNSIGNED NOT NULL,extra_rows INT UNSIGNED NOT NULL,
 imported_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(dataset_id) REFERENCES demo_dataset_imports(dataset_id),FOREIGN KEY(source_id) REFERENCES demo_local_dataset_sources(source_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_expanded_dataset_entities (
 dataset_id VARCHAR(80) NOT NULL,kind ENUM('lab_staff','educational_draft','lab_request','educational_report','payment_exercise','notification') NOT NULL,
 external_id VARCHAR(80) NOT NULL UNIQUE,internal_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(dataset_id,kind,external_id),FOREIGN KEY(dataset_id) REFERENCES demo_expanded_dataset_runs(dataset_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

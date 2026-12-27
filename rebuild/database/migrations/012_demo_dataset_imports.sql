-- Offline synthetic dataset import receipts and stable source-to-local references.
-- Production runtime accounts have no privileges on these tables.
CREATE TABLE IF NOT EXISTS demo_dataset_imports (
 dataset_id VARCHAR(80) PRIMARY KEY, checksum CHAR(64) NOT NULL UNIQUE,
 row_count INT UNSIGNED NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_dataset_entities (
 dataset_id VARCHAR(80) NOT NULL, entity_type VARCHAR(40) NOT NULL,
 external_id VARCHAR(80) NOT NULL UNIQUE, internal_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(dataset_id,entity_type,external_id), FOREIGN KEY(dataset_id) REFERENCES demo_dataset_imports(dataset_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

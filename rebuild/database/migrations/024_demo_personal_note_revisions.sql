-- Owner-authored fictional personal administrative notes only. Legacy note
-- content remains the canonical latest version for existing consent readers.
CREATE TABLE IF NOT EXISTS demo_record_note_metadata (
 record_id BIGINT UNSIGNED PRIMARY KEY,
 category ENUM('personal_note','appointment_planning','document_checklist','account_and_access','reflection') NOT NULL,
 current_revision SMALLINT UNSIGNED NOT NULL CHECK(current_revision BETWEEN 1 AND 100),
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(record_id) REFERENCES medical_records(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_record_note_revisions (
 record_id BIGINT UNSIGNED NOT NULL,
 revision SMALLINT UNSIGNED NOT NULL CHECK(revision BETWEEN 1 AND 100),
 category ENUM('personal_note','appointment_planning','document_checklist','account_and_access','reflection') NOT NULL,
 title VARCHAR(160) NOT NULL,content TEXT NOT NULL,
 amended_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(record_id,revision),
 FOREIGN KEY(record_id) REFERENCES demo_record_note_metadata(record_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

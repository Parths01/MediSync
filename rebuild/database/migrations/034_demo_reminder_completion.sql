-- Synthetic owner-entered expiry metadata and immutable reminder-import origin.
CREATE TABLE IF NOT EXISTS demo_reminder_expiry (
 reminder_id BIGINT UNSIGNED PRIMARY KEY,expiry_date DATE NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(reminder_id) REFERENCES medication_reminders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_reminder_imports (
 reminder_id BIGINT UNSIGNED PRIMARY KEY,source_draft_id BIGINT UNSIGNED NOT NULL,
 source_revision SMALLINT UNSIGNED NOT NULL CHECK(source_revision BETWEEN 1 AND 100),
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(source_draft_id,source_revision),
 FOREIGN KEY(reminder_id) REFERENCES medication_reminders(id),
 FOREIGN KEY(source_draft_id) REFERENCES prescription_demo_drafts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

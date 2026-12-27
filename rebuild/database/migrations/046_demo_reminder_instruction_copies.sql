-- Exact nonclinical training template copy only, never real medication instructions.
CREATE TABLE IF NOT EXISTS demo_reminder_instruction_copies (
 reminder_id BIGINT UNSIGNED PRIMARY KEY,source_item VARCHAR(160) NOT NULL,source_instructions VARCHAR(1000) NOT NULL,
 copied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(source_item='Demo training item A' AND source_instructions='Demo workflow instruction: record one fictional completion event in MediSync. No medication, dose, treatment or timing.'),
 FOREIGN KEY(reminder_id) REFERENCES demo_reminder_imports(reminder_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

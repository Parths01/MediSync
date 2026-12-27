-- Ephemeral demo-only proof of possession, never real arrival or clinical care.
-- Raw token never persisted; security records must not be backed up or exported.
CREATE TABLE IF NOT EXISTS demo_checkin_tokens (
 appointment_id BIGINT UNSIGNED PRIMARY KEY,
 slot_id BIGINT UNSIGNED NOT NULL,
 token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 expires_at DATETIME NOT NULL,consumed_at DATETIME NULL,revoked_at DATETIME NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(appointment_id) REFERENCES appointments(id) ON DELETE CASCADE,
 FOREIGN KEY(slot_id) REFERENCES appointment_slots(id),
 INDEX(expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

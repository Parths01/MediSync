-- Independent operator-reviewed identity provisioning metadata, not a clinical credential registry.
CREATE TABLE IF NOT EXISTS production_account_provisioning (
 user_id BIGINT UNSIGNED PRIMARY KEY,
 evidence_ref VARCHAR(80) NOT NULL,
 must_rotate BOOLEAN NOT NULL DEFAULT TRUE,
 initial_expires_at DATETIME NOT NULL,
 rotated_at DATETIME NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT,
 CHECK((must_rotate=TRUE AND rotated_at IS NULL) OR (must_rotate=FALSE AND rotated_at IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

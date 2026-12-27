-- Record only new consented synthetic resolutions at the actual state transition.
-- No historical backfill or inferred resolution time. Consent revocation cascades.
CREATE TABLE IF NOT EXISTS demo_support_ticket_resolutions (
 ticket_id BIGINT UNSIGNED PRIMARY KEY,
 resolved_at DATETIME NOT NULL,
 FOREIGN KEY(ticket_id) REFERENCES support_demo_scope(ticket_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

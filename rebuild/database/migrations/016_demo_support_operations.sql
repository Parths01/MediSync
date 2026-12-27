-- Fictional consent-scoped administrative workflow; revoke consent cascades metadata.
CREATE TABLE IF NOT EXISTS demo_support_ticket_operations (
 ticket_id BIGINT UNSIGNED PRIMARY KEY,
 assigned_worker_id BIGINT UNSIGNED NULL,
 priority ENUM('LOW','NORMAL','HIGH') NOT NULL DEFAULT 'NORMAL',
 escalation ENUM('workflow_blocker','account_access','policy_question') NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(ticket_id) REFERENCES support_demo_scope(ticket_id) ON DELETE CASCADE,
 FOREIGN KEY(assigned_worker_id) REFERENCES users(id) ON DELETE SET NULL,
 INDEX(assigned_worker_id,priority)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

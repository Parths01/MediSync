-- Synthetic sample administration: assignment is not clinical custody.
CREATE TABLE IF NOT EXISTS demo_lab_sample_assignments (
 request_id BIGINT UNSIGNED PRIMARY KEY,
 assigned_technician_id BIGINT UNSIGNED NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(request_id) REFERENCES demo_lab_samples(request_id) ON DELETE CASCADE,
 FOREIGN KEY(assigned_technician_id) REFERENCES users(id) ON DELETE SET NULL,
 INDEX(assigned_technician_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_lab_assignment_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 request_id BIGINT UNSIGNED NOT NULL,actor_id BIGINT UNSIGNED NOT NULL,
 previous_technician_id BIGINT UNSIGNED NULL,next_technician_id BIGINT UNSIGNED NULL,
 action ENUM('REGISTER','CLAIM','TRANSFER','RELEASE') NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(request_id) REFERENCES demo_lab_samples(request_id),
 FOREIGN KEY(actor_id) REFERENCES users(id),
 FOREIGN KEY(previous_technician_id) REFERENCES users(id),
 FOREIGN KEY(next_technician_id) REFERENCES users(id),
 INDEX(request_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

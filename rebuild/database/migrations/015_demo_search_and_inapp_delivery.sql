-- Explicit synthetic, local-only in-app reminder preference and idempotent receipt.
CREATE TABLE IF NOT EXISTS demo_notification_delivery_preferences (
 user_id BIGINT UNSIGNED PRIMARY KEY,reminder_delivery BOOLEAN NOT NULL DEFAULT FALSE,
 quiet_start TIME NULL,quiet_end TIME NULL,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK((quiet_start IS NULL AND quiet_end IS NULL) OR (quiet_start IS NOT NULL AND quiet_end IS NOT NULL AND quiet_start<>quiet_end)),FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_notification_event_types (
 notification_id BIGINT UNSIGNED PRIMARY KEY,category ENUM('reminder') NOT NULL,
 FOREIGN KEY(notification_id) REFERENCES notification_events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_reminder_delivery_receipts (
 reminder_id BIGINT UNSIGNED NOT NULL,occurrence_date DATE NOT NULL,notification_id BIGINT UNSIGNED NOT NULL UNIQUE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(reminder_id,occurrence_date),
 FOREIGN KEY(reminder_id) REFERENCES medication_reminders(id) ON DELETE CASCADE,FOREIGN KEY(notification_id) REFERENCES notification_events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

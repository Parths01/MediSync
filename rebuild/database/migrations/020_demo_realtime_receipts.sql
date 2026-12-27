-- Synthetic, monotonic per-thread receipts. No message body or presence identity.
CREATE TABLE IF NOT EXISTS demo_appointment_message_receipts (
 appointment_id BIGINT UNSIGNED NOT NULL,user_id BIGINT UNSIGNED NOT NULL,message_id BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY(appointment_id,user_id),
 FOREIGN KEY(appointment_id) REFERENCES appointments(id) ON DELETE CASCADE,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY(message_id) REFERENCES appointment_messages(id),
 INDEX(appointment_id,message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_support_message_receipts (
 ticket_id BIGINT UNSIGNED NOT NULL,user_id BIGINT UNSIGNED NOT NULL,message_id BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY(ticket_id,user_id),
 FOREIGN KEY(ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY(message_id) REFERENCES support_messages(id),
 INDEX(ticket_id,message_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

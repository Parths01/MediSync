-- Immutable local synthetic request status receipts. No real orders or fulfillment.
-- No invented historical events for previously imported or created requests.
CREATE TABLE IF NOT EXISTS demo_pharmacy_request_history (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 request_id BIGINT UNSIGNED NOT NULL,
 actor_id BIGINT UNSIGNED NOT NULL,
 previous_status ENUM('REQUESTED','REVIEWED','DECLINED','CANCELLED') NULL,
 status ENUM('REQUESTED','REVIEWED','DECLINED','CANCELLED') NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((previous_status IS NULL AND status='REQUESTED') OR
       (previous_status IS NOT NULL AND previous_status='REQUESTED' AND status IN ('REVIEWED','DECLINED','CANCELLED'))),
 UNIQUE(request_id,status),
 FOREIGN KEY(request_id) REFERENCES pharmacy_requests(id),
 FOREIGN KEY(actor_id) REFERENCES users(id),
 INDEX(request_id,created_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

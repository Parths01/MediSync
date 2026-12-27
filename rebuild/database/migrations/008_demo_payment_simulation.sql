-- Training scenario only; independent of appointment, order, or financial settlement.
CREATE TABLE IF NOT EXISTS demo_payment_simulations (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, patient_id BIGINT UNSIGNED NOT NULL,
 reference VARCHAR(40) NOT NULL UNIQUE, amount_paise INT UNSIGNED NOT NULL DEFAULT 10000, currency CHAR(3) NOT NULL DEFAULT 'INR',
 status ENUM('SIMULATED_SUCCESS','SIMULATED_DECLINED') NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 CHECK(amount_paise=10000), CHECK(currency='INR'),
 FOREIGN KEY(patient_id) REFERENCES users(id), INDEX(patient_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

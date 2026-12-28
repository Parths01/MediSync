-- Fictional discount lessons only. No payment, price, merchant, or invoice modification.
CREATE TABLE IF NOT EXISTS demo_coupons (
 id SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 code VARCHAR(32) NOT NULL UNIQUE,
 label VARCHAR(80) NOT NULL,
 percent_off SMALLINT UNSIGNED NOT NULL CHECK(percent_off IN (10,20,25)),
 is_active BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO demo_coupons(code,label,percent_off) VALUES
 ('DEMO-LEARN10','Fictional 10% arithmetic exercise',10),
 ('DEMO-LEARN20','Fictional 20% arithmetic exercise',20),
 ('DEMO-LEARN25','Fictional 25% arithmetic exercise',25);
CREATE TABLE IF NOT EXISTS demo_coupon_redemptions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 coupon_id SMALLINT UNSIGNED NOT NULL,
 patient_id BIGINT UNSIGNED NOT NULL,
 reference VARCHAR(40) NOT NULL UNIQUE,
 status ENUM('CLAIMED','REDEEMED') NOT NULL DEFAULT 'CLAIMED',
 invoice_id BIGINT UNSIGNED NULL UNIQUE,
 percent_off SMALLINT UNSIGNED NOT NULL CHECK(percent_off IN (10,20,25)),
 illustrated_base_paise INT UNSIGNED NULL,
 illustrated_discount_paise INT UNSIGNED NULL,
 illustrated_remaining_paise INT UNSIGNED NULL,
 claimed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 redeemed_at TIMESTAMP NULL DEFAULT NULL,
 UNIQUE(patient_id,coupon_id),
 INDEX(patient_id,id),
 FOREIGN KEY(coupon_id) REFERENCES demo_coupons(id),
 FOREIGN KEY(patient_id) REFERENCES users(id),
 FOREIGN KEY(invoice_id) REFERENCES demo_training_invoices(id),
 CHECK((status='CLAIMED' AND invoice_id IS NULL AND redeemed_at IS NULL AND illustrated_base_paise IS NULL AND illustrated_discount_paise IS NULL AND illustrated_remaining_paise IS NULL)
 OR (status='REDEEMED' AND invoice_id IS NOT NULL AND redeemed_at IS NOT NULL AND illustrated_base_paise IS NOT NULL AND illustrated_discount_paise IS NOT NULL AND illustrated_remaining_paise IS NOT NULL AND illustrated_base_paise=10000 AND illustrated_discount_paise=percent_off*100 AND illustrated_remaining_paise=10000-illustrated_discount_paise))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

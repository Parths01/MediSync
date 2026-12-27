-- Fictional nonprescription wishlist/cart and local request checkout receipts.
CREATE TABLE IF NOT EXISTS demo_pharmacy_wishlist (
 patient_id BIGINT UNSIGNED NOT NULL,pharmacy_id BIGINT UNSIGNED NOT NULL,medicine_id BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(patient_id,pharmacy_id,medicine_id),FOREIGN KEY(patient_id) REFERENCES users(id),
 FOREIGN KEY(pharmacy_id,medicine_id) REFERENCES pharmacy_catalog(pharmacy_id,medicine_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_pharmacy_cart (
 patient_id BIGINT UNSIGNED NOT NULL,pharmacy_id BIGINT UNSIGNED NOT NULL,medicine_id BIGINT UNSIGNED NOT NULL,
 quantity SMALLINT UNSIGNED NOT NULL CHECK(quantity BETWEEN 1 AND 10),
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY(patient_id,pharmacy_id,medicine_id),FOREIGN KEY(patient_id) REFERENCES users(id),
 FOREIGN KEY(pharmacy_id,medicine_id) REFERENCES pharmacy_catalog(pharmacy_id,medicine_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_pharmacy_checkouts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,
 checkout_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 illustrative_total_paise INT UNSIGNED NOT NULL CHECK(illustrative_total_paise BETWEEN 2500 AND 500000),
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(patient_id,checkout_key),FOREIGN KEY(patient_id) REFERENCES users(id),INDEX(patient_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_pharmacy_checkout_items (
 checkout_id BIGINT UNSIGNED NOT NULL,request_id BIGINT UNSIGNED NOT NULL UNIQUE,
 illustrative_unit_paise INT UNSIGNED NOT NULL CHECK(illustrative_unit_paise=2500),
 PRIMARY KEY(checkout_id,request_id),FOREIGN KEY(checkout_id) REFERENCES demo_pharmacy_checkouts(id),
 FOREIGN KEY(request_id) REFERENCES pharmacy_requests(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

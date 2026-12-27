-- Fictional local supplier and inventory-receipt exercise. No real purchasing.
CREATE TABLE IF NOT EXISTS demo_pharmacy_suppliers (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,organization_id BIGINT UNSIGNED NOT NULL,
 label ENUM('DEMO-SUPPLIER-A','DEMO-SUPPLIER-B','DEMO-SUPPLIER-C') NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(organization_id,label),UNIQUE(id,organization_id),FOREIGN KEY(organization_id) REFERENCES organizations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_pharmacy_purchases (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,organization_id BIGINT UNSIGNED NOT NULL,supplier_id BIGINT UNSIGNED NOT NULL,batch_id BIGINT UNSIGNED NOT NULL,
 quantity INT UNSIGNED NOT NULL CHECK(quantity BETWEEN 1 AND 10000),
 status ENUM('REQUESTED','RECEIVED','CANCELLED') NOT NULL DEFAULT 'REQUESTED',
 active_batch BIGINT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status='REQUESTED' THEN batch_id ELSE NULL END) STORED,
 received_movement_id BIGINT UNSIGNED NULL UNIQUE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK((status='RECEIVED' AND received_movement_id IS NOT NULL) OR (status<>'RECEIVED' AND received_movement_id IS NULL)),
 UNIQUE(active_batch),FOREIGN KEY(organization_id) REFERENCES organizations(id),
 FOREIGN KEY(supplier_id,organization_id) REFERENCES demo_pharmacy_suppliers(id,organization_id),
 FOREIGN KEY(batch_id) REFERENCES demo_pharmacy_batches(id),FOREIGN KEY(received_movement_id) REFERENCES demo_pharmacy_stock_movements(id),
 INDEX(organization_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

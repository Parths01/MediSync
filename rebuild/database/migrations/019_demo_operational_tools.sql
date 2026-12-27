-- Administrative synthetic inventory, sample chain and facility training. No actual dispensing, specimen or staffing.
CREATE TABLE IF NOT EXISTS demo_pharmacy_batches (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,pharmacy_id BIGINT UNSIGNED NOT NULL,medicine_id BIGINT UNSIGNED NOT NULL,batch_label VARCHAR(40) NOT NULL,
 quantity INT UNSIGNED NOT NULL CHECK(quantity<=10000),expiry_date DATE NULL,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE(pharmacy_id,medicine_id,batch_label),FOREIGN KEY(pharmacy_id,medicine_id) REFERENCES pharmacy_catalog(pharmacy_id,medicine_id),INDEX(pharmacy_id,medicine_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_pharmacy_stock_movements (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,batch_id BIGINT UNSIGNED NOT NULL,actor_id BIGINT UNSIGNED NOT NULL,action ENUM('ADD','REMOVE') NOT NULL,
 quantity INT UNSIGNED NOT NULL CHECK(quantity BETWEEN 1 AND 10000),balance_after INT UNSIGNED NOT NULL CHECK(balance_after<=10000),reason ENUM('training_count','training_adjustment') NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(batch_id) REFERENCES demo_pharmacy_batches(id),FOREIGN KEY(actor_id) REFERENCES users(id),INDEX(batch_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_lab_samples (
 request_id BIGINT UNSIGNED PRIMARY KEY,sample_reference VARCHAR(40) NOT NULL UNIQUE,stage ENUM('REGISTERED','RECEIVED','PROCESSING','COMPLETED','CANCELLED') NOT NULL,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,FOREIGN KEY(request_id) REFERENCES lab_requests(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_lab_sample_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,request_id BIGINT UNSIGNED NOT NULL,actor_id BIGINT UNSIGNED NOT NULL,stage ENUM('REGISTERED','RECEIVED','PROCESSING','COMPLETED','CANCELLED') NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(request_id) REFERENCES demo_lab_samples(request_id),FOREIGN KEY(actor_id) REFERENCES users(id),INDEX(request_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_shifts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,hospital_id BIGINT UNSIGNED NOT NULL,staff_id BIGINT UNSIGNED NOT NULL,shift_date DATE NOT NULL,start_time TIME NOT NULL,end_time TIME NOT NULL,
 status ENUM('ACTIVE','CANCELLED') NOT NULL DEFAULT 'ACTIVE',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK(end_time>start_time),FOREIGN KEY(hospital_id,staff_id) REFERENCES organization_members(organization_id,user_id),INDEX(staff_id,shift_date,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_equipment (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,hospital_id BIGINT UNSIGNED NOT NULL,label VARCHAR(100) NOT NULL,category ENUM('training_device','office','facility') NOT NULL,
 status ENUM('AVAILABLE','MAINTENANCE','RETIRED') NOT NULL DEFAULT 'AVAILABLE',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE(hospital_id,label),FOREIGN KEY(hospital_id) REFERENCES organizations(id),INDEX(hospital_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

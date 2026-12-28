CREATE TABLE IF NOT EXISTS users (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 email VARCHAR(255) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL,
 display_name VARCHAR(120) NOT NULL, role ENUM('patient','doctor','hospital_admin','receptionist','pharmacist','lab_technician','ambulance_operator','insurance_manager','support_executive','super_admin') NOT NULL DEFAULT 'patient',
 is_active BOOLEAN NOT NULL DEFAULT TRUE, email_verified_at TIMESTAMP NULL, is_demo BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS sessions (
 id CHAR(36) PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL, refresh_hash CHAR(64) NOT NULL UNIQUE, expiry DATETIME NOT NULL,
 revoked_at DATETIME NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 device_label VARCHAR(40) NOT NULL DEFAULT 'Unknown browser', last_seen_at DATETIME NULL, generation INT UNSIGNED NOT NULL DEFAULT 0,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE, INDEX(user_id,revoked_at,expiry)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS organizations (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, name VARCHAR(160) NOT NULL, type ENUM('hospital','pharmacy','laboratory','ambulance','insurer') NOT NULL,
 city VARCHAR(100) NOT NULL, verified BOOLEAN NOT NULL DEFAULT FALSE, is_demo BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS organization_members (
 organization_id BIGINT UNSIGNED NOT NULL,user_id BIGINT UNSIGNED NOT NULL, PRIMARY KEY(organization_id,user_id),
 FOREIGN KEY(organization_id) REFERENCES organizations(id),FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS patient_profiles (
 user_id BIGINT UNSIGNED PRIMARY KEY, phone VARCHAR(30), city VARCHAR(100), preferred_language VARCHAR(10) DEFAULT 'en',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS specialties (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(120) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS doctors (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL UNIQUE, organization_id BIGINT UNSIGNED,
 specialty_id BIGINT UNSIGNED NOT NULL, bio VARCHAR(1000) NOT NULL DEFAULT '', city VARCHAR(100) NOT NULL,
 consultation_fee_paise INT UNSIGNED NOT NULL DEFAULT 0, registration_number VARCHAR(100), verified BOOLEAN NOT NULL DEFAULT FALSE, is_demo BOOLEAN NOT NULL DEFAULT FALSE,
 FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(organization_id) REFERENCES organizations(id), FOREIGN KEY(specialty_id) REFERENCES specialties(id),
 INDEX(city, specialty_id, verified), FULLTEXT(bio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS appointment_slots (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, doctor_id BIGINT UNSIGNED NOT NULL, starts_at DATETIME NOT NULL, ends_at DATETIME NOT NULL,
 enabled BOOLEAN NOT NULL DEFAULT TRUE, UNIQUE(doctor_id,starts_at), CHECK(ends_at > starts_at),
 FOREIGN KEY(doctor_id) REFERENCES doctors(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS appointments (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, patient_id BIGINT UNSIGNED NOT NULL, slot_id BIGINT UNSIGNED NOT NULL,
 consultation_type ENUM('in_person','online') NOT NULL, reason VARCHAR(1000) NOT NULL,
 status ENUM('PENDING','CONFIRMED','CHECKED_IN','IN_PROGRESS','COMPLETED','CANCELLED','NO_SHOW') NOT NULL DEFAULT 'PENDING',
 active_slot BIGINT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status IN ('PENDING','CONFIRMED','CHECKED_IN','IN_PROGRESS') THEN slot_id ELSE NULL END) STORED,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE(active_slot), FOREIGN KEY(patient_id) REFERENCES users(id), FOREIGN KEY(slot_id) REFERENCES appointment_slots(id), INDEX(patient_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS notification_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,user_id BIGINT UNSIGNED NOT NULL,title VARCHAR(140) NOT NULL,
 body VARCHAR(500) NOT NULL, read_at TIMESTAMP NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id),INDEX(user_id,read_at,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS health_measurements (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, patient_id BIGINT UNSIGNED NOT NULL,
 metric ENUM('weight','heart_rate','blood_glucose','temperature','oxygen_saturation','sleep','water','steps','systolic_bp','diastolic_bp') NOT NULL,
 value DECIMAL(10,3) NOT NULL, unit VARCHAR(24) NOT NULL, measured_at DATETIME NOT NULL, source ENUM('patient_entered','clinician_verified') NOT NULL DEFAULT 'patient_entered',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, CHECK(value>=0), FOREIGN KEY(patient_id) REFERENCES users(id), INDEX(patient_id,metric,measured_at), INDEX ix_owner_measurement_source_time(patient_id,source,measured_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS medication_reminders (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,medicine_name VARCHAR(160) NOT NULL,
 dose_text VARCHAR(120) NOT NULL,instructions VARCHAR(500), reminder_time TIME NOT NULL,start_date DATE NOT NULL,end_date DATE NULL,enabled BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK(end_date IS NULL OR end_date>=start_date),FOREIGN KEY(patient_id) REFERENCES users(id),INDEX(patient_id,enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS medication_logs (
 reminder_id BIGINT UNSIGNED NOT NULL,occurrence_date DATE NOT NULL,status ENUM('taken','skipped') NOT NULL,logged_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY(reminder_id,occurrence_date),FOREIGN KEY(reminder_id) REFERENCES medication_reminders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS consent_records (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,grantee_id BIGINT UNSIGNED NOT NULL,
 scope ENUM('medical_records','prescriptions') NOT NULL,expires_at DATETIME NOT NULL,revoked_at DATETIME NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(patient_id) REFERENCES users(id),FOREIGN KEY(grantee_id) REFERENCES users(id),INDEX(patient_id,grantee_id,scope,expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS medical_records (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,created_by BIGINT UNSIGNED NOT NULL,title VARCHAR(160) NOT NULL,
 category ENUM('patient_note','consultation','laboratory','imaging','vaccination','allergy','other') NOT NULL, content TEXT NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(patient_id) REFERENCES users(id),FOREIGN KEY(created_by) REFERENCES users(id),INDEX(patient_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS audit_logs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, actor_id BIGINT UNSIGNED NULL, action VARCHAR(100) NOT NULL, resource_type VARCHAR(60) NOT NULL, resource_id VARCHAR(100) NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(actor_id) REFERENCES users(id) ON DELETE SET NULL,INDEX(actor_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS support_tickets (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL, subject VARCHAR(180) NOT NULL, message TEXT NOT NULL,
 status ENUM('OPEN','IN_PROGRESS','RESOLVED') NOT NULL DEFAULT 'OPEN',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id),INDEX(user_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Synthetic service requests only; no billing, clinical order, dispense or dispatch.
CREATE TABLE IF NOT EXISTS medicines (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(160) NOT NULL,
 category VARCHAR(80) NOT NULL, prescription_required BOOLEAN NOT NULL DEFAULT TRUE,
 is_demo BOOLEAN NOT NULL DEFAULT FALSE, source_reference VARCHAR(255),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE(name,is_demo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS pharmacy_catalog (
 pharmacy_id BIGINT UNSIGNED NOT NULL, medicine_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(pharmacy_id,medicine_id),
 FOREIGN KEY(pharmacy_id) REFERENCES organizations(id),
 FOREIGN KEY(medicine_id) REFERENCES medicines(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS lab_tests (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(160) NOT NULL,
 category VARCHAR(80) NOT NULL,is_demo BOOLEAN NOT NULL DEFAULT FALSE, source_reference VARCHAR(255),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE(name,is_demo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS lab_catalog (
 lab_id BIGINT UNSIGNED NOT NULL,test_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(lab_id,test_id),
 FOREIGN KEY(lab_id) REFERENCES organizations(id),
 FOREIGN KEY(test_id) REFERENCES lab_tests(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS pharmacy_requests (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,
 pharmacy_id BIGINT UNSIGNED NOT NULL,medicine_id BIGINT UNSIGNED NOT NULL,
 quantity SMALLINT UNSIGNED NOT NULL CHECK(quantity BETWEEN 1 AND 10),
 status ENUM('REQUESTED','REVIEWED','DECLINED','CANCELLED') NOT NULL DEFAULT 'REQUESTED',
 is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(patient_id) REFERENCES users(id),FOREIGN KEY(pharmacy_id,medicine_id) REFERENCES pharmacy_catalog(pharmacy_id,medicine_id),
 INDEX(patient_id,created_at),INDEX(pharmacy_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS lab_requests (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,
 lab_id BIGINT UNSIGNED NOT NULL,test_id BIGINT UNSIGNED NOT NULL,requested_date DATE NOT NULL,
 status ENUM('REQUESTED','REVIEWED','DECLINED','CANCELLED') NOT NULL DEFAULT 'REQUESTED',
 is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(patient_id) REFERENCES users(id),FOREIGN KEY(lab_id,test_id) REFERENCES lab_catalog(lab_id,test_id),
 INDEX(patient_id,created_at),INDEX(lab_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS insurance_requests (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,
 insurer_id BIGINT UNSIGNED NULL,provider_name VARCHAR(160) NOT NULL,policy_reference VARCHAR(90) NOT NULL,
 description VARCHAR(1000) NOT NULL,
 status ENUM('REQUESTED','REVIEWED','DECLINED','CANCELLED') NOT NULL DEFAULT 'REQUESTED',
 is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(patient_id) REFERENCES users(id),FOREIGN KEY(insurer_id) REFERENCES organizations(id),
 INDEX(patient_id,created_at),INDEX(insurer_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS organization_applications (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,applicant_id BIGINT UNSIGNED NOT NULL,
 name VARCHAR(160) NOT NULL,type ENUM('hospital','pharmacy','laboratory','ambulance','insurer') NOT NULL,
 city VARCHAR(100) NOT NULL,requested_role ENUM('doctor','hospital_admin','receptionist','pharmacist','lab_technician','ambulance_operator','insurance_manager') NOT NULL,
 documents_note VARCHAR(1000) NOT NULL,status ENUM('REQUESTED','REVIEWED','DECLINED','CANCELLED') NOT NULL DEFAULT 'REQUESTED',
 is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(applicant_id) REFERENCES users(id),INDEX(applicant_id,created_at),INDEX(status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Non-PII synthetic seed IDs are assigned transactionally by guarded seed script.
CREATE TABLE IF NOT EXISTS appointment_reschedules (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,appointment_id BIGINT UNSIGNED NOT NULL,patient_id BIGINT UNSIGNED NOT NULL,
 previous_slot_id BIGINT UNSIGNED NOT NULL,new_slot_id BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(appointment_id) REFERENCES appointments(id),FOREIGN KEY(patient_id) REFERENCES users(id),
 FOREIGN KEY(previous_slot_id) REFERENCES appointment_slots(id),FOREIGN KEY(new_slot_id) REFERENCES appointment_slots(id),INDEX(appointment_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS family_profiles (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,owner_id BIGINT UNSIGNED NOT NULL,name VARCHAR(120) NOT NULL,
 relationship ENUM('partner','child','parent','sibling','other') NOT NULL,
 age_band ENUM('child','adolescent','adult','older_adult') NOT NULL,
 is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(owner_id) REFERENCES users(id),INDEX(owner_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS passport_shares (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,label VARCHAR(120) NOT NULL,
 token_hash CHAR(64) NOT NULL UNIQUE,expires_at DATETIME NOT NULL,revoked_at DATETIME NULL,
 is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(patient_id) REFERENCES users(id),
 INDEX(patient_id,created_at),INDEX(expires_at,revoked_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS passport_access_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,share_id BIGINT UNSIGNED NOT NULL,
 accessed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(share_id) REFERENCES passport_shares(id),INDEX(share_id,accessed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS hospital_wards (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,hospital_id BIGINT UNSIGNED NOT NULL,name VARCHAR(100) NOT NULL,
 is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),UNIQUE(hospital_id,name),FOREIGN KEY(hospital_id) REFERENCES organizations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS hospital_beds (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,ward_id BIGINT UNSIGNED NOT NULL,bed_label VARCHAR(50) NOT NULL,
 bed_type ENUM('general','private','intensive_demo') NOT NULL,maintenance BOOLEAN NOT NULL DEFAULT FALSE,
 is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),
 FOREIGN KEY(ward_id) REFERENCES hospital_wards(id),UNIQUE(ward_id,bed_label)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS hospital_intake_requests (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,hospital_id BIGINT UNSIGNED NOT NULL,
 bed_id BIGINT UNSIGNED NOT NULL,requested_date DATE NOT NULL,notes VARCHAR(1000) NOT NULL,
 status ENUM('REQUESTED','RESERVED','DECLINED','CANCELLED','RELEASED') NOT NULL DEFAULT 'REQUESTED',
 reserved_bed BIGINT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status='RESERVED' THEN bed_id ELSE NULL END) STORED,
 is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE(reserved_bed),FOREIGN KEY(patient_id) REFERENCES users(id),FOREIGN KEY(hospital_id) REFERENCES organizations(id),
 FOREIGN KEY(bed_id) REFERENCES hospital_beds(id),INDEX(patient_id,created_at),INDEX(hospital_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS appointment_messages (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,appointment_id BIGINT UNSIGNED NOT NULL,sender_id BIGINT UNSIGNED NOT NULL,
 sender_role ENUM('patient','doctor') NOT NULL,body VARCHAR(2000) NOT NULL,is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(appointment_id) REFERENCES appointments(id),FOREIGN KEY(sender_id) REFERENCES users(id),INDEX(appointment_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS consultation_demo_notes (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,appointment_id BIGINT UNSIGNED NOT NULL,author_id BIGINT UNSIGNED NOT NULL,
 title VARCHAR(160) NOT NULL,summary VARCHAR(2000) NOT NULL,status ENUM('DRAFT','SHARED') NOT NULL DEFAULT 'DRAFT',
 is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,shared_at TIMESTAMP NULL,
 FOREIGN KEY(appointment_id) REFERENCES appointments(id),FOREIGN KEY(author_id) REFERENCES users(id),INDEX(appointment_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS prescription_demo_drafts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,appointment_id BIGINT UNSIGNED NOT NULL,author_id BIGINT UNSIGNED NOT NULL,
 label VARCHAR(160) NOT NULL,demo_item VARCHAR(160) NOT NULL,instructions VARCHAR(1000) NOT NULL,status ENUM('DRAFT','SHARED') NOT NULL DEFAULT 'DRAFT',
 is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,shared_at TIMESTAMP NULL,
 FOREIGN KEY(appointment_id) REFERENCES appointments(id),FOREIGN KEY(author_id) REFERENCES users(id),INDEX(appointment_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS lab_demo_reports (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,request_id BIGINT UNSIGNED NOT NULL,author_id BIGINT UNSIGNED NOT NULL,
 title VARCHAR(160) NOT NULL,summary VARCHAR(2000) NOT NULL,status ENUM('DRAFT','SHARED') NOT NULL DEFAULT 'DRAFT',
 is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,shared_at TIMESTAMP NULL,
 FOREIGN KEY(request_id) REFERENCES lab_requests(id),FOREIGN KEY(author_id) REFERENCES users(id),INDEX(request_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS support_demo_scope (
 ticket_id BIGINT UNSIGNED PRIMARY KEY,is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),
 consented_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(ticket_id) REFERENCES support_tickets(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS support_messages (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,ticket_id BIGINT UNSIGNED NOT NULL,sender_id BIGINT UNSIGNED NOT NULL,
 sender_role ENUM('owner','support') NOT NULL,body VARCHAR(2000) NOT NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(ticket_id) REFERENCES support_tickets(id),FOREIGN KEY(sender_id) REFERENCES users(id),INDEX(ticket_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS record_demo_attachments (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,record_id BIGINT UNSIGNED NOT NULL,owner_id BIGINT UNSIGNED NOT NULL,
 file_name VARCHAR(95) NOT NULL,content_text TEXT NOT NULL,size_bytes INT UNSIGNED NOT NULL CHECK(size_bytes BETWEEN 1 AND 8192),
 sha256 CHAR(64) NOT NULL,is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(record_id) REFERENCES medical_records(id),FOREIGN KEY(owner_id) REFERENCES users(id),INDEX(record_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_help_articles (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,author_id BIGINT UNSIGNED NOT NULL,
 title VARCHAR(160) NOT NULL,summary VARCHAR(300) NOT NULL,body TEXT NOT NULL,
 category ENUM('platform_help','privacy','account','demo_workflow') NOT NULL,
 status ENUM('DRAFT','PUBLISHED','ARCHIVED') NOT NULL DEFAULT 'DRAFT',is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),
 published_at DATETIME NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(author_id) REFERENCES users(id),INDEX(status,category,published_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_appointment_reviews (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,appointment_id BIGINT UNSIGNED NOT NULL UNIQUE,patient_id BIGINT UNSIGNED NOT NULL,
 doctor_id BIGINT UNSIGNED NOT NULL,rating TINYINT UNSIGNED NOT NULL CHECK(rating BETWEEN 1 AND 5),comment VARCHAR(500) NOT NULL,
 status ENUM('PENDING','PUBLISHED','REJECTED','WITHDRAWN') NOT NULL DEFAULT 'PENDING',
 is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(appointment_id) REFERENCES appointments(id),FOREIGN KEY(patient_id) REFERENCES users(id),FOREIGN KEY(doctor_id) REFERENCES doctors(id),
 INDEX(doctor_id,status,created_at),INDEX(patient_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_emergency_exercises (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,organization_id BIGINT UNSIGNED NOT NULL,
 scenario ENUM('practice_navigation','practice_contact','practice_checklist') NOT NULL,
 status ENUM('RECORDED','REVIEWED','CANCELLED') NOT NULL DEFAULT 'RECORDED',is_demo BOOLEAN NOT NULL DEFAULT TRUE CHECK(is_demo=TRUE),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(patient_id) REFERENCES users(id),FOREIGN KEY(organization_id) REFERENCES organizations(id),
 INDEX(patient_id,created_at),INDEX(organization_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS login_history (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL,
 event ENUM('LOGIN_SUCCESS','LOGIN_FAILED','PASSWORD_CHANGED','LOGOUT_ALL','SESSION_REVOKED') NOT NULL,
 device_label VARCHAR(40) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE, INDEX(user_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS favorite_doctors (
 patient_id BIGINT UNSIGNED NOT NULL, doctor_id BIGINT UNSIGNED NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(patient_id,doctor_id), FOREIGN KEY(patient_id) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY(doctor_id) REFERENCES doctors(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS favorite_hospitals (
 patient_id BIGINT UNSIGNED NOT NULL, hospital_id BIGINT UNSIGNED NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(patient_id,hospital_id), FOREIGN KEY(patient_id) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY(hospital_id) REFERENCES organizations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Administrative coordination only; no treatment, automatic booking or clinical status changes.
CREATE TABLE IF NOT EXISTS demo_appointment_waitlist (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, patient_id BIGINT UNSIGNED NOT NULL, doctor_id BIGINT UNSIGNED NOT NULL,
 requested_date DATE NOT NULL, status ENUM('WAITING','REVIEWED','DECLINED','CANCELLED') NOT NULL DEFAULT 'WAITING',
 active_date DATE GENERATED ALWAYS AS (CASE WHEN status IN ('WAITING','REVIEWED') THEN requested_date ELSE NULL END) STORED,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(patient_id) REFERENCES users(id), FOREIGN KEY(doctor_id) REFERENCES doctors(id),
 UNIQUE(patient_id,doctor_id,active_date), INDEX(doctor_id,status,requested_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_appointment_queue (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, appointment_id BIGINT UNSIGNED NOT NULL,
 status ENUM('WAITING','CALLED','COMPLETED','CANCELLED') NOT NULL DEFAULT 'WAITING',
 active_appointment_id BIGINT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status IN ('WAITING','CALLED') THEN appointment_id ELSE NULL END) STORED,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(appointment_id) REFERENCES appointments(id), UNIQUE(active_appointment_id), INDEX(appointment_id,status), INDEX(status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS notification_preferences (
 user_id BIGINT UNSIGNED PRIMARY KEY, unread_only BOOLEAN NOT NULL DEFAULT FALSE, page_size SMALLINT UNSIGNED NOT NULL DEFAULT 100,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK(page_size IN (25,50,100)), FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Training scenario only; independent of appointment, order, or financial settlement.
CREATE TABLE IF NOT EXISTS demo_payment_simulations (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, patient_id BIGINT UNSIGNED NOT NULL,
 reference VARCHAR(40) NOT NULL UNIQUE, amount_paise INT UNSIGNED NOT NULL DEFAULT 10000, currency CHAR(3) NOT NULL DEFAULT 'INR',
 status ENUM('SIMULATED_SUCCESS','SIMULATED_DECLINED') NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 CHECK(amount_paise=10000), CHECK(currency='INR'),
 FOREIGN KEY(patient_id) REFERENCES users(id), INDEX(patient_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS account_action_tokens (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,user_id BIGINT UNSIGNED NOT NULL,
 purpose ENUM('EMAIL_VERIFICATION','PASSWORD_RECOVERY') NOT NULL,token_hash CHAR(64) NOT NULL UNIQUE,
 expires_at DATETIME NOT NULL,consumed_at DATETIME NULL,revoked_at DATETIME NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,INDEX(user_id,purpose,expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_provider_leaves (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,doctor_id BIGINT UNSIGNED NOT NULL,start_date DATE NOT NULL,end_date DATE NOT NULL,
 status ENUM('ACTIVE','CANCELLED') NOT NULL DEFAULT 'ACTIVE',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK(end_date>=start_date),FOREIGN KEY(doctor_id) REFERENCES doctors(id),INDEX(doctor_id,status,start_date,end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Optional synthetic MFA. Raw enrollment secret and backup codes are never persisted.
CREATE TABLE IF NOT EXISTS demo_mfa_credentials (
 user_id BIGINT UNSIGNED PRIMARY KEY,status ENUM('PENDING','ENABLED') NOT NULL,
 encrypted_secret VARBINARY(128) NOT NULL,iv BINARY(12) NOT NULL,auth_tag BINARY(16) NOT NULL,
 pending_expiry DATETIME NULL,last_used_step BIGINT UNSIGNED NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_mfa_backup_codes (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,user_id BIGINT UNSIGNED NOT NULL,
 code_digest CHAR(64) NOT NULL UNIQUE,used_at DATETIME NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES demo_mfa_credentials(user_id) ON DELETE CASCADE,INDEX(user_id,used_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Separate coordination-only tables. No symptoms, medical reasons, clinical records or identity documents.
CREATE TABLE IF NOT EXISTS scheduling_providers (
 id CHAR(36) PRIMARY KEY, user_id BIGINT UNSIGNED NOT NULL UNIQUE,
 public_name VARCHAR(100) NOT NULL, city VARCHAR(80) NOT NULL,
 status ENUM('PENDING','APPROVED','REJECTED','SUSPENDED') NOT NULL DEFAULT 'PENDING',
 evidence_ref VARCHAR(80), reviewed_by BIGINT UNSIGNED, reviewed_at DATETIME,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(reviewed_by) REFERENCES users(id), INDEX(status,city)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS scheduling_slots (
 id CHAR(36) PRIMARY KEY, provider_id CHAR(36) NOT NULL, starts_at DATETIME NOT NULL, ends_at DATETIME NOT NULL,
 enabled BOOLEAN NOT NULL DEFAULT TRUE, FOREIGN KEY(provider_id) REFERENCES scheduling_providers(id),
 UNIQUE(provider_id,starts_at), CHECK(ends_at=DATE_ADD(starts_at, INTERVAL 30 MINUTE)), INDEX(provider_id,enabled,starts_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS scheduling_bookings (
 id CHAR(36) PRIMARY KEY, slot_id CHAR(36) NOT NULL, patient_id BIGINT UNSIGNED NOT NULL,
 status ENUM('BOOKED','CANCELLED') NOT NULL DEFAULT 'BOOKED',
 active_slot CHAR(36) GENERATED ALWAYS AS (CASE WHEN status='BOOKED' THEN slot_id ELSE NULL END) STORED,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE(active_slot), FOREIGN KEY(slot_id) REFERENCES scheduling_slots(id), FOREIGN KEY(patient_id) REFERENCES users(id), INDEX(patient_id,status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS scheduling_audit (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 action ENUM('LISTING_REQUESTED','LISTING_APPROVED','LISTING_REJECTED','LISTING_SUSPENDED','SLOT_CREATED','SLOT_ENABLED','SLOT_DISABLED','BOOKING_CREATED','BOOKING_CANCELLED','BOOKING_RESCHEDULED') NOT NULL,
 actor_id BIGINT UNSIGNED NOT NULL, resource_id CHAR(36) NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(actor_id) REFERENCES users(id), INDEX(created_at,action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Offline synthetic dataset import receipts and stable source-to-local references.
-- Production runtime accounts have no privileges on these tables.
CREATE TABLE IF NOT EXISTS demo_dataset_imports (
 dataset_id VARCHAR(80) PRIMARY KEY, checksum CHAR(64) NOT NULL UNIQUE,
 row_count INT UNSIGNED NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_dataset_entities (
 dataset_id VARCHAR(80) NOT NULL, entity_type VARCHAR(40) NOT NULL,
 external_id VARCHAR(80) NOT NULL UNIQUE, internal_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(dataset_id,entity_type,external_id), FOREIGN KEY(dataset_id) REFERENCES demo_dataset_imports(dataset_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Independent operator-reviewed identity provisioning metadata, not a clinical credential registry.
CREATE TABLE IF NOT EXISTS production_account_provisioning (
 user_id BIGINT UNSIGNED PRIMARY KEY,
 evidence_ref VARCHAR(80) NOT NULL,
 must_rotate BOOLEAN NOT NULL DEFAULT TRUE,
 initial_expires_at DATETIME NOT NULL,
 rotated_at DATETIME NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE RESTRICT,
 CHECK((must_rotate=TRUE AND rotated_at IS NULL) OR (must_rotate=FALSE AND rotated_at IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Owner-only synthetic tracking metadata, never clinical advice or actual medication delivery.
CREATE TABLE IF NOT EXISTS demo_health_goals (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,
 metric ENUM('weight','heart_rate','blood_glucose','temperature','oxygen_saturation','sleep','water','steps','systolic_bp','diastolic_bp') NOT NULL,
 target DECIMAL(10,3) NOT NULL,unit VARCHAR(24) NOT NULL,direction ENUM('at_least','at_most','track_only') NOT NULL,
 start_date DATE NOT NULL,end_date DATE NOT NULL,status ENUM('ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK(target>=0),CHECK(end_date>=start_date),FOREIGN KEY(patient_id) REFERENCES users(id),INDEX(patient_id,status,metric,start_date,end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_reminder_snoozes (
 reminder_id BIGINT UNSIGNED NOT NULL,occurrence_date DATE NOT NULL,snoozed_until DATETIME NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY(reminder_id,occurrence_date),FOREIGN KEY(reminder_id) REFERENCES medication_reminders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_reminder_refills (
 reminder_id BIGINT UNSIGNED PRIMARY KEY,refill_due_date DATE NULL,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(reminder_id) REFERENCES medication_reminders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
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

-- Owner-controlled platform-help library and reviewed synthetic editorial scheduling.
CREATE TABLE IF NOT EXISTS demo_article_library (
 user_id BIGINT UNSIGNED NOT NULL,article_id BIGINT UNSIGNED NOT NULL,bookmarked BOOLEAN NOT NULL DEFAULT FALSE,last_read_at DATETIME NULL,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,article_id),FOREIGN KEY(user_id) REFERENCES users(id),FOREIGN KEY(article_id) REFERENCES demo_help_articles(id),INDEX(user_id,updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_article_publication_schedules (
 article_id BIGINT UNSIGNED PRIMARY KEY,approved_by BIGINT UNSIGNED NOT NULL,approved_hash CHAR(64) NOT NULL,scheduled_at DATETIME NOT NULL,
 status ENUM('SCHEDULED','CANCELLED','PUBLISHED') NOT NULL DEFAULT 'SCHEDULED',approved_at DATETIME NOT NULL,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(article_id) REFERENCES demo_help_articles(id),FOREIGN KEY(approved_by) REFERENCES users(id),INDEX(status,scheduled_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Revision state isolates moderation, reports and provider replies from later edits.
CREATE TABLE IF NOT EXISTS demo_review_revision_state (
 review_id BIGINT UNSIGNED PRIMARY KEY,revision INT UNSIGNED NOT NULL CHECK(revision BETWEEN 2 AND 1000),updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(review_id) REFERENCES demo_appointment_reviews(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_review_reports (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,review_id BIGINT UNSIGNED NOT NULL,review_revision INT UNSIGNED NOT NULL CHECK(review_revision BETWEEN 1 AND 1000),reporter_id BIGINT UNSIGNED NOT NULL,
 reason ENUM('private_identifiers','clinical_claim','abuse','other') NOT NULL,status ENUM('OPEN','RESOLVED') NOT NULL DEFAULT 'OPEN',resolution ENUM('DISMISSED','HIDDEN','OBSOLETE') NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,resolved_at DATETIME NULL,UNIQUE(review_id,review_revision,reporter_id),FOREIGN KEY(review_id) REFERENCES demo_appointment_reviews(id),FOREIGN KEY(reporter_id) REFERENCES users(id),INDEX(status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_review_provider_replies (
 review_id BIGINT UNSIGNED NOT NULL,review_revision INT UNSIGNED NOT NULL CHECK(review_revision BETWEEN 1 AND 1000),author_id BIGINT UNSIGNED NOT NULL,
 reply_version INT UNSIGNED NOT NULL DEFAULT 1 CHECK(reply_version BETWEEN 1 AND 1000),reply_text VARCHAR(500) NOT NULL,status ENUM('PENDING','PUBLISHED','REJECTED') NOT NULL DEFAULT 'PENDING',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY(review_id,review_revision),FOREIGN KEY(review_id) REFERENCES demo_appointment_reviews(id),FOREIGN KEY(author_id) REFERENCES users(id),INDEX(status,updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Ephemeral demo-only proof of possession, never real arrival or clinical care.
-- Raw token never persisted; security records must not be backed up or exported.
CREATE TABLE IF NOT EXISTS demo_checkin_tokens (
 appointment_id BIGINT UNSIGNED PRIMARY KEY,
 slot_id BIGINT UNSIGNED NOT NULL,
 token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 expires_at DATETIME NOT NULL,consumed_at DATETIME NULL,revoked_at DATETIME NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(appointment_id) REFERENCES appointments(id) ON DELETE CASCADE,
 FOREIGN KEY(slot_id) REFERENCES appointment_slots(id),
 INDEX(expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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

-- Owner-only local preferences and explicitly fictional contact metadata. No actual emergency contact or delivery.
CREATE TABLE IF NOT EXISTS demo_ui_preferences (
 user_id BIGINT UNSIGNED PRIMARY KEY,language ENUM('en','hi','mr','gu') NOT NULL DEFAULT 'en',updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_patient_contact_preferences (
 patient_id BIGINT UNSIGNED PRIMARY KEY,contact_label VARCHAR(60) NULL,relationship ENUM('family','friend','other') NULL,contact_email VARCHAR(80) NULL,
 preferred_contact ENUM('in_app','email_placeholder') NOT NULL DEFAULT 'in_app',updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK((contact_label IS NULL AND relationship IS NULL AND contact_email IS NULL) OR (contact_label IS NOT NULL AND relationship IS NOT NULL AND contact_email IS NOT NULL)),
 FOREIGN KEY(patient_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Record only new consented synthetic resolutions at the actual state transition.
-- No historical backfill or inferred resolution time. Consent revocation cascades.
CREATE TABLE IF NOT EXISTS demo_support_ticket_resolutions (
 ticket_id BIGINT UNSIGNED PRIMARY KEY,
 resolved_at DATETIME NOT NULL,
 FOREIGN KEY(ticket_id) REFERENCES support_demo_scope(ticket_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS demo_readiness_cards (
  patient_id BIGINT UNSIGNED PRIMARY KEY,
  card_id CHAR(33) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  know_emergency_number BOOLEAN NOT NULL DEFAULT FALSE,
  know_contact_plan BOOLEAN NOT NULL DEFAULT FALSE,
  know_demo_limits BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY(patient_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Owner-authored fictional personal administrative notes only. Legacy note
-- content remains the canonical latest version for existing consent readers.
CREATE TABLE IF NOT EXISTS demo_record_note_metadata (
 record_id BIGINT UNSIGNED PRIMARY KEY,
 category ENUM('personal_note','appointment_planning','document_checklist','account_and_access','reflection') NOT NULL,
 current_revision SMALLINT UNSIGNED NOT NULL CHECK(current_revision BETWEEN 1 AND 100),
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(record_id) REFERENCES medical_records(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_record_note_revisions (
 record_id BIGINT UNSIGNED NOT NULL,
 revision SMALLINT UNSIGNED NOT NULL CHECK(revision BETWEEN 1 AND 100),
 category ENUM('personal_note','appointment_planning','document_checklist','account_and_access','reflection') NOT NULL,
 title VARCHAR(160) NOT NULL,content TEXT NOT NULL,
 amended_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(record_id,revision),
 FOREIGN KEY(record_id) REFERENCES demo_record_note_metadata(record_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_consultation_revisions (
 draft_id BIGINT UNSIGNED NOT NULL, revision TINYINT UNSIGNED NOT NULL,
 label VARCHAR(160) NOT NULL, body VARCHAR(2000) NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(draft_id,revision), FOREIGN KEY(draft_id) REFERENCES consultation_demo_notes(id) ON DELETE CASCADE,
 CHECK(revision BETWEEN 1 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_prescription_revisions (
 draft_id BIGINT UNSIGNED NOT NULL, revision TINYINT UNSIGNED NOT NULL,
 label VARCHAR(160) NOT NULL, body VARCHAR(1000) NOT NULL, demo_item VARCHAR(160) NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(draft_id,revision), FOREIGN KEY(draft_id) REFERENCES prescription_demo_drafts(id) ON DELETE CASCADE,
 CHECK(revision BETWEEN 1 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_insurance_policies (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, patient_id BIGINT UNSIGNED NOT NULL, insurer_id BIGINT UNSIGNED NOT NULL,
 reference CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 valid_from DATE NOT NULL, valid_to DATE NOT NULL, renewal_reminder_date DATE NOT NULL,
 status ENUM('TRACKING','ARCHIVED') NOT NULL DEFAULT 'TRACKING', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK(valid_to>=valid_from),CHECK(renewal_reminder_date BETWEEN valid_from AND valid_to),
 FOREIGN KEY(patient_id) REFERENCES users(id), FOREIGN KEY(insurer_id) REFERENCES organizations(id),INDEX(patient_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_insurance_claims (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, policy_id BIGINT UNSIGNED NOT NULL,
 reference CHAR(35) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 scenario ENUM('document_check','eligibility_exercise','status_training') NOT NULL,
 status ENUM('REQUESTED','REVIEWED','NEEDS_INFORMATION','CANCELLED') NOT NULL DEFAULT 'REQUESTED',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 active_policy BIGINT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status IN ('REQUESTED','NEEDS_INFORMATION') THEN policy_id ELSE NULL END) STORED,
 UNIQUE(active_policy), FOREIGN KEY(policy_id) REFERENCES demo_insurance_policies(id),INDEX(policy_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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

CREATE TABLE IF NOT EXISTS demo_hospital_branches (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,hospital_id BIGINT UNSIGNED NOT NULL,label VARCHAR(100) NOT NULL,city VARCHAR(40) NOT NULL,status ENUM('ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(hospital_id,label),FOREIGN KEY(hospital_id) REFERENCES organizations(id),INDEX(hospital_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_departments (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,branch_id BIGINT UNSIGNED NOT NULL,label VARCHAR(100) NOT NULL,type ENUM('administration','outpatient_training','lab_training','facility') NOT NULL,status ENUM('ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(branch_id,label),FOREIGN KEY(branch_id) REFERENCES demo_hospital_branches(id),INDEX(branch_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_hours (
 hospital_id BIGINT UNSIGNED NOT NULL,`day` TINYINT UNSIGNED NOT NULL CHECK(`day`<=6),closed BOOLEAN NOT NULL,opens_at TIME NULL,closes_at TIME NULL,
 PRIMARY KEY(hospital_id,`day`),FOREIGN KEY(hospital_id) REFERENCES organizations(id),CHECK((closed=TRUE AND opens_at IS NULL AND closes_at IS NULL) OR (closed=FALSE AND opens_at IS NOT NULL AND closes_at>opens_at))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_service_settings (
 hospital_id BIGINT UNSIGNED PRIMARY KEY,appointments_open BOOLEAN NOT NULL DEFAULT TRUE,training_intake_open BOOLEAN NOT NULL DEFAULT TRUE,staff_scheduling_open BOOLEAN NOT NULL DEFAULT TRUE,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,FOREIGN KEY(hospital_id) REFERENCES organizations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_staff_assignments (
 hospital_id BIGINT UNSIGNED NOT NULL,staff_id BIGINT UNSIGNED NOT NULL,branch_id BIGINT UNSIGNED NOT NULL,department_id BIGINT UNSIGNED NOT NULL,status ENUM('ACTIVE','RELEASED') NOT NULL DEFAULT 'ACTIVE',updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY(hospital_id,staff_id),FOREIGN KEY(hospital_id,staff_id) REFERENCES organization_members(organization_id,user_id),FOREIGN KEY(branch_id) REFERENCES demo_hospital_branches(id),FOREIGN KEY(department_id) REFERENCES demo_hospital_departments(id),INDEX(branch_id,status),INDEX(department_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_maintenance (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,equipment_id BIGINT UNSIGNED NOT NULL,planned_date DATE NOT NULL,status ENUM('PLANNED','COMPLETED','CANCELLED') NOT NULL DEFAULT 'PLANNED',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 active_equipment BIGINT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status='PLANNED' THEN equipment_id ELSE NULL END) STORED,UNIQUE(active_equipment),FOREIGN KEY(equipment_id) REFERENCES demo_hospital_equipment(id),INDEX(equipment_id,planned_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_training_rooms (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,branch_id BIGINT UNSIGNED NOT NULL,label VARCHAR(100) NOT NULL,status ENUM('ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(branch_id,label),FOREIGN KEY(branch_id) REFERENCES demo_hospital_branches(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_training_room_sessions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,room_id BIGINT UNSIGNED NOT NULL,session_date DATE NOT NULL,starts_at TIME NOT NULL,ends_at TIME NOT NULL,status ENUM('PLANNED','COMPLETED','CANCELLED') NOT NULL DEFAULT 'PLANNED',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(room_id) REFERENCES demo_hospital_training_rooms(id),CHECK(ends_at>starts_at),INDEX(room_id,session_date,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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

-- Fictional catalog packages and administrative date requests. Not clinical bookings.
CREATE TABLE IF NOT EXISTS demo_lab_packages (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,lab_id BIGINT UNSIGNED NOT NULL,
 label ENUM('DEMO-PACKAGE-A','DEMO-PACKAGE-B','DEMO-PACKAGE-C') NOT NULL,
 illustrative_price_paise INT UNSIGNED NOT NULL CHECK(illustrative_price_paise BETWEEN 10000 AND 30000),
 enabled BOOLEAN NOT NULL DEFAULT TRUE,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE(lab_id,label),UNIQUE(id,lab_id),FOREIGN KEY(lab_id) REFERENCES organizations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_lab_package_items (
 package_id BIGINT UNSIGNED NOT NULL,lab_id BIGINT UNSIGNED NOT NULL,test_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(package_id,test_id),FOREIGN KEY(package_id,lab_id) REFERENCES demo_lab_packages(id,lab_id),
 FOREIGN KEY(lab_id,test_id) REFERENCES lab_catalog(lab_id,test_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_lab_package_bookings (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,package_id BIGINT UNSIGNED NOT NULL,lab_id BIGINT UNSIGNED NOT NULL,
 requested_date DATE NOT NULL,status ENUM('REQUESTED','REVIEWED','DECLINED','CANCELLED') NOT NULL DEFAULT 'REQUESTED',
 illustrative_price_paise INT UNSIGNED NOT NULL CHECK(illustrative_price_paise BETWEEN 10000 AND 30000),
 active_date DATE GENERATED ALWAYS AS (CASE WHEN status IN ('REQUESTED','REVIEWED') THEN requested_date ELSE NULL END) STORED,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE(patient_id,package_id,active_date),FOREIGN KEY(patient_id) REFERENCES users(id),
 FOREIGN KEY(package_id,lab_id) REFERENCES demo_lab_packages(id,lab_id),INDEX(lab_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS demo_security_login_state (
 user_id BIGINT UNSIGNED PRIMARY KEY,failed_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
 window_started_at DATETIME NULL,locked_until DATETIME NULL,last_browser_category VARCHAR(40) NULL,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,CHECK(failed_count<=5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_security_alerts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,user_id BIGINT UNSIGNED NOT NULL,
 kind ENUM('REPEATED_FAILED_SIGNIN','NEW_BROWSER_CATEGORY','PASSWORD_RECOVERY') NOT NULL,device_label VARCHAR(40) NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,read_at TIMESTAMP NULL,FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,INDEX(user_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS demo_vaccination_plans (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,
 label ENUM('demo_primary','demo_followup','demo_optional') NOT NULL,planned_date DATE NOT NULL,
 status ENUM('PLANNED','RECORDED','CANCELLED') NOT NULL DEFAULT 'PLANNED',recorded_date DATE NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK((status='RECORDED' AND recorded_date IS NOT NULL) OR (status<>'RECORDED' AND recorded_date IS NULL)),
 FOREIGN KEY(patient_id) REFERENCES users(id) ON DELETE CASCADE,INDEX(patient_id,status,planned_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Synthetic owner-entered expiry metadata and immutable reminder-import origin.
CREATE TABLE IF NOT EXISTS demo_reminder_expiry (
 reminder_id BIGINT UNSIGNED PRIMARY KEY,expiry_date DATE NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(reminder_id) REFERENCES medication_reminders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_reminder_imports (
 reminder_id BIGINT UNSIGNED PRIMARY KEY,source_draft_id BIGINT UNSIGNED NOT NULL,
 source_revision SMALLINT UNSIGNED NOT NULL CHECK(source_revision BETWEEN 1 AND 100),
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(source_draft_id,source_revision),
 FOREIGN KEY(reminder_id) REFERENCES medication_reminders(id),
 FOREIGN KEY(source_draft_id) REFERENCES prescription_demo_drafts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Fictional authenticated scheduling scope. No real dependent identity or care.
CREATE TABLE IF NOT EXISTS demo_family_grants (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,family_id BIGINT UNSIGNED NOT NULL,delegate_id BIGINT UNSIGNED NOT NULL,
 expires_at DATETIME NOT NULL,revoked_at DATETIME NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(id,family_id),FOREIGN KEY(family_id) REFERENCES family_profiles(id),
 FOREIGN KEY(delegate_id) REFERENCES users(id),INDEX(family_id,delegate_id,expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_family_bookings (
 appointment_id BIGINT UNSIGNED PRIMARY KEY,family_id BIGINT UNSIGNED NOT NULL,grant_id BIGINT UNSIGNED NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(appointment_id) REFERENCES appointments(id),FOREIGN KEY(family_id) REFERENCES family_profiles(id),
 FOREIGN KEY(grant_id,family_id) REFERENCES demo_family_grants(id,family_id),INDEX(family_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_family_schedule_markers (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,family_id BIGINT UNSIGNED NOT NULL,created_by BIGINT UNSIGNED NOT NULL,grant_id BIGINT UNSIGNED NULL,
 kind ENUM('vaccination','medicine') NOT NULL,planned_date DATE NOT NULL,status ENUM('PLANNED','RECORDED','CANCELLED') NOT NULL DEFAULT 'PLANNED',
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(family_id) REFERENCES family_profiles(id),FOREIGN KEY(created_by) REFERENCES users(id),
 FOREIGN KEY(grant_id,family_id) REFERENCES demo_family_grants(id,family_id),INDEX(family_id,planned_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS demo_private_measurement_preferences (
 patient_id BIGINT UNSIGNED PRIMARY KEY,cycle_enabled BOOLEAN NOT NULL DEFAULT FALSE,
 FOREIGN KEY(patient_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_extra_measurements (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,
 metric ENUM('height','bmi','activity_minutes','recorded_calories','mood_score','cycle_day') NOT NULL,
 value DECIMAL(10,3) NOT NULL,unit VARCHAR(20) NOT NULL,measured_at DATETIME NOT NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 CHECK(value>=0),FOREIGN KEY(patient_id) REFERENCES users(id),INDEX(patient_id,metric,measured_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_descriptive_goals (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,metric VARCHAR(40) NOT NULL,target DECIMAL(10,3) NOT NULL,
 direction ENUM('at_least','at_most') NOT NULL,start_date DATE NOT NULL,end_date DATE NOT NULL,status ENUM('ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(patient_id) REFERENCES users(id),CHECK(end_date>=start_date),INDEX(patient_id,status,metric)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_measurement_reminders (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,metric VARCHAR(40) NOT NULL,
 reminder_time TIME NOT NULL,start_date DATE NOT NULL,end_date DATE NOT NULL,enabled BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(patient_id) REFERENCES users(id),CHECK(end_date>=start_date),INDEX(patient_id,enabled,start_date,end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_measurement_reminder_receipts (
 reminder_id BIGINT UNSIGNED NOT NULL,occurrence_date DATE NOT NULL,notification_id BIGINT UNSIGNED NULL UNIQUE,
 notified_at DATETIME NULL,marked_at DATETIME NULL,PRIMARY KEY(reminder_id,occurrence_date),
 FOREIGN KEY(reminder_id) REFERENCES demo_measurement_reminders(id) ON DELETE CASCADE,FOREIGN KEY(notification_id) REFERENCES notification_events(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS demo_article_review_metadata (
 article_id BIGINT UNSIGNED PRIMARY KEY,reviewed_by BIGINT UNSIGNED NOT NULL,reviewed_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 reviewed_at DATETIME NOT NULL,review_method ENUM('MANUAL','SCHEDULED') NOT NULL,
 FOREIGN KEY(article_id) REFERENCES demo_help_articles(id) ON DELETE CASCADE,FOREIGN KEY(reviewed_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS demo_newsletter_preferences (
 user_id BIGINT UNSIGNED PRIMARY KEY,subscribed BOOLEAN NOT NULL DEFAULT FALSE,consented_at DATETIME NULL,unsubscribed_at DATETIME NULL,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,CHECK(subscribed=FALSE OR consented_at IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS demo_service_feedback (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,kind ENUM('pharmacy','lab','hospital') NOT NULL,patient_id BIGINT UNSIGNED NOT NULL,organization_id BIGINT UNSIGNED NOT NULL,
 pharmacy_request_id BIGINT UNSIGNED NULL UNIQUE,lab_request_id BIGINT UNSIGNED NULL UNIQUE,intake_id BIGINT UNSIGNED NULL UNIQUE,
 rating TINYINT UNSIGNED NOT NULL CHECK(rating BETWEEN 1 AND 5),comment ENUM('REQUEST_CLEAR','STATUS_CLEAR','WORKFLOW_CONFUSING') NOT NULL,
 status ENUM('PENDING','PUBLISHED','REJECTED','WITHDRAWN') NOT NULL DEFAULT 'PENDING',revision SMALLINT UNSIGNED NOT NULL DEFAULT 1 CHECK(revision BETWEEN 1 AND 100),
 created_at DATETIME DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK((kind='pharmacy' AND pharmacy_request_id IS NOT NULL AND lab_request_id IS NULL AND intake_id IS NULL) OR (kind='lab' AND pharmacy_request_id IS NULL AND lab_request_id IS NOT NULL AND intake_id IS NULL) OR (kind='hospital' AND pharmacy_request_id IS NULL AND lab_request_id IS NULL AND intake_id IS NOT NULL)),
 FOREIGN KEY(patient_id) REFERENCES users(id),FOREIGN KEY(organization_id) REFERENCES organizations(id),FOREIGN KEY(pharmacy_request_id) REFERENCES pharmacy_requests(id),FOREIGN KEY(lab_request_id) REFERENCES lab_requests(id),FOREIGN KEY(intake_id) REFERENCES hospital_intake_requests(id),INDEX(patient_id,created_at),INDEX(organization_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_service_feedback_replies (
 review_id BIGINT UNSIGNED NOT NULL,author_id BIGINT UNSIGNED NOT NULL,revision SMALLINT UNSIGNED NOT NULL,
 comment ENUM('THANK_YOU','WORKFLOW_NOTED','TRAINING_HELP_AVAILABLE') NOT NULL,status ENUM('PENDING','PUBLISHED','REJECTED') NOT NULL DEFAULT 'PENDING',created_at DATETIME DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(review_id,revision),
 FOREIGN KEY(review_id) REFERENCES demo_service_feedback(id) ON DELETE CASCADE,FOREIGN KEY(author_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_service_feedback_reports (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,review_id BIGINT UNSIGNED NOT NULL,reporter_id BIGINT UNSIGNED NOT NULL,revision SMALLINT UNSIGNED NOT NULL,
 reason ENUM('INACCURATE','UNSUITABLE') NOT NULL,status ENUM('OPEN','DISMISSED','HIDDEN','OBSOLETE') NOT NULL DEFAULT 'OPEN',created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(review_id) REFERENCES demo_service_feedback(id) ON DELETE CASCADE,FOREIGN KEY(reporter_id) REFERENCES users(id),UNIQUE(review_id,reporter_id,revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Local synthetic administrative job gates, not application/production flags.
-- No seeded singleton row: absent is documented default revision 0.
CREATE TABLE IF NOT EXISTS demo_local_job_controls (
 id TINYINT UNSIGNED PRIMARY KEY CHECK(id=1),revision INT UNSIGNED NOT NULL CHECK(revision>0),
 maintenance_paused BOOLEAN NOT NULL DEFAULT FALSE,reminder_checks_enabled BOOLEAN NOT NULL DEFAULT TRUE,article_publication_enabled BOOLEAN NOT NULL DEFAULT TRUE,
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_local_job_runs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 job ENUM('reminder_delivery','article_publication','event_delivery') NOT NULL,
 trigger_kind ENUM('MANUAL','SCHEDULED') NOT NULL, status ENUM('RUNNING','SUCCEEDED','FAILED','BLOCKED') NOT NULL,
 started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,finished_at DATETIME NULL,
 processed_count INT UNSIGNED NULL,created_count INT UNSIGNED NULL,published_count INT UNSIGNED NULL,cancelled_count INT UNSIGNED NULL,
 CHECK((status='RUNNING' AND finished_at IS NULL) OR (status<>'RUNNING' AND finished_at IS NOT NULL)),
 INDEX(job,id),INDEX(finished_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS demo_provider_training_profiles (
 doctor_id BIGINT UNSIGNED PRIMARY KEY,revision SMALLINT UNSIGNED NOT NULL DEFAULT 1 CHECK(revision BETWEEN 1 AND 1000),
 review_status ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',proposed_specialty_id BIGINT UNSIGNED NOT NULL,proposed_city VARCHAR(100) NOT NULL,proposed_bio VARCHAR(500) NOT NULL,illustrative_fee_paise INT UNSIGNED NOT NULL CHECK(illustrative_fee_paise<=100000),
 consultation_types JSON NOT NULL,languages JSON NOT NULL,accessibility JSON NOT NULL,qualifications JSON NOT NULL,
 affiliation_id BIGINT UNSIGNED NULL,reviewed_by BIGINT UNSIGNED NULL,reviewed_at DATETIME NULL,updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(doctor_id) REFERENCES doctors(id),FOREIGN KEY(proposed_specialty_id) REFERENCES specialties(id),FOREIGN KEY(affiliation_id) REFERENCES organizations(id),FOREIGN KEY(reviewed_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_provider_coordination_plans (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,kind ENUM('FOLLOW_UP','REFERRAL') NOT NULL,source_appointment_id BIGINT UNSIGNED NOT NULL,
 target_doctor_id BIGINT UNSIGNED NOT NULL,slot_id BIGINT UNSIGNED NOT NULL,consultation_type ENUM('in_person','online') NOT NULL,
 status ENUM('PROPOSED','BOOKED','CANCELLED') NOT NULL DEFAULT 'PROPOSED',booked_appointment_id BIGINT UNSIGNED NULL UNIQUE,
 active_source_kind VARCHAR(64) GENERATED ALWAYS AS (CASE WHEN status='PROPOSED' THEN CONCAT(source_appointment_id,':',kind) ELSE NULL END) STORED UNIQUE,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((status='BOOKED' AND booked_appointment_id IS NOT NULL) OR (status<>'BOOKED' AND booked_appointment_id IS NULL)),
 FOREIGN KEY(source_appointment_id) REFERENCES appointments(id),FOREIGN KEY(target_doctor_id) REFERENCES doctors(id),FOREIGN KEY(slot_id) REFERENCES appointment_slots(id),FOREIGN KEY(booked_appointment_id) REFERENCES appointments(id),INDEX(source_appointment_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Fictional invoice lifecycle exercise, not a legal/tax invoice or charge.
CREATE TABLE IF NOT EXISTS demo_training_invoices (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,
 reference VARCHAR(40) NOT NULL UNIQUE,status ENUM('PENDING','SUCCEEDED','DECLINED','REFUNDED') NOT NULL DEFAULT 'PENDING',
 line_label ENUM('DEMO_TRAINING_LINE') NOT NULL DEFAULT 'DEMO_TRAINING_LINE',
 quantity SMALLINT UNSIGNED NOT NULL DEFAULT 1 CHECK(quantity=1),unit_paise INT UNSIGNED NOT NULL DEFAULT 10000 CHECK(unit_paise=10000),
 total_paise INT UNSIGNED NOT NULL DEFAULT 10000 CHECK(total_paise=10000),currency CHAR(3) NOT NULL DEFAULT 'INR' CHECK(currency='INR'),
 payment_simulation_id BIGINT UNSIGNED NULL UNIQUE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK((status='PENDING' AND payment_simulation_id IS NULL) OR (status<>'PENDING' AND payment_simulation_id IS NOT NULL)),
 FOREIGN KEY(patient_id) REFERENCES users(id),FOREIGN KEY(payment_simulation_id) REFERENCES demo_payment_simulations(id),INDEX(patient_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_training_invoice_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,invoice_id BIGINT UNSIGNED NOT NULL,
 status ENUM('PENDING','SUCCEEDED','DECLINED','REFUNDED') NOT NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(invoice_id,status),FOREIGN KEY(invoice_id) REFERENCES demo_training_invoices(id),INDEX(invoice_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Explicit current administrative resource allocations. Never infer an appointment branch.
CREATE TABLE IF NOT EXISTS demo_hospital_ward_branches (
 ward_id BIGINT UNSIGNED PRIMARY KEY,branch_id BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(ward_id) REFERENCES hospital_wards(id),FOREIGN KEY(branch_id) REFERENCES demo_hospital_branches(id),INDEX(branch_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_equipment_branches (
 equipment_id BIGINT UNSIGNED PRIMARY KEY,branch_id BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(equipment_id) REFERENCES demo_hospital_equipment(id),FOREIGN KEY(branch_id) REFERENCES demo_hospital_branches(id),INDEX(branch_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_hospital_shift_branches (
 shift_id BIGINT UNSIGNED PRIMARY KEY,branch_id BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(shift_id) REFERENCES demo_hospital_shifts(id),FOREIGN KEY(branch_id) REFERENCES demo_hospital_branches(id),INDEX(branch_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Synthetic city-center exercise anchors only: no clinic/geolocation coordinates.
CREATE TABLE IF NOT EXISTS demo_search_city_anchors (
 city VARCHAR(100) PRIMARY KEY,latitude DECIMAL(8,5) NOT NULL,longitude DECIMAL(8,5) NOT NULL,
 CHECK(latitude BETWEEN -90 AND 90),CHECK(longitude BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_public_search_recents (
 user_id BIGINT UNSIGNED NOT NULL,category ENUM('doctor','hospital','pharmacy','laboratory','insurer','medicine','lab_test','article') NOT NULL,
 item_id BIGINT UNSIGNED NOT NULL,saved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,category,item_id),FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,INDEX(user_id,saved_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
ALTER TABLE demo_help_articles ADD FULLTEXT INDEX demo_public_help_fulltext (title,summary,body);

CREATE TABLE demo_realtime_notification_preferences (
 user_id BIGINT UNSIGNED PRIMARY KEY,
 enabled BOOLEAN NOT NULL DEFAULT FALSE,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
 CHECK(enabled IN (FALSE,TRUE))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Exact nonclinical training template copy only, never real medication instructions.
CREATE TABLE IF NOT EXISTS demo_reminder_instruction_copies (
 reminder_id BIGINT UNSIGNED PRIMARY KEY,source_item VARCHAR(160) NOT NULL,source_instructions VARCHAR(1000) NOT NULL,
 copied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(source_item='Demo training item A' AND source_instructions='Demo workflow instruction: record one fictional completion event in MediSync. No medication, dose, treatment or timing.'),
 FOREIGN KEY(reminder_id) REFERENCES demo_reminder_imports(reminder_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Synthetic oversight history; does not confer licensing or change global roles.
CREATE TABLE demo_admin_account_events (
 user_id BIGINT UNSIGNED NOT NULL, revision INT UNSIGNED NOT NULL CHECK(revision BETWEEN 1 AND 1000),
 actor_id BIGINT UNSIGNED NOT NULL, action ENUM('SUSPENDED','REACTIVATED') NOT NULL,
 reason ENUM('TRAINING_REVIEW','ACCOUNT_ACCESS','OPERATOR_CORRECTION') NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,revision),FOREIGN KEY(user_id) REFERENCES users(id),FOREIGN KEY(actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE demo_admin_organization_events (
 organization_id BIGINT UNSIGNED NOT NULL, revision INT UNSIGNED NOT NULL CHECK(revision BETWEEN 1 AND 1000),
 actor_id BIGINT UNSIGNED NOT NULL, member_id BIGINT UNSIGNED NULL,
 action ENUM('MEMBER_ADDED','MEMBER_REMOVED','REVIEWED','NEEDS_CHANGES') NOT NULL,
 reason ENUM('TRAINING_REVIEW','ACCOUNT_ACCESS','OPERATOR_CORRECTION') NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(organization_id,revision),FOREIGN KEY(organization_id) REFERENCES organizations(id),FOREIGN KEY(actor_id) REFERENCES users(id),FOREIGN KEY(member_id) REFERENCES users(id),
 CHECK((action IN ('MEMBER_ADDED','MEMBER_REMOVED'))=(member_id IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Local original fictional generator provenance only; never external source collection.
CREATE TABLE IF NOT EXISTS demo_local_dataset_sources (
 source_id VARCHAR(80) PRIMARY KEY,source_kind ENUM('LOCAL_FICTIONAL_GENERATOR') NOT NULL,
 permission_scope ENUM('ORIGINAL_SYNTHETIC_ONLY') NOT NULL,license_note VARCHAR(160) NOT NULL,
 registered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_expanded_dataset_runs (
 dataset_id VARCHAR(80) PRIMARY KEY,source_id VARCHAR(80) NOT NULL,manifest_checksum CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 reference_date DATE NOT NULL,base_rows INT UNSIGNED NOT NULL,extra_rows INT UNSIGNED NOT NULL,
 imported_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(dataset_id) REFERENCES demo_dataset_imports(dataset_id),FOREIGN KEY(source_id) REFERENCES demo_local_dataset_sources(source_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_expanded_dataset_entities (
 dataset_id VARCHAR(80) NOT NULL,kind ENUM('lab_staff','educational_draft','lab_request','educational_report','payment_exercise','notification') NOT NULL,
 external_id VARCHAR(80) NOT NULL UNIQUE,internal_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(dataset_id,kind,external_id),FOREIGN KEY(dataset_id) REFERENCES demo_expanded_dataset_runs(dataset_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE demo_patient_preferences (
 patient_id BIGINT UNSIGNED PRIMARY KEY,
 timezone ENUM('Asia/Kolkata','UTC') NOT NULL DEFAULT 'Asia/Kolkata',
 text_scale ENUM('standard','large') NOT NULL DEFAULT 'standard',
 reduced_motion BOOLEAN NOT NULL DEFAULT FALSE,
 high_contrast BOOLEAN NOT NULL DEFAULT FALSE,
 address_city VARCHAR(32) NULL,address_state VARCHAR(32) NULL,address_pin CHAR(6) NULL,
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK((address_city IS NULL AND address_state IS NULL AND address_pin IS NULL) OR (address_city IS NOT NULL AND address_state IS NOT NULL AND address_pin IS NOT NULL)),
 FOREIGN KEY(patient_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE demo_event_delivery_preferences (
 user_id BIGINT UNSIGNED PRIMARY KEY,enabled BOOLEAN NOT NULL DEFAULT FALSE,automatic_enabled BOOLEAN NOT NULL DEFAULT FALSE,
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE demo_event_outbox (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,user_id BIGINT UNSIGNED NOT NULL,
 event_type ENUM('ACCOUNT_VERIFIED','ACCOUNT_RECOVERY','INVOICE_CREATED','PAYMENT_EXERCISE','REFUND_EXERCISE','CLAIM_CREATED','CLAIM_STATUS','HOSPITAL_JOURNEY','EMERGENCY_EXERCISE','WAITLIST_STATUS','QUEUE_STATUS','PASSWORD_CHANGED') NOT NULL,
 dedup_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 status ENUM('PENDING','RETRY','DELIVERED','FAILED','CANCELLED') NOT NULL DEFAULT 'PENDING',
 attempts TINYINT UNSIGNED NOT NULL DEFAULT 0 CHECK(attempts<=3),
 next_attempt_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 notification_id BIGINT UNSIGNED NULL UNIQUE,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE(user_id,event_type,dedup_key),INDEX(user_id,status,next_attempt_at),
 FOREIGN KEY(user_id) REFERENCES users(id),FOREIGN KEY(notification_id) REFERENCES notification_events(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Fictional walk-in/OPD and admission/discharge administrative lifecycle only.
CREATE TABLE demo_hospital_journeys (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 patient_id BIGINT UNSIGNED NOT NULL,hospital_id BIGINT UNSIGNED NOT NULL,
 status ENUM('REQUESTED','ACCEPTED','CHECKED_IN','OPD_COMPLETED','ADMISSION_PROPOSED','ADMISSION_CONFIRMED','ADMITTED','DISCHARGED','DECLINED','CANCELLED') NOT NULL DEFAULT 'REQUESTED',
 revision TINYINT UNSIGNED NOT NULL DEFAULT 1 CHECK(revision BETWEEN 1 AND 10),
 active_patient BIGINT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status IN ('REQUESTED','ACCEPTED','CHECKED_IN','ADMISSION_PROPOSED','ADMISSION_CONFIRMED','ADMITTED') THEN patient_id ELSE NULL END) STORED UNIQUE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(patient_id) REFERENCES users(id),FOREIGN KEY(hospital_id) REFERENCES organizations(id),INDEX(patient_id,id),INDEX(hospital_id,status,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE demo_hospital_journey_events (
 journey_id BIGINT UNSIGNED NOT NULL,revision TINYINT UNSIGNED NOT NULL CHECK(revision BETWEEN 1 AND 10),
 status ENUM('REQUESTED','ACCEPTED','CHECKED_IN','OPD_COMPLETED','ADMISSION_PROPOSED','ADMISSION_CONFIRMED','ADMITTED','DISCHARGED','DECLINED','CANCELLED') NOT NULL,
 actor_id BIGINT UNSIGNED NOT NULL,actor_role ENUM('patient','hospital_admin','receptionist') NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(journey_id,revision),FOREIGN KEY(journey_id) REFERENCES demo_hospital_journeys(id),FOREIGN KEY(actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE demo_booking_reviews (
 review_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,patient_id BIGINT UNSIGNED NOT NULL,
 slot_id BIGINT UNSIGNED NOT NULL,doctor_id BIGINT UNSIGNED NOT NULL,provider_name VARCHAR(120) NOT NULL,
 starts_at DATETIME NOT NULL,ends_at DATETIME NOT NULL,consultation_type ENUM('in_person','online') NOT NULL,
 scope ENUM('self','family') NOT NULL,family_id BIGINT UNSIGNED NULL,family_name VARCHAR(100) NULL,
 family_access ENUM('OWNER','DELEGATE') NULL,grant_id BIGINT UNSIGNED NULL,grant_expires_at DATETIME NULL,
 attachment_kind ENUM('none','training_checklist','schedule_context') NOT NULL,
 expires_at DATETIME NOT NULL,appointment_id BIGINT UNSIGNED NULL UNIQUE,booked_at DATETIME NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((scope='self' AND family_id IS NULL AND family_name IS NULL AND family_access IS NULL AND grant_id IS NULL AND grant_expires_at IS NULL) OR (scope='family' AND family_id IS NOT NULL AND family_name IS NOT NULL AND family_access IS NOT NULL)),
 FOREIGN KEY(patient_id) REFERENCES users(id),FOREIGN KEY(slot_id) REFERENCES appointment_slots(id),FOREIGN KEY(doctor_id) REFERENCES doctors(id),
 -- Family/grant IDs are immutable snapshot metadata; current scope is rechecked at confirm.
 FOREIGN KEY(appointment_id) REFERENCES appointments(id),INDEX(patient_id,expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Owner-only deterministic platform-navigation history. No free text or clinical input.
CREATE TABLE demo_navigation_queries (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,user_id BIGINT UNSIGNED NOT NULL,
 topic ENUM('appointments','account','privacy','records','delivery','security') NOT NULL,
 response_version TINYINT UNSIGNED NOT NULL DEFAULT 1 CHECK(response_version=1),
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,INDEX(user_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE demo_navigation_sources (
 query_id BIGINT UNSIGNED NOT NULL,article_id BIGINT UNSIGNED NOT NULL,
 reviewed_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 PRIMARY KEY(query_id,article_id),FOREIGN KEY(query_id) REFERENCES demo_navigation_queries(id) ON DELETE CASCADE,
 FOREIGN KEY(article_id) REFERENCES demo_help_articles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Explicit immutable fictional provider fee attribution. No charge, billing, or revenue.
CREATE TABLE demo_provider_fee_exercises (
 appointment_id BIGINT UNSIGNED PRIMARY KEY,doctor_id BIGINT UNSIGNED NOT NULL,
 profile_revision SMALLINT UNSIGNED NOT NULL CHECK(profile_revision BETWEEN 1 AND 1000),
 fee_paise INT UNSIGNED NOT NULL CHECK(fee_paise<=100000),
 recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(appointment_id) REFERENCES appointments(id),
 FOREIGN KEY(doctor_id) REFERENCES doctors(id),INDEX(doctor_id,recorded_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Fixed fictional demographic training metadata. Not actual identity or clinical history.
CREATE TABLE demo_patient_demographics (
 patient_id BIGINT UNSIGNED PRIMARY KEY,
 avatar ENUM('sun','moon','leaf','wave') NULL,
 training_dob DATE NULL CHECK(training_dob IN ('1990-01-15','2000-06-15','2005-09-15')),
 gender ENUM('woman','man','non_binary','prefer_not_to_say') NULL,
 blood_group ENUM('A+','A-','B+','B-','AB+','AB-','O+','O-') NULL,
 height_cm SMALLINT UNSIGNED NULL CHECK(height_cm BETWEEN 140 AND 200 AND MOD(height_cm,5)=0),
 weight_kg SMALLINT UNSIGNED NULL CHECK(weight_kg BETWEEN 40 AND 120 AND MOD(weight_kg,5)=0),
 allergy_label ENUM('TRAINING_ALLERGY_A','TRAINING_ALLERGY_B') NULL,
 condition_label ENUM('TRAINING_CONDITION_A','TRAINING_CONDITION_B') NULL,
 history_label ENUM('TRAINING_HISTORY_A','TRAINING_HISTORY_B') NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(patient_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Additional fixed synthetic application events and explicit due preferences.
ALTER TABLE demo_event_outbox MODIFY event_type ENUM('ACCOUNT_VERIFIED','ACCOUNT_RECOVERY','INVOICE_CREATED','PAYMENT_EXERCISE','REFUND_EXERCISE','CLAIM_CREATED','CLAIM_STATUS','HOSPITAL_JOURNEY','EMERGENCY_EXERCISE','WAITLIST_STATUS','QUEUE_STATUS','PASSWORD_CHANGED','APPOINTMENT_CONFIRMED','APPOINTMENT_RESCHEDULED','APPOINTMENT_CANCELLED','APPOINTMENT_REMINDER','PROVIDER_AVAILABILITY_CHANGED','PRESCRIPTION_SHARED','LAB_REPORT_SHARED','PHARMACY_REQUEST_UPDATED','NEW_MESSAGE','SECURITY_ALERT','SUPPORT_TICKET_UPDATED') NOT NULL;
ALTER TABLE demo_event_delivery_preferences ADD COLUMN appointment_reminders_enabled BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE demo_provider_availability_subscriptions (
 patient_id BIGINT UNSIGNED NOT NULL,doctor_id BIGINT UNSIGNED NOT NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(patient_id,doctor_id),
 FOREIGN KEY(patient_id,doctor_id) REFERENCES favorite_doctors(patient_id,doctor_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- Internal source relation enables current authorization/freshness checks at delivery;
-- never returned in event history or user export.
CREATE TABLE demo_event_due_sources (
 outbox_id BIGINT UNSIGNED PRIMARY KEY,
 kind ENUM('APPOINTMENT_REMINDER','PROVIDER_AVAILABILITY_CHANGED') NOT NULL,
 appointment_id BIGINT UNSIGNED NULL,slot_id BIGINT UNSIGNED NOT NULL,doctor_id BIGINT UNSIGNED NOT NULL,
 reschedule_id BIGINT UNSIGNED NULL,
 FOREIGN KEY(outbox_id) REFERENCES demo_event_outbox(id) ON DELETE CASCADE,
 FOREIGN KEY(appointment_id) REFERENCES appointments(id),FOREIGN KEY(slot_id) REFERENCES appointment_slots(id),
 FOREIGN KEY(doctor_id) REFERENCES doctors(id),FOREIGN KEY(reschedule_id) REFERENCES appointment_reschedules(id),
 CHECK((kind='APPOINTMENT_REMINDER' AND appointment_id IS NOT NULL) OR (kind='PROVIDER_AVAILABILITY_CHANGED' AND appointment_id IS NULL AND reschedule_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

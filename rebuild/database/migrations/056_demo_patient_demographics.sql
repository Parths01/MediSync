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

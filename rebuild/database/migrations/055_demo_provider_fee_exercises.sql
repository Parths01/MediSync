-- Explicit immutable fictional provider fee attribution. No charge, billing, or revenue.
CREATE TABLE demo_provider_fee_exercises (
 appointment_id BIGINT UNSIGNED PRIMARY KEY,doctor_id BIGINT UNSIGNED NOT NULL,
 profile_revision SMALLINT UNSIGNED NOT NULL CHECK(profile_revision BETWEEN 1 AND 1000),
 fee_paise INT UNSIGNED NOT NULL CHECK(fee_paise<=100000),
 recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(appointment_id) REFERENCES appointments(id),
 FOREIGN KEY(doctor_id) REFERENCES doctors(id),INDEX(doctor_id,recorded_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

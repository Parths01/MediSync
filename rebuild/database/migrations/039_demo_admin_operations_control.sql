-- Local synthetic administrative job gates, not application/production flags.
-- No seeded singleton row: absent is documented default revision 0.
CREATE TABLE IF NOT EXISTS demo_local_job_controls (
 id TINYINT UNSIGNED PRIMARY KEY CHECK(id=1),revision INT UNSIGNED NOT NULL CHECK(revision>0),
 maintenance_paused BOOLEAN NOT NULL DEFAULT FALSE,reminder_checks_enabled BOOLEAN NOT NULL DEFAULT TRUE,article_publication_enabled BOOLEAN NOT NULL DEFAULT TRUE,
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS demo_local_job_runs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 job ENUM('reminder_delivery','article_publication') NOT NULL,
 trigger_kind ENUM('MANUAL','SCHEDULED') NOT NULL, status ENUM('RUNNING','SUCCEEDED','FAILED','BLOCKED') NOT NULL,
 started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,finished_at DATETIME NULL,
 processed_count INT UNSIGNED NULL,created_count INT UNSIGNED NULL,published_count INT UNSIGNED NULL,cancelled_count INT UNSIGNED NULL,
 CHECK((status='RUNNING' AND finished_at IS NULL) OR (status<>'RUNNING' AND finished_at IS NOT NULL)),
 INDEX(job,id),INDEX(finished_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

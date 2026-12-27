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

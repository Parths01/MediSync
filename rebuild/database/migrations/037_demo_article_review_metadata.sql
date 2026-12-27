CREATE TABLE IF NOT EXISTS demo_article_review_metadata (
 article_id BIGINT UNSIGNED PRIMARY KEY,reviewed_by BIGINT UNSIGNED NOT NULL,reviewed_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 reviewed_at DATETIME NOT NULL,review_method ENUM('MANUAL','SCHEDULED') NOT NULL,
 FOREIGN KEY(article_id) REFERENCES demo_help_articles(id) ON DELETE CASCADE,FOREIGN KEY(reviewed_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

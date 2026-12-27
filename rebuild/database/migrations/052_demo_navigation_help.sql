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

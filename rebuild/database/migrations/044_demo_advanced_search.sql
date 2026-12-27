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

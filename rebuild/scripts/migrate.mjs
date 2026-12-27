import { promises as fs } from "node:fs";
import { createHash } from "node:crypto";
import { db } from "./db.mjs";
const conn = await db();
try {
  const [[lock]] = await conn.query(
    "SELECT GET_LOCK(CONCAT(DATABASE(),':migration'),10) AS acquired",
  );
  if (lock.acquired !== 1) throw new Error("Migration already running");
  await conn.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations(version VARCHAR(100) PRIMARY KEY, checksum CHAR(64) NOT NULL, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB",
  );
  for (const name of (
    await fs.readdir(new URL("../database/migrations/", import.meta.url))
  )
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    const sql = await fs.readFile(
      new URL("../database/migrations/" + name, import.meta.url),
      "utf8",
    );
    const checksum = createHash("sha256").update(sql).digest("hex");
    const [r] = await conn.execute(
      "SELECT checksum FROM schema_migrations WHERE version=?",
      [name],
    );
    if (r.length) {
      if (r[0].checksum !== checksum)
        throw new Error("Applied migration changed: " + name);
      continue;
    }
    await conn.query(sql);
    await conn.execute(
      "INSERT INTO schema_migrations(version,checksum) VALUES (?,?)",
      [name, checksum],
    );
    console.log("Applied", name);
  }
  await conn.query(
    await fs.readFile(new URL("../database/seed.sql", import.meta.url), "utf8"),
  );
} finally {
  try {
    await conn.query("SELECT RELEASE_LOCK(CONCAT(DATABASE(),':migration'))");
  } finally {
    await conn.end();
  }
}

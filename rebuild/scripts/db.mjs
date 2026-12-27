import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";
export async function db() {
  const database = process.env.DB_NAME || "medisync_rebuild";
  if (!/^medisync_rebuild(?:_test)?$/.test(database))
    throw new Error("Refusing non-isolated database name");
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database,
    multipleStatements: true,
    timezone: "Z",
    ...(process.env.DB_TLS_CA_PATH
      ? {
          ssl: {
            ca: readFileSync(process.env.DB_TLS_CA_PATH),
            rejectUnauthorized: true,
          },
        }
      : {}),
  });
  await conn.query("SET time_zone='+00:00'");
  return conn;
}

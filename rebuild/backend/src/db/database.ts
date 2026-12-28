import { readFileSync } from "node:fs";
import mysql, {
  type Pool,
  type RowDataPacket,
  type ResultSetHeader,
  type PoolConnection,
} from "mysql2/promise";
import { config } from "../config/config.js";
import { observeQuery } from "./query-observation.js";
export type Sql = Pool | PoolConnection;
function trustedCa(path: string) {
  try {
    return readFileSync(path);
  } catch {
    throw new Error("Trusted database CA file unavailable");
  }
}

export const pool = mysql.createPool({
  host: config.DB_HOST,
  port: config.DB_PORT,
  user: config.DB_USER,
  password: config.DB_PASSWORD,
  database: config.DB_NAME,
  connectionLimit: config.DB_CONNECTION_LIMIT,
  timezone: "Z",
  ...(config.DB_TLS_CA_PATH
    ? {
        ssl: {
          ca: trustedCa(config.DB_TLS_CA_PATH),
          rejectUnauthorized: true,
          ...(config.NODE_ENV === "production"
            ? { verifyIdentity: true, minVersion: "TLSv1.2" as const }
            : {}),
        },
      }
    : {}),
  dateStrings: true,
  supportBigNumbers: true,
});
pool.on("connection", (connection) => {
  connection.query("SET time_zone='+00:00'");
});
export async function rows<T>(
  sql: Sql,
  query: string,
  params: any[] = [],
): Promise<T[]> {
  const [result] = await observeQuery(() =>
    sql.execute<RowDataPacket[]>(query, params),
  );
  return result as T[];
}
export async function execute(sql: Sql, query: string, params: any[] = []) {
  const [r] = await observeQuery(() =>
    sql.execute<ResultSetHeader>(query, params),
  );
  return r;
}
export async function transaction<T>(
  fn: (tx: PoolConnection) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const tx = await pool.getConnection();
    try {
      await tx.beginTransaction();
      const result = await fn(tx);
      await tx.commit();
      return result;
    } catch (e) {
      await tx.rollback();
      if (
        attempt === 2 ||
        !["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(
          (e as { code?: string })?.code || "",
        )
      )
        throw e;
    } finally {
      tx.release();
    }
  }
  throw new Error("Transaction retry limit");
}

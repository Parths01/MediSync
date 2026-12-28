import { readFile, readdir, stat } from "node:fs/promises";
import { createHash, X509Certificate } from "node:crypto";
import { isIP } from "node:net";
import { fileURLToPath } from "node:url";
import { config } from "../config/config.js";
import { pool, rows } from "../db/database.js";
import { validateRuntimeGrants } from "./production-policy.js";
export class ProductionGateError extends Error {}
function requireGate(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ProductionGateError(message);
}
const migrations = new URL("../../../database/migrations/", import.meta.url);
export async function verifyProductionDatabase() {
  const cx = await pool.getConnection();
  try {
    const [info] = await rows<{
      runtimeAccount: string;
      databaseName: string;
      secureTransport: number | string;
    }>(
      cx,
      "SELECT CURRENT_USER() AS runtimeAccount,DATABASE() AS databaseName,@@require_secure_transport AS secureTransport",
    );
    requireGate(
      info?.databaseName === "medisync_production" &&
        info.runtimeAccount.startsWith(
          (config.PRODUCTION_PROFILE === "restricted_scheduling"
            ? "medisync_schedule_app"
            : "medisync_account_app") + "@",
        ),
      "Dedicated production database/runtime account required",
    );
    requireGate(
      info.secureTransport === 1 ||
        info.secureTransport === "ON" ||
        info.secureTransport === "1",
      "MySQL secure transport must be required",
    );
    const cipher = await rows<{ Value: string }>(
      cx,
      "SHOW SESSION STATUS LIKE 'Ssl_cipher'",
    );
    const tls = await rows<{ Value: string }>(
      cx,
      "SHOW SESSION STATUS LIKE 'Ssl_version'",
    );
    requireGate(
      Boolean(cipher[0]?.Value) &&
        ["TLSv1.2", "TLSv1.3"].includes(tls[0]?.Value || ""),
      "Verified MySQL TLS connection required",
    );
    const [roles] = await rows<{ activeRole: string }>(
      cx,
      "SELECT CURRENT_ROLE() AS activeRole",
    );
    requireGate(
      roles?.activeRole === "NONE",
      "Production runtime must not inherit active roles",
    );
    const grants = await rows<Record<string, string>>(
      cx,
      "SHOW GRANTS FOR CURRENT_USER()",
    );
    requireGate(
      validateRuntimeGrants(
        grants.map((r) => Object.values(r)[0] || ""),
        config.PRODUCTION_PROFILE === "restricted_scheduling",
      ),
      "Production runtime grants must match the reviewed least-privilege account-only policy",
    );
    const names = (await readdir(migrations))
      .filter((n) => n.endsWith(".sql"))
      .sort();
    const ledger = await rows<{ version: string; checksum: string }>(
      cx,
      "SELECT version,checksum FROM schema_migrations ORDER BY version",
    );
    requireGate(
      ledger.length === names.length && names.length > 0,
      "Production migration ledger is missing or unexpected",
    );
    for (let i = 0; i < names.length; i++) {
      const name = names[i]!,
        expected = createHash("sha256")
          .update(await readFile(new URL(name, migrations)))
          .digest("hex");
      requireGate(
        ledger[i]?.version === name && ledger[i]?.checksum === expected,
        "Production migration checksum mismatch",
      );
    }
    const [synthetic] = await rows<{ n: number }>(
      cx,
      "SELECT COUNT(*) AS n FROM users WHERE is_demo=TRUE OR email LIKE '%@demo.invalid'",
    );
    requireGate(
      Number(synthetic?.n) === 0,
      "Synthetic accounts must not exist in restricted production",
    );
    const [mfa] = await rows<{ n: number }>(
      cx,
      "SELECT COUNT(*) AS n FROM demo_mfa_credentials",
    );
    requireGate(
      Number(mfa?.n) === 0,
      "Synthetic MFA credentials must not exist in restricted production",
    );
    const [unreviewed] = await rows<{ n: number }>(
      cx,
      "SELECT COUNT(*) AS n FROM users u LEFT JOIN production_account_provisioning p ON p.user_id=u.id WHERE u.is_active=TRUE AND u.is_demo=FALSE AND u.email_verified_at IS NOT NULL AND p.user_id IS NULL",
    );
    requireGate(
      Number(unreviewed?.n) === 0,
      "Verified production accounts require reviewed provisioning provenance",
    );
  } finally {
    cx.release();
  }
}
export async function productionHttpsOptions() {
  requireGate(
    config.NODE_ENV === "production" &&
      config.HTTPS_CERT_PATH &&
      config.HTTPS_KEY_PATH,
    "Production TLS files required",
  );
  const keyStat = await stat(config.HTTPS_KEY_PATH),
    certStat = await stat(config.HTTPS_CERT_PATH);
  requireGate(
    keyStat.isFile() && (keyStat.mode & 0o077) === 0 && keyStat.size <= 131072,
    "Private HTTPS key must be a bounded owner-only regular file",
  );
  requireGate(
    certStat.isFile() && certStat.size <= 1048576,
    "HTTPS certificate must be a bounded regular file",
  );
  const key = await readFile(config.HTTPS_KEY_PATH),
    cert = await readFile(config.HTTPS_CERT_PATH);
  const certificate = new X509Certificate(cert);
  const hostname = new URL(config.CLIENT_URL).hostname.replace(/^\[|\]$/g, "");
  requireGate(
    Boolean(
      isIP(hostname)
        ? certificate.checkIP(hostname)
        : certificate.checkHost(hostname),
    ),
    "HTTPS certificate identity must match the configured origin",
  );
  const now = Date.now();
  requireGate(
    Date.parse(certificate.validFrom) <= now &&
      Date.parse(certificate.validTo) > now,
    "HTTPS certificate must be currently valid",
  );
  const index = await stat(
    fileURLToPath(new URL("../../../frontend/dist/index.html", import.meta.url)),
  );
  requireGate(index.isFile(), "Compiled account frontend is missing");
  return { key, cert, minVersion: "TLSv1.2" as const };
}

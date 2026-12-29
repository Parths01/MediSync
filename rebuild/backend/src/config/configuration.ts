import { z } from "zod";
import { readFileSync, statSync } from "node:fs";
import { isIP } from "node:net";
const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PRODUCTION_PROFILE: z
    .enum(["disabled", "restricted_account", "restricted_scheduling"])
    .default("disabled"),
  PRODUCTION_SCHEDULING_ACK: z.string().optional(),
  PRODUCTION_PRIVATE_CONTAINER: z
    .enum(["true", "false"])
    .default("false")
    .transform((x) => x === "true"),
  PRODUCTION_SINGLE_INSTANCE: z
    .enum(["true", "false"])
    .default("false")
    .transform((x) => x === "true"),
  HTTPS_CERT_PATH: z.string().min(1).optional(),
  HTTPS_KEY_PATH: z.string().min(1).optional(),
  BIND_HOST: z.enum(["127.0.0.1", "0.0.0.0"]).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1024).max(65535).default(5000),
  CLIENT_URL: z.url().default("http://localhost:5173"),
  DB_HOST: z.string().default("127.0.0.1"),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_NAME: z.enum([
    "medisync_rebuild",
    "medisync_rebuild_test",
    "medisync_production",
  ]),
  DB_TLS_CA_PATH: z.string().min(1).optional(),
  DB_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(50).default(10),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  ENABLE_DEMO_TOTP: z
    .enum(["true", "false"])
    .default("false")
    .transform((x) => x === "true"),
  DEMO_TOTP_KEY: z.string().optional(),
  ENABLE_DEMO_SMTP: z
    .enum(["true", "false"])
    .default("false")
    .transform((x) => x === "true"),
  DEMO_SMTP_PORT: z.coerce.number().int().min(1025).max(65535).default(1025),
  ENABLE_GEMINI_PLATFORM_HELP: z
    .enum(["true", "false"])
    .default("false")
    .transform((x) => x === "true"),
  ENABLE_CLIENT_GEMINI_HELP: z
    .enum(["true", "false"])
    .default("false")
    .transform((x) => x === "true"),
  CLIENT_GEMINI_HELP_ACK: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
  ENABLE_DEMO_LOCAL_REMINDER_DELIVERY: z
    .enum(["true", "false"])
    .default("false")
    .transform((x) => x === "true"),
  ENABLE_DEMO_LOCAL_ARTICLE_PUBLICATION: z
    .enum(["true", "false"])
    .default("false")
    .transform((x) => x === "true"),
  ENABLE_DEMO_QUEUE: z
    .enum(["true", "false"])
    .default("false")
    .transform((x) => x === "true"),
  DEMO_QUEUE_TOPOLOGY: z
    .enum(["loopback", "private_container"])
    .default("loopback"),
  DEMO_QUEUE_ROLE: z.enum(["api", "worker"]).default("api"),
  DEMO_QUEUE_PRIVATE_ACK: z.string().optional(),
  DEMO_QUEUE_REDIS_PORT: z.coerce
    .number()
    .int()
    .min(1024)
    .max(65535)
    .default(6379),
  DEMO_QUEUE_REDIS_PASSWORD: z.string().optional(),
  ENABLE_DEMO_WEBRTC: z
    .enum(["true", "false"])
    .default("false")
    .transform((x) => x === "true"),
  ENABLE_DEMO_REALTIME: z
    .enum(["true", "false"])
    .default("false")
    .transform((x) => x === "true"),
  ENABLE_DEMO_DATA: z
    .enum(["true", "false"])
    .default("false")
    .transform((x) => x === "true"),
});
export function privateSecretFile(path: string, name: string): string {
  try {
    const info = statSync(path);
    if (!info.isFile() || (info.mode & 0o077) !== 0 || info.size > 65536)
      throw new Error("invalid file");
    const value = readFileSync(path, "utf8").replace(/\r?\n$/, "");
    if (!value || /[\r\n\0]/.test(value)) throw new Error("invalid secret");
    return value;
  } catch {
    throw new Error(
      name + " requires a readable bounded owner-only secret file (0400/0600)",
    );
  }
}
export function configuration(input = process.env) {
  const resolved = { ...input };
  for (const name of [
    "DB_PASSWORD",
    "JWT_ACCESS_SECRET",
    "JWT_REFRESH_SECRET",
    "DEMO_QUEUE_REDIS_PASSWORD",
    "GEMINI_API_KEY",
  ] as const) {
    const path = input[name + "_FILE"];
    if (path) {
      if (input[name]) throw new Error("Use one secret source for " + name);
      resolved[name] = privateSecretFile(path, name);
    }
  }
  const cfg = schema.parse(resolved);
  if (cfg.JWT_ACCESS_SECRET === cfg.JWT_REFRESH_SECRET)
    throw new Error("Use distinct access and refresh secrets");
  if (cfg.NODE_ENV === "production") {
    const origin = new URL(cfg.CLIENT_URL);
    if (
      cfg.PRODUCTION_PROFILE === "disabled" ||
      cfg.DB_NAME !== "medisync_production" ||
      cfg.ENABLE_DEMO_DATA ||
      cfg.ENABLE_DEMO_SMTP ||
      cfg.ENABLE_DEMO_TOTP ||
      cfg.ENABLE_DEMO_LOCAL_REMINDER_DELIVERY ||
      cfg.ENABLE_DEMO_LOCAL_ARTICLE_PUBLICATION ||
      cfg.ENABLE_DEMO_REALTIME ||
      cfg.ENABLE_DEMO_WEBRTC ||
      cfg.ENABLE_DEMO_QUEUE ||
      cfg.DEMO_QUEUE_ROLE === "worker" ||
      cfg.ENABLE_GEMINI_PLATFORM_HELP ||
      ["ENABLE_AI", "ENABLE_PAYMENTS", "ENABLE_SMS", "ENABLE_WHATSAPP"].some(
        (name) => input[name] === "true",
      )
    )
      throw new Error(
        "Production is restricted account-only; demo, clinical and external integrations must remain disabled",
      );
    if (
      origin.protocol !== "https:" ||
      origin.origin !== cfg.CLIENT_URL ||
      origin.username ||
      origin.password ||
      origin.hostname.length === 0 ||
      input.NODE_TLS_REJECT_UNAUTHORIZED === "0"
    )
      throw new Error(
        "Production requires exact HTTPS origin and verified TLS",
      );
    if (
      !cfg.HTTPS_CERT_PATH ||
      !cfg.HTTPS_KEY_PATH ||
      cfg.HTTPS_CERT_PATH === cfg.HTTPS_KEY_PATH ||
      !cfg.DB_TLS_CA_PATH
    )
      throw new Error(
        "Production requires separate HTTPS certificate/key files and trusted MySQL CA",
      );
    if (
      isIP(cfg.DB_HOST) ||
      !/^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/.test(cfg.DB_HOST) ||
      cfg.DB_USER !==
        (cfg.PRODUCTION_PROFILE === "restricted_scheduling"
          ? "medisync_schedule_app"
          : "medisync_account_app")
    )
      throw new Error(
        "Production requires a certificate-matched DNS database hostname and dedicated account runtime principal",
      );
    if (
      !/^[A-Fa-f0-9]{64}$/.test(cfg.JWT_ACCESS_SECRET) ||
      !/^[A-Fa-f0-9]{64}$/.test(cfg.JWT_REFRESH_SECRET) ||
      cfg.JWT_ACCESS_SECRET.toLowerCase() ===
        cfg.JWT_REFRESH_SECRET.toLowerCase() ||
      cfg.DB_PASSWORD.length < 20
    )
      throw new Error(
        "Production requires distinct random 32-byte hex token secrets and strong database password",
      );
    if (
      cfg.PRODUCTION_PROFILE === "restricted_scheduling" &&
      cfg.PRODUCTION_SCHEDULING_ACK !== "APPROVED_NONCLINICAL_SCHEDULING"
    )
      throw new Error(
        "Scheduling requires explicit operator approval and privacy/retention review",
      );
    if (
      cfg.PRODUCTION_PROFILE !== "restricted_scheduling" &&
      cfg.PRODUCTION_SCHEDULING_ACK
    )
      throw new Error(
        "Scheduling approval is restricted to the scheduling profile",
      );
    if (
      !cfg.PRODUCTION_SINGLE_INSTANCE ||
      (cfg.BIND_HOST === "0.0.0.0" && !cfg.PRODUCTION_PRIVATE_CONTAINER)
    )
      throw new Error(
        "Restricted production requires single instance and loopback/private-container networking",
      );
  } else if (
    cfg.DB_NAME === "medisync_production" ||
    cfg.PRODUCTION_PROFILE !== "disabled" ||
    cfg.PRODUCTION_SCHEDULING_ACK
  )
    throw new Error(
      "Production schema/profile cannot be used by development or tests",
    );
  if (
    (cfg.ENABLE_DEMO_LOCAL_REMINDER_DELIVERY ||
      cfg.ENABLE_DEMO_LOCAL_ARTICLE_PUBLICATION) &&
    (cfg.NODE_ENV !== "development" ||
      !cfg.ENABLE_DEMO_DATA ||
      cfg.BIND_HOST !== "127.0.0.1" ||
      !/^http:\/\/(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?$/.test(
        cfg.CLIENT_URL,
      ))
  )
    throw new Error(
      "Local reminder delivery and reviewed editorial publication require isolated loopback demo development",
    );
  if (cfg.ENABLE_DEMO_QUEUE) {
    const isolatedLoopback =
      cfg.DEMO_QUEUE_TOPOLOGY === "loopback" &&
      ["127.0.0.1", "localhost"].includes(cfg.DB_HOST) &&
      cfg.BIND_HOST === "127.0.0.1" &&
      !cfg.DEMO_QUEUE_PRIVATE_ACK;
    const privateContainer =
      cfg.DEMO_QUEUE_TOPOLOGY === "private_container" &&
      cfg.NODE_ENV === "development" &&
      cfg.DB_HOST === "mysql" &&
      cfg.DB_NAME === "medisync_rebuild" &&
      cfg.DEMO_QUEUE_REDIS_PORT === 6379 &&
      cfg.DEMO_QUEUE_PRIVATE_ACK === "ISOLATED_DEMO_REDIS_NETWORK" &&
      Boolean(cfg.DB_TLS_CA_PATH) &&
      (cfg.DEMO_QUEUE_ROLE === "worker"
        ? cfg.BIND_HOST === "127.0.0.1"
        : cfg.BIND_HOST === "0.0.0.0");
    if (
      !cfg.ENABLE_DEMO_DATA ||
      cfg.NODE_ENV === "production" ||
      cfg.PRODUCTION_PROFILE !== "disabled" ||
      cfg.DB_NAME !==
        (cfg.NODE_ENV === "test"
          ? "medisync_rebuild_test"
          : "medisync_rebuild") ||
      !(isolatedLoopback || privateContainer) ||
      !/^http:\/\/(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?$/.test(
        cfg.CLIENT_URL,
      ) ||
      !/^[a-fA-F0-9]{64}$/.test(cfg.DEMO_QUEUE_REDIS_PASSWORD ?? "") ||
      cfg.DB_CONNECTION_LIMIT < 4 ||
      cfg.ENABLE_DEMO_LOCAL_REMINDER_DELIVERY ||
      cfg.ENABLE_DEMO_LOCAL_ARTICLE_PUBLICATION ||
      cfg.ENABLE_DEMO_SMTP ||
      cfg.ENABLE_GEMINI_PLATFORM_HELP
    )
      throw Error(
        "Local demo queue requires isolated authenticated Redis, synthetic data, dedicated configuration, and no duplicate/external schedulers",
      );
  } else if (cfg.DEMO_QUEUE_ROLE === "worker" || cfg.DEMO_QUEUE_PRIVATE_ACK) {
    throw Error(
      "Demo queue worker/private topology requires explicit enablement",
    );
  }
  if (
    (cfg.ENABLE_DEMO_REALTIME || cfg.ENABLE_DEMO_WEBRTC) &&
    (!cfg.ENABLE_DEMO_DATA ||
      !(
        (cfg.NODE_ENV === "development" &&
          cfg.DB_NAME === "medisync_rebuild") ||
        (cfg.NODE_ENV === "test" && cfg.DB_NAME === "medisync_rebuild_test")
      ) ||
      !["localhost", "127.0.0.1", "::1", "[::1]"].includes(cfg.DB_HOST) ||
      cfg.PRODUCTION_PROFILE !== "disabled" ||
      cfg.BIND_HOST !== "127.0.0.1" ||
      !/^http:\/\/(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?$/.test(
        cfg.CLIENT_URL,
      ))
  )
    throw new Error(
      "Local synthetic realtime requires isolated loopback development/test configuration",
    );
  if (cfg.ENABLE_CLIENT_GEMINI_HELP) {
    if (
      cfg.NODE_ENV !== "production" ||
      cfg.PRODUCTION_PROFILE !== "restricted_scheduling" ||
      cfg.CLIENT_GEMINI_HELP_ACK !== "APPROVED_FIXED_PUBLIC_HELP" ||
      !input.GEMINI_API_KEY_FILE ||
      !cfg.GEMINI_API_KEY?.trim() ||
      !/^gemini-[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(cfg.GEMINI_MODEL ?? "")
    ) {
      throw new Error(
        "Client Gemini help requires reviewed nonclinical scope, a private mounted key and validated model",
      );
    }
  } else if (cfg.CLIENT_GEMINI_HELP_ACK)
    throw new Error("Client Gemini help approval requires explicit enablement");
  if (
    cfg.ENABLE_GEMINI_PLATFORM_HELP &&
    (cfg.NODE_ENV !== "development" ||
      !cfg.ENABLE_DEMO_DATA ||
      !cfg.GEMINI_API_KEY?.trim() ||
      !cfg.GEMINI_MODEL ||
      !/^gemini-[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(cfg.GEMINI_MODEL))
  )
    throw new Error(
      "Gemini preview requires isolated development demo, server key and validated model",
    );
  if (
    cfg.ENABLE_DEMO_SMTP &&
    (cfg.NODE_ENV !== "development" ||
      !cfg.ENABLE_DEMO_DATA ||
      cfg.BIND_HOST !== "127.0.0.1" ||
      !/^http:\/\/(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?$/.test(
        cfg.CLIENT_URL,
      ))
  )
    throw new Error(
      "Synthetic SMTP requires local development demo bound to loopback",
    );
  if (
    cfg.ENABLE_DEMO_TOTP &&
    (!cfg.ENABLE_DEMO_DATA ||
      !(
        cfg.NODE_ENV === "development" ||
        (cfg.NODE_ENV === "test" && cfg.DB_NAME === "medisync_rebuild_test")
      ) ||
      cfg.BIND_HOST !== "127.0.0.1" ||
      !/^http:\/\/(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?$/.test(
        cfg.CLIENT_URL,
      ) ||
      !cfg.DEMO_TOTP_KEY ||
      !/^[0-9A-Fa-f]{64}$/.test(cfg.DEMO_TOTP_KEY) ||
      [cfg.JWT_ACCESS_SECRET, cfg.JWT_REFRESH_SECRET].includes(
        cfg.DEMO_TOTP_KEY,
      ))
  )
    throw new Error(
      "Synthetic MFA requires isolated loopback demo and distinct 32-byte encryption key",
    );
  return cfg;
}

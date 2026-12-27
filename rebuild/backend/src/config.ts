import { z } from "zod";
const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  BIND_HOST: z.enum(["127.0.0.1", "0.0.0.0"]).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1024).max(65535).default(5000),
  CLIENT_URL: z.url().default("http://localhost:5173"),
  DB_HOST: z.string().default("127.0.0.1"),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_NAME: z.enum(["medisync_rebuild", "medisync_rebuild_test"]),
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
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
  ENABLE_DEMO_DATA: z
    .enum(["true", "false"])
    .default("false")
    .transform((x) => x === "true"),
});
export function configuration(input = process.env) {
  const cfg = schema.parse(input);
  if (cfg.JWT_ACCESS_SECRET === cfg.JWT_REFRESH_SECRET)
    throw new Error("Use distinct access and refresh secrets");
  if (
    cfg.NODE_ENV === "production" &&
    (cfg.ENABLE_DEMO_DATA || !cfg.CLIENT_URL.startsWith("https://"))
  )
    throw new Error("Production requires HTTPS and demo data disabled");
  if (cfg.NODE_ENV === "production")
    throw new Error(
      "Production use is blocked pending independent clinical/privacy and operational security review. Run development mode only with synthetic/test data.",
    );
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
export const config = configuration();

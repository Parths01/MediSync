import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { auth } from "./auth.js";
import { doctors, appointments, availability } from "./appointments.js";
import {
  patients,
  health,
  reminders,
  records,
  notifications,
  support,
  consents,
} from "./patient.js";
import { pool, rows } from "./database.js";
import { config } from "./config.js";
import { ApiError, fail, send, errorHandler } from "./errors.js";
export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet({ crossOriginResourcePolicy: { policy: "same-origin" } }));
  app.use(cors({ origin: config.CLIENT_URL, credentials: true }));
  app.use(express.json({ limit: "128kb" }));
  app.use(cookieParser());
  app.use((req, res, next) => {
    if (req.path.startsWith("/api/v1/")) res.set("Cache-Control", "no-store");
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
      const o = req.get("origin");
      if (o !== config.CLIENT_URL && !(config.NODE_ENV === "test" && !o))
        return next(new ApiError(403, "Forbidden origin"));
      if (
        req.body !== undefined &&
        Object.keys(req.body).length &&
        !req.is("application/json")
      )
        return fail(415, "JSON required");
    }
    next();
  });
  app.use(
    "/api/v1",
    rateLimit({
      windowMs: 60_000,
      limit: 180,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { success: false, message: "Too many requests" },
    }),
  );
  app.use(
    "/api/v1/auth",
    rateLimit({
      windowMs: 15 * 60_000,
      limit: 60,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { success: false, message: "Too many authentication requests" },
    }),
    auth,
  );
  app.get("/health", (_req, res) => send(res, { status: "alive" }));
  app.get("/health/ready", async (_req, res) => {
    await pool.query("SELECT 1");
    send(res, { status: "ready" });
  });
  app.get("/api/v1/specialties", async (_req, res) =>
    send(
      res,
      await rows(pool, "SELECT id,name FROM specialties ORDER BY name"),
    ),
  );
  app.get("/api/v1/hospitals", async (_req, res) =>
    send(
      res,
      await rows(
        pool,
        "SELECT id,name,city,is_demo AS isDemo FROM organizations WHERE type='hospital' AND ((verified AND NOT is_demo) OR (? AND is_demo)) ORDER BY name LIMIT 100",
        [config.ENABLE_DEMO_DATA],
      ),
    ),
  );
  app.use("/api/v1/doctors", doctors);
  app.use("/api/v1/appointments", appointments);
  app.use("/api/v1/availability", availability);
  app.use("/api/v1/patients", patients);
  app.use("/api/v1/health-tracking", health);
  app.use("/api/v1/reminders", reminders);
  app.use("/api/v1/medical-records", records);
  app.use("/api/v1/notifications", notifications);
  app.use("/api/v1/support", support);
  app.use("/api/v1/consents", consents);
  app.use((_req, _res, next) => {
    try {
      fail(404, "Route not found or integration not enabled");
    } catch (e) {
      next(e);
    }
  });
  app.use(errorHandler);
  return app;
}

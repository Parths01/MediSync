import express from "express";
import { mfaRouter } from "./mfa-router.js";
import { accountActions, type SandboxMail } from "./account-actions.js";
import { integrations } from "./integrations.js";
import { readFile } from "node:fs/promises";
import { favorites } from "./favorites.js";
import { waitlist, queue, auditSummary } from "./administration.js";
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
import {
  serviceCatalog,
  orders,
  labBookings,
  insurance,
  organizationApplications,
  workspace,
} from "./services.js";
import { config } from "./config.js";
import { ApiError, fail, send, errorHandler } from "./errors.js";
import {
  articles,
  adminArticles,
  reviews,
  adminReviews,
  emergency,
} from "./editorial.js";
import {
  appointmentMessages,
  consultationNotes,
  prescriptionDrafts,
  labReports,
  supportExtended,
  recordAttachments,
} from "./collaboration.js";
import {
  family,
  passport,
  selfAccount,
  hospitalBeds,
  hospitalIntake,
} from "./private-workspace.js";
export function createApp(
  testLimits?: {
    general: number;
    authentication: number;
  },
  testMail?: SandboxMail,
) {
  // CI runs many real browser/API workflows from one loopback IP. Only the disposable
  // test database + test mode + synthetic seed gets a bounded higher budget.
  const isolatedTest =
    config.NODE_ENV === "test" &&
    config.DB_NAME === "medisync_rebuild_test" &&
    config.ENABLE_DEMO_DATA;
  if (
    testLimits &&
    (!isolatedTest ||
      !Number.isInteger(testLimits.general) ||
      !Number.isInteger(testLimits.authentication) ||
      testLimits.general < 1 ||
      testLimits.general > 1000 ||
      testLimits.authentication < 1 ||
      testLimits.authentication > 250)
  )
    throw new Error(
      "Rate limit override restricted to isolated synthetic tests",
    );
  const generalLimit = isolatedTest ? (testLimits?.general ?? 1000) : 180;
  const authenticationLimit = isolatedTest
    ? (testLimits?.authentication ?? 250)
    : 60;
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
      limit: generalLimit,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { success: false, message: "Too many requests" },
    }),
  );
  app.use(
    "/api/v1/auth",
    rateLimit({
      windowMs: 15 * 60_000,
      limit: authenticationLimit,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { success: false, message: "Too many authentication requests" },
    }),
    auth,
    accountActions(testMail),
  );
  for (const path of ["/api-docs", "/openapi.json"])
    app.get(path, async (_req, res) => {
      const spec = JSON.parse(
        await readFile(new URL("../../openapi.json", import.meta.url), "utf8"),
      );
      res.json(spec);
    });
  app.use("/api/v1/favorites", favorites);
  app.use("/api/v1/integrations", integrations);
  app.use("/api/v1/appointment-waitlist", waitlist);
  app.use("/api/v1/appointment-queue", queue);
  app.use("/api/v1/admin/audit/summary", auditSummary);
  app.use("/api/v1/auth/mfa", mfaRouter);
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
  app.use("/api/v1", serviceCatalog);
  app.use("/api/v1/orders", orders);
  app.use("/api/v1/lab-bookings", labReports);
  app.use("/api/v1/lab-bookings", labBookings);
  app.use("/api/v1/insurance", insurance);
  app.use("/api/v1/organizations/applications", organizationApplications);
  app.use("/api/v1/workspace", workspace);
  app.use("/api/v1/articles", articles);
  app.use("/api/v1/admin/articles", adminArticles);
  app.use("/api/v1/reviews", reviews);
  app.use("/api/v1/admin/reviews", adminReviews);
  app.use("/api/v1/emergency", emergency);
  app.use("/api/v1/family", family);
  app.use("/api/v1/health-passport", passport);
  app.use("/api/v1/users", selfAccount);
  app.use("/api/v1/hospital-beds", hospitalBeds);
  app.use("/api/v1/hospital-intake", hospitalIntake);
  app.use("/api/v1/doctors", doctors);
  app.use("/api/v1/appointments", appointments);
  app.use("/api/v1/appointment-messages", appointmentMessages);
  app.use("/api/v1/consultation-notes", consultationNotes);
  app.use("/api/v1/prescription-drafts", prescriptionDrafts);
  app.use("/api/v1/availability", availability);
  app.use("/api/v1/patients", patients);
  app.use("/api/v1/health-tracking", health);
  app.use("/api/v1/reminders", reminders);
  app.use("/api/v1/medical-records", recordAttachments);
  app.use("/api/v1/medical-records", records);
  app.use("/api/v1/notifications", notifications);
  app.use("/api/v1/support", supportExtended);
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

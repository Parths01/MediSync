import { productionHelp } from "./production/production-help.js";
import { canonicalAi } from "./integrations/canonical-ai.js";
import { canonicalEmergencyMetadata } from "./organizations/canonical-emergency-metadata.js";
import { demoOwnerMetadata } from "./patients/demo-owner-metadata.js";
import {
  canonicalInventory,
  canonicalCart,
  canonicalLabReports,
} from "./organizations/canonical-inventory-cart-reports.js";
import { demoTheatreRehearsal } from "./organizations/demo-theatre-rehearsal.js";
import { demoCouponExercises } from "./organizations/demo-coupon-exercises.js";
import {
  canonicalDepartments,
  canonicalQueues,
  canonicalInvoices,
  canonicalRefunds,
  canonicalPayments,
  canonicalDataImports,
} from "./organizations/canonical-operation-lists.js";
import { legacyApiNotice } from "./http/legacy-compatibility.js";
import { legacySyntheticAvailability } from "./http/legacy-synthetic-availability.js";
import { demoProviderFeeExercises } from "./providers/demo-provider-fee-exercises.js";
import { demoOwnerLists } from "./owner-lists/demo-owner-lists.js";
import { demoPatientDemographics } from "./patients/demo-patient-demographics.js";
import { demoPatientOverview } from "./patients/demo-patient-overview.js";
import { demoWebrtc } from "./messaging/demo-webrtc.js";
import { demoNavigationHelp } from "./search/demo-navigation-help.js";
import { demoBookingReview } from "./scheduling/demo-booking-review.js";
import { demoHospitalJourney } from "./organizations/demo-hospital-journey.js";
import {
  demoEventDelivery,
  demoEventStatus,
} from "./messaging/demo-event-delivery.js";
import { demoPatientPreferences } from "./patients/demo-patient-preferences.js";
import { demoQueueStatusRouter } from "./jobs/demo-queue.js";
import { demoRoleDashboard } from "./admin/demo-role-dashboard.js";
import { demoAdminOversight } from "./admin/demo-admin-oversight.js";
import {
  demoAdvancedSearch,
  demoPublicOverview,
} from "./search/demo-advanced-search.js";
import { demoTrainingInvoices } from "./organizations/demo-training-invoices.js";
import { demoHospitalBranchReports } from "./organizations/demo-hospital-branch-reports.js";
import { demoProviderTools } from "./providers/demo-provider-tools.js";
import { demoOperationsControl } from "./admin/demo-operations-control.js";
import { demoNewsletter } from "./content/demo-newsletter.js";
import { demoServiceFeedback } from "./content/demo-service-feedback.js";
import { demoFamilySchedule } from "./scheduling/demo-family-schedule.js";
import { demoReminderCompletion } from "./patients/demo-reminder-completion.js";
import { demoDescriptiveHealth } from "./patients/demo-descriptive-health.js";
import { demoPharmacyShopping } from "./organizations/demo-pharmacy-shopping.js";
import { demoLabPackages } from "./organizations/demo-lab-packages.js";
import {
  demoSecurity,
  demoVaccination,
} from "./patients/demo-security-vaccination.js";
import { demoHospitalAdmin } from "./organizations/demo-hospital-admin.js";
import { demoLabAssignment } from "./organizations/demo-lab-assignment.js";
import { demoPharmacySupply } from "./organizations/demo-pharmacy-supply.js";
import { demoRecordTools } from "./patients/demo-record-tools.js";
import { demoDraftHistory } from "./patients/demo-draft-history.js";
import {
  insurancePolicies,
  insuranceClaims,
} from "./organizations/demo-insurance-tracking.js";
import {
  adminReports,
  supportWorkflowAnalytics,
} from "./admin/admin-reports.js";
import {
  demoReadiness,
  demoBilling,
} from "./organizations/demo-readiness-billing.js";
import {
  demoDirectoryMatch,
  demoQueueEstimates,
} from "./scheduling/demo-matching-queue.js";
import {
  demoRealtimeStatus,
  demoRealtimeNotificationPreference,
} from "./messaging/demo-realtime.js";
import { uiPreferences, profileTools } from "./accounts/profile-tools.js";
import {
  providerCalendar,
  demoCheckin,
} from "./scheduling/calendar-checkin.js";
import { operationalTools } from "./organizations/operational-tools.js";
import {
  supportWorkflow,
  adminOperations,
} from "./messaging/support-workflow.js";
import {
  articleLibrary,
  articleSchedules,
  reviewTools,
} from "./content/editorial-extended.js";
import { search } from "./search/search.js";
import { notificationDelivery } from "./messaging/inapp-delivery.js";
import {
  healthExtended,
  remindersExtended,
} from "./patients/patient-extended.js";
import { productionScheduling } from "./production/production-scheduling.js";
import express from "express";
import { fileURLToPath } from "node:url";
import { productionAccount } from "./production/production-account.js";
import {
  productionApiAllowed,
  isApiLike,
} from "./production/production-policy.js";
import { mfaRouter } from "./accounts/mfa-router.js";
import {
  accountActions,
  type SandboxMail,
} from "./accounts/account-actions.js";
import { integrations } from "./integrations/integrations.js";
import { readFile } from "node:fs/promises";
import { favorites } from "./search/favorites.js";
import { waitlist, queue, auditSummary } from "./admin/administration.js";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { auth } from "./accounts/auth.js";
import {
  doctors,
  appointments,
  availability,
} from "./scheduling/appointments.js";
import {
  patients,
  health,
  reminders,
  records,
  notifications,
  support,
  consents,
} from "./patients/patient.js";
import { pool, rows } from "./db/database.js";
import { databaseReadiness } from "./db/readiness.js";
import {
  serviceCatalog,
  orders,
  labBookings,
  insurance,
  organizationApplications,
  workspace,
} from "./organizations/services.js";
import { config } from "./config/config.js";
import { ApiError, fail, send, errorHandler } from "./http/errors.js";
import {
  articles,
  adminArticles,
  reviews,
  adminReviews,
  emergency,
} from "./content/editorial.js";
import {
  appointmentMessages,
  consultationNotes,
  prescriptionDrafts,
  labReports,
  supportExtended,
  recordAttachments,
} from "./messaging/collaboration.js";
import {
  family,
  passport,
  selfAccount,
  hospitalBeds,
  hospitalIntake,
} from "./patients/private-workspace.js";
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
  const production = config.NODE_ENV === "production";
  const scheduling =
    production && config.PRODUCTION_PROFILE === "restricted_scheduling";
  if (production && testMail)
    throw new Error("Test transport unavailable in production");
  app.disable("x-powered-by");
  if (production) app.set("case sensitive routing", true);
  app.use(helmet({ crossOriginResourcePolicy: { policy: "same-origin" } }));
  app.use(cors({ origin: config.CLIENT_URL, credentials: true }));
  app.use(express.json({ limit: "128kb" }));
  app.use(cookieParser());
  app.use((req, res, next) => {
    if (/^\/api\/v1(?:\/|$)/i.test(req.path))
      res.set("Cache-Control", "no-store");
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
  if (production)
    app.use((req, res, next) => {
      if (
        isApiLike(req.path) &&
        !productionApiAllowed(
          req.method,
          req.path,
          scheduling,
          config.ENABLE_CLIENT_GEMINI_HELP,
        )
      ) {
        res.set("Cache-Control", "no-store");
        return next(
          new ApiError(
            503,
            "Restricted account portal: clinical, signup and external services are not enabled",
          ),
        );
      }
      if (!isApiLike(req.path) && !["GET", "HEAD"].includes(req.method))
        return next(new ApiError(404, "Route unavailable"));
      next();
    });
  // The public sitemap never exposes account/private routes or claims provider credentials.
  // Use the explicitly configured origin, never untrusted request Host/forwarded headers.
  const publicPaths = [
    "/",
    "/doctors",
    "/hospitals",
    "/pharmacy",
    "/laboratory",
    "/help",
    "/reviews",
    "/emergency",
  ];
  const publicOrigin = (() => {
    try {
      const url = new URL(config.CLIENT_URL);
      return !production &&
        config.ENABLE_DEMO_DATA &&
        ["http:", "https:"].includes(url.protocol) &&
        !url.username &&
        !url.password
        ? url.origin
        : null;
    } catch {
      return null;
    }
  })();
  app.get("/sitemap.xml", (_req, res) => {
    res.set("Cache-Control", "no-store");
    if (!publicOrigin) {
      res.set("X-Robots-Tag", "noindex, nofollow, noarchive");
      res.status(404).type("text/plain").send("Public sitemap unavailable");
      return;
    }
    const escape = (v: string) =>
      v.replace(
        /[&<>"']/g,
        (ch) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&apos;",
          })[ch]!,
      );
    res
      .type("application/xml")
      .send(
        '<?xml version="1.0" encoding="UTF-8"?>' +
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          publicPaths
            .map(
              (path) =>
                "<url><loc>" + escape(publicOrigin + path) + "</loc></url>",
            )
            .join("") +
          "</urlset>",
      );
  });
  app.get("/robots.txt", (_req, res) => {
    res.set("Cache-Control", "no-store");
    const disallowed = [
      "/api/",
      "/dashboard",
      "/login",
      "/register",
      "/recover-password",
      "/reset-password",
      "/verify-email",
      "/passport",
      "/offline.html",
      "/health",
    ];
    res
      .type("text/plain")
      .send(
        publicOrigin
          ? "User-agent: *\n" +
              disallowed.map((path) => "Disallow: " + path).join("\n") +
              "\nSitemap: " +
              publicOrigin +
              "/sitemap.xml\n"
          : "User-agent: *\nDisallow: /\n",
      );
  });
  app.get("/api/v1/system/capabilities", (_req, res) =>
    send(res, {
      mode: production
        ? config.PRODUCTION_PROFILE
        : config.ENABLE_DEMO_DATA
          ? "educational_demo"
          : "development",
      production,
      clinicalEnabled: false,
      schedulingEnabled: scheduling,
      ...(config.ENABLE_CLIENT_GEMINI_HELP
        ? { clientGeminiHelpEnabled: true }
        : {}),
      signupEnabled: !production,
      demoEnabled: config.ENABLE_DEMO_DATA,
      message: production
        ? scheduling
          ? config.ENABLE_CLIENT_GEMINI_HELP
            ? "Administrative scheduling and optional administrator platform help only. No medical advice, care, clinical records, payments or signup."
            : "Restricted scheduling coordination only. No medical advice, care, clinical records, payment, AI, signup or external integration."
          : "Restricted production account portal only. No clinical, appointment, payment, AI, signup or external integrations enabled."
        : "Development workspace; no real clinical service.",
    }),
  );
  app.get("/health", (_req, res) => send(res, { status: "alive" }));
  app.get("/health/ready", async (_req, res) => {
    const status = await databaseReadiness(production);
    if (status === "ineligible")
      fail(503, "Production account schema not eligible");
    if (status !== "ready") fail(503, "Service is temporarily unavailable");
    send(res, { status: "ready" });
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
      // Read-only account status and sign-out must not exhaust the sensitive
      // authentication operation budget. They retain the general API throttle.
      skip: (req) =>
        req.method === "GET" ||
        req.method === "HEAD" ||
        (req.method === "POST" && req.path === "/logout"),
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { success: false, message: "Too many authentication requests" },
    }),
    auth,
    ...(production ? [] : [accountActions(testMail)]),
  );
  if (production) {
    app.use("/api/v1/users/me", productionAccount);
    if (scheduling) app.use("/api/v1/scheduling", productionScheduling);
    if (scheduling && config.ENABLE_CLIENT_GEMINI_HELP)
      app.use("/api/v1/platform-help", productionHelp);
    const dist = fileURLToPath(
      new URL("../../frontend/dist/", import.meta.url),
    );
    const index = fileURLToPath(
      new URL("../../frontend/dist/index.html", import.meta.url),
    );
    app.use(
      express.static(dist, {
        index: false,
        fallthrough: true,
        dotfiles: "deny",
        setHeaders: (res, file) => {
          res.set(
            "Cache-Control",
            file.includes("/assets/")
              ? "public,max-age=31536000,immutable"
              : "no-store",
          );
        },
      }),
    );
    app.use((req, res, next) => {
      if (
        ["GET", "HEAD"].includes(req.method) &&
        !isApiLike(req.path) &&
        !req.path.startsWith("/assets/") &&
        req.accepts("html")
      ) {
        res.set("Cache-Control", "no-store");
        res.sendFile(index);
      } else next(new ApiError(404, "Route not found"));
    });
    app.use(errorHandler);
    return app;
  }
  for (const path of ["/api-docs", "/openapi.json"])
    app.get(path, async (_req, res) => {
      const spec = JSON.parse(
        await readFile(new URL("../../openapi.json", import.meta.url), "utf8"),
      );
      res.json(spec);
    });
  app.use("/api/v1/favorites", favorites);
  app.use("/api/v1/integrations", integrations);
  app.use("/api/v1/ai", canonicalAi);
  app.use("/api/v1/appointment-waitlist", waitlist);
  app.use("/api/v1/appointment-queue", queue);
  app.use("/api/v1/admin/audit/summary", auditSummary);
  app.use("/api/v1/auth/mfa", mfaRouter);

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
  app.use("/api/v1/article-library", articleLibrary);
  app.use("/api/v1/admin/article-schedules", articleSchedules);
  app.use("/api/v1/review-tools", reviewTools);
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
  app.use("/api/v1/health-tracking", healthExtended, health);
  app.use("/api/v1/reminders", remindersExtended, reminders);
  app.use("/api/v1/medical-records", recordAttachments);
  app.use("/api/v1/medical-records", records);
  app.use("/api/v1/notifications", notificationDelivery, notifications);
  app.use("/api/v1/search", search);
  app.use("/api/v1/demo-realtime/status", demoRealtimeStatus);
  app.use(
    "/api/v1/demo-realtime/notification-preference",
    demoRealtimeNotificationPreference,
  );
  app.use("/api/v1/ui-preferences", uiPreferences);
  app.use("/api/v1/profile-tools", profileTools);
  app.use("/api/v1/demo-patient-preferences", demoPatientPreferences);
  app.use("/api/v1/demo-event-delivery", demoEventDelivery);
  app.use("/api/v1/demo-hospital-journey", demoHospitalJourney);
  app.use("/api/v1/demo-booking-review", demoBookingReview);
  app.use("/api/v1/demo-navigation-help", demoNavigationHelp);
  app.use("/api/v1/demo-webrtc", demoWebrtc);
  app.use("/api/v1/demo-patient-overview", demoPatientOverview);
  app.use("/api/v1/demo-patient-demographics", demoPatientDemographics);
  app.use("/api/v1/demo-owner-lists", demoOwnerLists);
  app.use("/api/v1/demo-provider-fee-exercises", demoProviderFeeExercises);
  app.use("/api/v1/admin/demo-event-status", demoEventStatus);
  app.use("/api/v1/demo-readiness", demoReadiness);
  app.use("/api/v1/demo-record-tools", demoRecordTools);
  app.use("/api/v1/demo-draft-history", demoDraftHistory);
  app.use("/api/v1/insurance-policies", insurancePolicies);
  app.use("/api/v1/insurance-claims", insuranceClaims);
  app.use("/api/v1/demo-billing", demoBilling);
  app.use("/api/v1/demo-directory-match", demoDirectoryMatch);
  app.use("/api/v1/demo-queue-estimates", demoQueueEstimates);
  app.use("/api/v1/provider-calendar", providerCalendar);
  app.use("/api/v1/demo-checkin", demoCheckin);
  app.use("/api/v1/operational-tools", operationalTools);
  app.use("/api/v1/demo-hospital-admin", demoHospitalAdmin);
  app.use("/api/v1/demo-security", demoSecurity);
  app.use("/api/v1/demo-pharmacy-shopping", demoPharmacyShopping);
  app.use("/api/v1/demo-lab-packages", demoLabPackages);
  app.use("/api/v1/demo-vaccination", demoVaccination);
  app.use("/api/v1/demo-descriptive-health", demoDescriptiveHealth);
  app.use("/api/v1/demo-provider-tools", demoProviderTools);
  app.use("/api/v1/demo-advanced-search", demoAdvancedSearch);
  app.use("/api/v1/demo-public-overview", demoPublicOverview);
  app.use("/api/v1/demo-training-invoices", demoTrainingInvoices);
  app.use("/api/v1/demo-hospital-branch-reports", demoHospitalBranchReports);
  app.use("/api/v1/demo-newsletter", demoNewsletter);
  app.use("/api/v1/admin/operations-control", demoOperationsControl);
  app.use("/api/v1/demo-service-feedback", demoServiceFeedback);
  app.use("/api/v1/demo-family-schedule", demoFamilySchedule);
  app.use("/api/v1/demo-reminder-completion", demoReminderCompletion);
  app.use("/api/v1/demo-role-dashboard", demoRoleDashboard);
  app.use("/api/v1/admin/demo-oversight", demoAdminOversight);
  app.use("/api/v1/admin/demo-queue/status", demoQueueStatusRouter);
  app.use("/api/v1/demo-lab-assignment", demoLabAssignment);
  app.use("/api/v1/demo-pharmacy-supply", demoPharmacySupply);
  app.use("/api/v1/support-workflow", supportWorkflowAnalytics);
  app.use("/api/v1/support-workflow", supportWorkflow);
  app.use("/api/v1/admin/reports", adminReports);
  app.use("/api/v1/admin/operations", adminOperations);
  app.use("/api/v1/support", supportExtended);
  app.use("/api/v1/support", support);
  app.use("/api/v1/demo-theatre-rehearsal", demoTheatreRehearsal);
  app.use("/api/v1/demo-coupon-exercises", demoCouponExercises);
  app.use("/api/v1/departments", canonicalDepartments);
  app.use("/api/v1/queues", canonicalQueues);
  app.use("/api/v1/invoices", canonicalInvoices);
  app.use("/api/v1/refunds", canonicalRefunds);
  app.use("/api/v1/payments", canonicalPayments);
  app.use("/api/v1/data-imports", canonicalDataImports);
  // Canonical aliases share the exact original authorization and handlers.
  app.use("/api/v1/settings/language", uiPreferences);
  app.use("/api/v1/settings/patient-preferences", demoPatientPreferences);
  app.use("/api/v1/settings/contact", profileTools);
  app.use("/api/v1/analytics", adminReports);
  app.use("/api/v1", demoOwnerMetadata);
  app.use("/api/v1", canonicalEmergencyMetadata);
  app.use("/api/v1/inventory", canonicalInventory);
  app.use("/api/v1/cart", canonicalCart);
  app.use("/api/v1/lab-reports", canonicalLabReports);
  app.use("/api/v1/consents", consents);
  app.use(legacySyntheticAvailability);
  app.use(legacyApiNotice);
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

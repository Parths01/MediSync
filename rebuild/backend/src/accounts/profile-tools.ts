import { Router } from "express";
import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { config } from "../config/config.js";
import { current, requireAuth, type AuthRequest, type User } from "./auth.js";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
export const uiPreferences = Router(),
  profileTools = Router();
uiPreferences.use(requireAuth);
profileTools.use(requireAuth);
function actor(req: AuthRequest, patient = false) {
  const u = patient ? current(req, "patient") : current(req);
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic account workspace required");
  return u;
}
async function active(tx: Sql, u: User) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role=? AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
        [u.id, u.role],
      )
    ).length
  )
    fail(403, "Demo account unavailable");
}
async function language(uid: number) {
  const [x] = await rows<{ language: string }>(
    pool,
    "SELECT language FROM demo_ui_preferences WHERE user_id=?",
    [uid],
  );
  const [p] = await rows<{ language: string }>(
    pool,
    "SELECT preferred_language AS language FROM patient_profiles WHERE user_id=?",
    [uid],
  );
  const chosen = x?.language ?? p?.language ?? "en";
  return {
    language: ["en", "hi", "mr", "gu"].includes(chosen) ? chosen : "en",
  };
}
uiPreferences.get("/", async (req, res) =>
  send(res, await language(actor(req).id)),
);
uiPreferences.patch("/", async (req, res) => {
  const u = actor(req),
    b = z
      .object({ language: z.enum(["en", "hi", "mr", "gu"]) })
      .strict()
      .parse(req.body);
  await transaction(async (tx) => {
    await active(tx, u);
    await execute(
      tx,
      "INSERT INTO demo_ui_preferences(user_id,language) VALUES(?,?) ON DUPLICATE KEY UPDATE language=VALUES(language)",
      [u.id, b.language],
    );
    if (u.role === "patient")
      await execute(
        tx,
        "INSERT INTO patient_profiles(user_id,preferred_language) VALUES(?,?) ON DUPLICATE KEY UPDATE preferred_language=VALUES(preferred_language)",
        [u.id, b.language],
      );
  });
  send(
    res,
    b,
    "Synthetic account interface preference saved; user-authored content unchanged",
  );
});
const prefs = z
  .object({
    contactLabel: z
      .string()
      .regex(/^Demo Contact [A-Za-z0-9][A-Za-z0-9 -]{0,39}$/)
      .nullable(),
    relationship: z.enum(["family", "friend", "other"]).nullable(),
    contactEmail: z
      .string()
      .regex(/^demo[_-][a-z0-9_-]{1,40}@demo\.invalid$/)
      .nullable(),
    preferredContact: z.enum(["in_app", "email_placeholder"]),
  })
  .strict()
  .refine(
    (x) =>
      (x.contactLabel === null &&
        x.relationship === null &&
        x.contactEmail === null) ||
      (x.contactLabel !== null &&
        x.relationship !== null &&
        x.contactEmail !== null),
    "Enter all three fictional contact fields or clear all three",
  );
async function contact(uid: number) {
  const [x] = await rows<Record<string, unknown>>(
    pool,
    "SELECT contact_label AS contactLabel,relationship,contact_email AS contactEmail,preferred_contact AS preferredContact FROM demo_patient_contact_preferences WHERE patient_id=?",
    [uid],
  );
  return (
    x ?? {
      contactLabel: null,
      relationship: null,
      contactEmail: null,
      preferredContact: "in_app",
    }
  );
}
profileTools.get("/", async (req, res) =>
  send(res, await contact(actor(req, true).id)),
);
profileTools.patch("/", async (req, res) => {
  const u = actor(req, true),
    b = prefs.parse(req.body);
  await transaction(async (tx) => {
    await active(tx, u);
    await execute(
      tx,
      "INSERT INTO demo_patient_contact_preferences(patient_id,contact_label,relationship,contact_email,preferred_contact) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE contact_label=VALUES(contact_label),relationship=VALUES(relationship),contact_email=VALUES(contact_email),preferred_contact=VALUES(preferred_contact)",
      [
        u.id,
        b.contactLabel,
        b.relationship,
        b.contactEmail,
        b.preferredContact,
      ],
    );
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'update','demo_contact_preferences',?)",
      [u.id, String(u.id)],
    );
  });
  send(
    res,
    b,
    "Fictional contact preference saved privately; no email, phone call or emergency service",
  );
});
profileTools.get("/summary.pdf", async (req, res) => {
  const u = actor(req, true);
  const snapshot = await transaction(async (tx) => {
    await active(tx, u);
    const [p] = await rows<{
      language: string;
      contactConfigured: number;
      preferredContact: string;
    }>(
      tx,
      "SELECT COALESCE(l.language,'en') AS language,COALESCE(c.contact_label IS NOT NULL,FALSE) AS contactConfigured,COALESCE(c.preferred_contact,'in_app') AS preferredContact FROM users u LEFT JOIN demo_ui_preferences l ON l.user_id=u.id LEFT JOIN demo_patient_contact_preferences c ON c.patient_id=u.id WHERE u.id=?",
      [u.id],
    );
    const [summary] = await rows<Record<string, number>>(
      tx,
      "SELECT (SELECT COUNT(*) FROM appointments WHERE patient_id=?) AS appointments,(SELECT COUNT(*) FROM health_measurements WHERE patient_id=?) AS measurements,(SELECT COUNT(*) FROM medication_reminders WHERE patient_id=?) AS reminders,(SELECT COUNT(*) FROM favorite_doctors WHERE patient_id=?)+(SELECT COUNT(*) FROM favorite_hospitals WHERE patient_id=?) AS favorites,(SELECT COUNT(*) FROM support_tickets WHERE user_id=?) AS inquiries",
      [u.id, u.id, u.id, u.id, u.id, u.id],
    );
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'export_summary','demo_self_account',?)",
      [u.id, String(u.id)],
    );
    return { preferences: p, summary };
  });
  const doc = await PDFDocument.create(),
    page = doc.addPage([595, 842]),
    font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle("MediSync synthetic owner account summary");
  doc.setCreator("MediSync educational demonstration");
  const teal = rgb(0.06, 0.46, 0.43),
    ink = rgb(0.06, 0.09, 0.16);
  let y = 780;
  const line = (label: string, value: string) => {
    page.drawText(label, { x: 48, y, size: 11, font: bold, color: ink });
    page.drawText(value, { x: 275, y, size: 11, font, color: ink });
    y -= 30;
  };
  page.drawText("MediSync", { x: 48, y, size: 25, font: bold, color: teal });
  y -= 34;
  page.drawText("Private synthetic owner account summary", {
    x: 48,
    y,
    size: 16,
    font: bold,
    color: ink,
  });
  y -= 28;
  page.drawText(
    "Educational demonstration only - not a medical record or official ID.",
    { x: 48, y, size: 10, font, color: ink },
  );
  y -= 40;
  line(
    "Generated UTC",
    new Date().toISOString().slice(0, 19).replace("T", " ") + " UTC",
  );
  line("Account role", "Synthetic patient");
  line(
    "Interface language",
    String(snapshot.preferences?.language ?? "en").toUpperCase(),
  );
  line(
    "Fictional contact configured",
    snapshot.preferences?.contactConfigured ? "Yes" : "No",
  );
  line(
    "Preferred contact",
    snapshot.preferences?.preferredContact === "email_placeholder"
      ? "Email placeholder - not sent"
      : "In-app only",
  );
  for (const [label, key] of [
    ["Appointment records", "appointments"],
    ["Patient-entered reading records", "measurements"],
    ["Reminder records", "reminders"],
    ["Saved providers", "favorites"],
    ["Support inquiries", "inquiries"],
  ] as const)
    line(label, String(Number(snapshot.summary?.[key] ?? 0)));
  y -= 8;
  page.drawText(
    "No names, contact addresses, diagnoses, notes, tokens, or actual",
    { x: 48, y, size: 10, font, color: ink },
  );
  y -= 16;
  page.drawText(
    "medical values are included. Counts are not clinical assessments.",
    { x: 48, y, size: 10, font, color: ink },
  );
  const pdf = Buffer.from(await doc.save());
  res.set("Cache-Control", "no-store");
  res.set(
    "Content-Disposition",
    'attachment; filename="medisync-demo-account-summary.pdf"',
  );
  res.type("application/pdf").send(pdf);
});

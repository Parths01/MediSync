import { Router } from "express";
import { z } from "zod";
import { trainingPin } from "./training-pin.js";
import { config } from "../config/config.js";
import { current, requireAuth, type AuthRequest } from "../accounts/auth.js";
import { execute, rows, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
const cityOptions = [
  { city: "Pune", state: "Maharashtra", pinPrefix: "411" },
  { city: "Mumbai", state: "Maharashtra", pinPrefix: "400" },
  { city: "Nagpur", state: "Maharashtra", pinPrefix: "440" },
  { city: "Ahmedabad", state: "Gujarat", pinPrefix: "380" },
  { city: "Surat", state: "Gujarat", pinPrefix: "395" },
  { city: "Delhi", state: "Delhi", pinPrefix: "110" },
  { city: "Bengaluru", state: "Karnataka", pinPrefix: "560" },
  { city: "Hyderabad", state: "Telangana", pinPrefix: "500" },
  { city: "Chennai", state: "Tamil Nadu", pinPrefix: "600" },
  { city: "Kolkata", state: "West Bengal", pinPrefix: "700" },
] as const;
const body = z
  .object({
    timezone: z.enum(["Asia/Kolkata", "UTC"]),
    textScale: z.enum(["standard", "large"]),
    reducedMotion: z.boolean(),
    highContrast: z.boolean(),
    address: z
      .object({
        city: z.string().min(1).max(32),
        state: z.string().min(1).max(32),
        pin: trainingPin,
      })
      .strict()
      .nullable(),
    preferredLanguage: z.enum(["en", "hi", "mr", "gu"]),
  })
  .strict()
  .refine(
    (b) =>
      !b.address ||
      cityOptions.some(
        (c) =>
          c.city === b.address?.city &&
          c.state === b.address.state &&
          b.address.pin.startsWith(c.pinPrefix),
      ),
    "Choose a listed city/state and matching six-digit training PIN format",
  );
export const demoPatientPreferences = Router();
demoPatientPreferences.use(requireAuth);
function owner(req: AuthRequest) {
  const u = current(req, "patient");
  if (!u.isDemo || config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA)
    fail(403, "Synthetic patient workspace required");
  return u;
}
async function lock(tx: Sql, uid: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE FOR UPDATE",
        [uid],
      )
    ).length
  )
    fail(403, "Synthetic account inactive");
}
async function view(tx: Sql, uid: number) {
  const [p] = await rows<{
    timezone: "Asia/Kolkata" | "UTC";
    textScale: "standard" | "large";
    reducedMotion: number;
    highContrast: number;
    city: string | null;
    state: string | null;
    pin: string | null;
  }>(
    tx,
    "SELECT timezone,text_scale AS textScale,reduced_motion AS reducedMotion,high_contrast AS highContrast,address_city AS city,address_state AS state,address_pin AS pin FROM demo_patient_preferences WHERE patient_id=?",
    [uid],
  );
  const [l] = await rows<{ language: string }>(
    tx,
    "SELECT language FROM demo_ui_preferences WHERE user_id=?",
    [uid],
  );
  const [legacy] = await rows<{ language: string }>(
    tx,
    "SELECT preferred_language AS language FROM patient_profiles WHERE user_id=?",
    [uid],
  );
  const language = l?.language ?? legacy?.language ?? "en";
  return {
    timezone: p?.timezone ?? "Asia/Kolkata",
    textScale: p?.textScale ?? "standard",
    reducedMotion: Boolean(p?.reducedMotion),
    highContrast: Boolean(p?.highContrast),
    address:
      p?.city && p.state && p.pin
        ? { city: p.city, state: p.state, pin: p.pin }
        : null,
    preferredLanguage: ["en", "hi", "mr", "gu"].includes(language)
      ? language
      : "en",
    cityOptions,
  };
}
demoPatientPreferences.get("/", async (req, res) => {
  const u = owner(req);
  send(
    res,
    await transaction(async (tx) => {
      await lock(tx, u.id);
      return view(tx, u.id);
    }),
  );
});
demoPatientPreferences.patch("/", async (req, res) => {
  const u = owner(req),
    b = body.parse(req.body);
  const answer = await transaction(async (tx) => {
    await lock(tx, u.id);
    await execute(
      tx,
      "INSERT INTO demo_patient_preferences(patient_id,timezone,text_scale,reduced_motion,high_contrast,address_city,address_state,address_pin) VALUES(?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE timezone=VALUES(timezone),text_scale=VALUES(text_scale),reduced_motion=VALUES(reduced_motion),high_contrast=VALUES(high_contrast),address_city=VALUES(address_city),address_state=VALUES(address_state),address_pin=VALUES(address_pin)",
      [
        u.id,
        b.timezone,
        b.textScale,
        b.reducedMotion,
        b.highContrast,
        b.address?.city ?? null,
        b.address?.state ?? null,
        b.address?.pin ?? null,
      ],
    );
    await execute(
      tx,
      "INSERT INTO demo_ui_preferences(user_id,language) VALUES(?,?) ON DUPLICATE KEY UPDATE language=VALUES(language)",
      [u.id, b.preferredLanguage],
    );
    await execute(
      tx,
      "INSERT INTO patient_profiles(user_id,preferred_language) VALUES(?,?) ON DUPLICATE KEY UPDATE preferred_language=VALUES(preferred_language)",
      [u.id, b.preferredLanguage],
    );
    return view(tx, u.id);
  });
  send(
    res,
    answer,
    "Fictional preference saved; scheduling remains India Standard Time",
  );
});

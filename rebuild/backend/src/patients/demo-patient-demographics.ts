import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type AuthRequest } from "../accounts/auth.js";
import { rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { demoPatientIdentity } from "./demo-patient-identity.js";
export const demoPatientDemographics = Router();
demoPatientDemographics.use(requireAuth);
demoPatientDemographics.use("/identity", demoPatientIdentity);
const fields = z
  .object({
    avatar: z.enum(["sun", "moon", "leaf", "wave"]).nullable(),
    trainingDob: z.enum(["1990-01-15", "2000-06-15", "2005-09-15"]).nullable(),
    gender: z
      .enum(["woman", "man", "non_binary", "prefer_not_to_say"])
      .nullable(),
    bloodGroup: z
      .enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])
      .nullable(),
    heightCm: z.number().int().min(140).max(200).multipleOf(5).nullable(),
    weightKg: z.number().int().min(40).max(120).multipleOf(5).nullable(),
    allergyLabel: z
      .enum(["TRAINING_ALLERGY_A", "TRAINING_ALLERGY_B"])
      .nullable(),
    conditionLabel: z
      .enum(["TRAINING_CONDITION_A", "TRAINING_CONDITION_B"])
      .nullable(),
    historyLabel: z
      .enum(["TRAINING_HISTORY_A", "TRAINING_HISTORY_B"])
      .nullable(),
  })
  .strict();
const input = fields.extend({ confirmedTraining: z.literal(true) }).strict();
type Profile = z.infer<typeof fields> & { updatedAt: string | null };
const empty: Profile = {
  avatar: null,
  trainingDob: null,
  gender: null,
  bloodGroup: null,
  heightCm: null,
  weightKg: null,
  allergyLabel: null,
  conditionLabel: null,
  historyLabel: null,
  updatedAt: null,
};
const notice =
  "Fixed fictional demographic training presets only. Do not enter or interpret actual identity, birth date, clinical blood group, body measurements, allergies, diagnoses or medical history. Linked fields are existing private workspace summaries, not real services.";
function actor(req: AuthRequest) {
  const u = current(req, "patient");
  if (!u.isDemo || !config.ENABLE_DEMO_DATA || config.NODE_ENV === "production")
    fail(403, "Synthetic demographic workspace only");
  return u;
}
async function lock(tx: Sql, uid: number, write: boolean) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE" +
          (write ? " FOR UPDATE" : " FOR SHARE"),
        [uid],
      )
    ).length
  )
    fail(403, "Active synthetic owner required");
}
type Linked = {
  emailVerified: number;
  language: string;
  timezone: string;
  textScale: string;
  reducedMotion: number;
  highContrast: number;
  addressConfigured: number;
  contactConfigured: number;
  preferredContact: string;
  trackingInsuranceCount: number;
};
async function view(tx: Sql, uid: number) {
  const [r] = await rows<Profile>(
    tx,
    "SELECT avatar,DATE_FORMAT(training_dob,'%Y-%m-%d') AS trainingDob,gender,blood_group AS bloodGroup,height_cm AS heightCm,weight_kg AS weightKg,allergy_label AS allergyLabel,condition_label AS conditionLabel,history_label AS historyLabel,CONCAT(DATE_FORMAT(updated_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS updatedAt FROM demo_patient_demographics WHERE patient_id=?",
    [uid],
  );
  const profile = r
    ? {
        ...r,
        heightCm: r.heightCm === null ? null : Number(r.heightCm),
        weightKg: r.weightKg === null ? null : Number(r.weightKg),
      }
    : { ...empty };
  const [x] = await rows<Linked>(
    tx,
    "SELECT u.email_verified_at IS NOT NULL AS emailVerified,COALESCE(l.language,p.preferred_language,'en') AS language,COALESCE(d.timezone,'Asia/Kolkata') AS timezone,COALESCE(d.text_scale,'standard') AS textScale,COALESCE(d.reduced_motion,FALSE) AS reducedMotion,COALESCE(d.high_contrast,FALSE) AS highContrast,(d.address_city IS NOT NULL AND d.address_state IS NOT NULL AND d.address_pin IS NOT NULL) AS addressConfigured,(c.contact_label IS NOT NULL AND c.relationship IS NOT NULL AND c.contact_email IS NOT NULL) AS contactConfigured,COALESCE(c.preferred_contact,'in_app') AS preferredContact,(SELECT COUNT(*) FROM demo_insurance_policies i JOIN organizations o ON o.id=i.insurer_id AND o.is_demo=TRUE AND o.type='insurer' WHERE i.patient_id=u.id AND i.status='TRACKING') AS trackingInsuranceCount FROM users u LEFT JOIN demo_ui_preferences l ON l.user_id=u.id LEFT JOIN patient_profiles p ON p.user_id=u.id LEFT JOIN demo_patient_preferences d ON d.patient_id=u.id LEFT JOIN demo_patient_contact_preferences c ON c.patient_id=u.id WHERE u.id=?",
    [uid],
  );
  if (!x) fail(503, "Own synthetic profile unavailable");
  const linked = {
    emailVerified: Boolean(x.emailVerified),
    language: ["en", "hi", "mr", "gu"].includes(x.language) ? x.language : "en",
    timezone: x.timezone,
    textScale: x.textScale,
    reducedMotion: Boolean(x.reducedMotion),
    highContrast: Boolean(x.highContrast),
    addressConfigured: Boolean(x.addressConfigured),
    contactConfigured: Boolean(x.contactConfigured),
    preferredContact: x.preferredContact,
    trackingInsuranceCount: Number(x.trackingInsuranceCount),
  };
  return { profile, linked, notice };
}
demoPatientDemographics.get("/", async (req, res) => {
  const u = actor(req);
  z.object({}).strict().parse(req.query);
  send(
    res,
    await transaction(async (tx) => {
      await lock(tx, u.id, false);
      return view(tx, u.id);
    }),
  );
});
demoPatientDemographics.patch("/", async (req, res) => {
  const u = actor(req),
    b = input.parse(req.body);
  const result = await transaction(async (tx) => {
    await lock(tx, u.id, true);
    await execute(
      tx,
      "INSERT INTO demo_patient_demographics(patient_id,avatar,training_dob,gender,blood_group,height_cm,weight_kg,allergy_label,condition_label,history_label) VALUES(?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE avatar=VALUES(avatar),training_dob=VALUES(training_dob),gender=VALUES(gender),blood_group=VALUES(blood_group),height_cm=VALUES(height_cm),weight_kg=VALUES(weight_kg),allergy_label=VALUES(allergy_label),condition_label=VALUES(condition_label),history_label=VALUES(history_label)",
      [
        u.id,
        b.avatar,
        b.trainingDob,
        b.gender,
        b.bloodGroup,
        b.heightCm,
        b.weightKg,
        b.allergyLabel,
        b.conditionLabel,
        b.historyLabel,
      ],
    );
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'update','demo_patient_demographics',?)",
      [u.id, String(u.id)],
    );
    return view(tx, u.id);
  });
  send(
    res,
    result,
    "Own fictional demographic training settings saved; linked preferences unchanged",
  );
});

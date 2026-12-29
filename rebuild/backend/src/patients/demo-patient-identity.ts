import { z } from "zod";
import { config } from "../config/config.js";
import { current, type AuthRequest } from "../accounts/auth.js";
import { rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { Router } from "express";
import {
  portraitInput,
  portraitImage,
  recipeSchema,
  type Recipe,
} from "./demo-patient-portrait.js";

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s + "T00:00:00Z");
    return (
      Number.isFinite(d.valueOf()) &&
      d.toISOString().slice(0, 10) === s &&
      s >= "1900-01-01" &&
      s <= new Date().toISOString().slice(0, 10)
    );
  }, "Choose a valid fictional date");
const fields = z
  .object({
    alias: z
      .string()
      .regex(/^Demo Patient [A-Z0-9]{1,12}$/)
      .nullable(),
    birthDate: date.nullable(),
    phone: z
      .string()
      .regex(/^DEMO-000-[0-9]{4}$/)
      .nullable(),
    portrait: z.enum(["coral", "ocean", "forest"]).nullable(),
    historyEvent: z
      .enum(["TRAINING_VISIT", "TRAINING_PROCEDURE", "TRAINING_REVIEW"])
      .nullable(),
    historyDate: date.nullable(),
  })
  .strict();
const input = fields
  .extend({ confirmedTraining: z.literal(true) })
  .strict()
  .superRefine((p, ctx) => {
    if ((p.historyEvent === null) !== (p.historyDate === null))
      ctx.addIssue({
        code: "custom",
        path: ["historyDate"],
        message: "Select both fictional event and date or neither",
      });
    if (p.birthDate && p.historyDate && p.historyDate < p.birthDate)
      ctx.addIssue({
        code: "custom",
        path: ["historyDate"],
        message: "History date cannot precede the fictional birth date",
      });
  });
type Profile = z.infer<typeof fields> & { updatedAt: string | null };
const empty: Profile = {
  alias: null,
  birthDate: null,
  phone: null,
  portrait: null,
  historyEvent: null,
  historyDate: null,
  updatedAt: null,
};
const router = Router();
function actor(req: AuthRequest) {
  const u = current(req, "patient");
  if (!u.isDemo || !config.ENABLE_DEMO_DATA || config.NODE_ENV === "production")
    fail(403, "Synthetic profile workspace only");
  return u;
}
async function lock(tx: Sql, id: number, write: boolean) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE" +
          (write ? " FOR UPDATE" : " FOR SHARE"),
        [id],
      )
    ).length
  )
    fail(403, "Active synthetic owner required");
}
async function view(tx: Sql, id: number) {
  const [profile] = await rows<Profile>(
    tx,
    "SELECT fictional_alias AS alias,DATE_FORMAT(fictional_birth_date,'%Y-%m-%d') AS birthDate,fictional_phone AS phone,portrait,history_event AS historyEvent,DATE_FORMAT(history_date,'%Y-%m-%d') AS historyDate,CONCAT(DATE_FORMAT(updated_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS updatedAt FROM demo_patient_identity WHERE patient_id=?",
    [id],
  );
  return profile ?? empty;
}
router.get("/", async (req, res) => {
  const u = actor(req);
  z.object({}).strict().parse(req.query);
  res.set("Cache-Control", "no-store");
  send(
    res,
    await transaction(async (tx) => {
      await lock(tx, u.id, false);
      return view(tx, u.id);
    }),
  );
});
router.patch("/", async (req, res) => {
  const u = actor(req),
    p = input.parse(req.body);
  z.object({}).strict().parse(req.query);
  res.set("Cache-Control", "no-store");
  send(
    res,
    await transaction(async (tx) => {
      await lock(tx, u.id, true);
      await execute(
        tx,
        "INSERT INTO demo_patient_identity(patient_id,fictional_alias,fictional_birth_date,fictional_phone,portrait,history_event,history_date) VALUES(?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE fictional_alias=VALUES(fictional_alias),fictional_birth_date=VALUES(fictional_birth_date),fictional_phone=VALUES(fictional_phone),portrait=VALUES(portrait),history_event=VALUES(history_event),history_date=VALUES(history_date)",
        [
          u.id,
          p.alias,
          p.birthDate,
          p.phone,
          p.portrait,
          p.historyEvent,
          p.historyDate,
        ],
      );
      await execute(
        tx,
        "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'update','demo_patient_identity',?)",
        [u.id, String(u.id)],
      );
      return view(tx, u.id);
    }),
    "Synthetic profile saved",
  );
});
async function viewPortrait(tx: Sql, id: number) {
  const [row] = await rows<{
    theme: Recipe["theme"] | null;
    style: Recipe["style"] | null;
    accent: Recipe["accent"] | null;
  }>(
    tx,
    "SELECT portrait_theme AS theme,portrait_style AS style,portrait_accent AS accent FROM demo_patient_identity WHERE patient_id=?",
    [id],
  );
  const recipe = row?.theme ? recipeSchema.parse(row) : null;
  return { recipe, imageDataUri: recipe ? portraitImage(recipe) : null };
}
router.get("/portrait", async (req, res) => {
  const u = actor(req);
  z.object({}).strict().parse(req.query);
  res.set("Cache-Control", "no-store");
  send(
    res,
    await transaction(async (tx) => {
      await lock(tx, u.id, false);
      return viewPortrait(tx, u.id);
    }),
  );
});
router.patch("/portrait", async (req, res) => {
  const u = actor(req);
  const { recipe } = portraitInput.parse(req.body);
  z.object({}).strict().parse(req.query);
  res.set("Cache-Control", "no-store");
  send(
    res,
    await transaction(async (tx) => {
      await lock(tx, u.id, true);
      await execute(
        tx,
        "INSERT INTO demo_patient_identity(patient_id,portrait_theme,portrait_style,portrait_accent) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE portrait_theme=VALUES(portrait_theme),portrait_style=VALUES(portrait_style),portrait_accent=VALUES(portrait_accent)",
        [
          u.id,
          recipe?.theme ?? null,
          recipe?.style ?? null,
          recipe?.accent ?? null,
        ],
      );
      await execute(
        tx,
        "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'update','demo_patient_portrait',?)",
        [u.id, String(u.id)],
      );
      return viewPortrait(tx, u.id);
    }),
    "Synthetic portrait saved",
  );
});
export const demoPatientIdentity = router;

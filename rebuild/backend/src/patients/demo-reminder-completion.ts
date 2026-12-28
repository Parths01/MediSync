import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { transaction, rows, execute, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { date, id } from "../http/validation.js";
import { todayIST } from "./patient-extended.js";

export const demoReminderCompletion = Router();
demoReminderCompletion.use(requireAuth);
const importInput = z
  .object({
    draftId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    expectedRevision: z.number().int().min(1).max(100),
    reminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    startDate: date,
    confirmedTraining: z.literal(true),
    copyFictionalInstructions: z.boolean().default(false),
  })
  .strict();
export const safeTrainingItem = "Demo training item A";
export const safeTrainingInstructions =
  "Demo workflow instruction: record one fictional completion event in MediSync. No medication, dose, treatment or timing.";
function safeTemplate(item: string, instructions: string) {
  return item === safeTrainingItem && instructions === safeTrainingInstructions;
}
const expiryInput = z.object({ expiryDate: date.nullable() }).strict();
function demo(u: User) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic reminder exercise only");
}
async function active(tx: Sql, u: User, write = false) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_active=TRUE AND is_demo=TRUE" +
          (write ? " FOR UPDATE" : " FOR SHARE"),
        [u.id],
      )
    ).length
  )
    fail(403, "Demo patient unavailable");
}
async function audit(
  tx: Sql,
  u: User,
  action: string,
  resource: string,
  rid: number,
) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,?,?)",
    [u.id, action, resource, String(rid)],
  );
}
type Reminder = {
  id: number;
  medicineName: string;
  enabled: number;
  expiryDate: string | null;
  draftId: number | null;
  revision: number | null;
  copiedItem: string | null;
  copiedInstructions: string | null;
};
const reminderSelect =
  "SELECT r.id,r.medicine_name AS medicineName,r.enabled,DATE_FORMAT(e.expiry_date,'%Y-%m-%d') AS expiryDate,i.source_draft_id AS draftId,i.source_revision AS revision,c.source_item AS copiedItem,c.source_instructions AS copiedInstructions FROM medication_reminders r LEFT JOIN demo_reminder_expiry e ON e.reminder_id=r.id LEFT JOIN demo_reminder_imports i ON i.reminder_id=r.id LEFT JOIN demo_reminder_instruction_copies c ON c.reminder_id=r.id";
function view(r: Reminder) {
  const expiry = r.expiryDate,
    today = todayIST(),
    soon = todayIST(Date.now() + 30 * 86400000);
  return {
    id: Number(r.id),
    medicineName: r.medicineName,
    enabled: Boolean(r.enabled),
    expiryDate: expiry,
    expiryState:
      expiry === null
        ? "UNKNOWN"
        : expiry < today
          ? "EXPIRED"
          : expiry <= soon
            ? "EXPIRING_SOON"
            : "CURRENT",
    copiedFictionalInstructions:
      r.copiedItem === null
        ? null
        : { demoItem: r.copiedItem, instructions: r.copiedInstructions },
    importSource:
      r.draftId === null
        ? null
        : { draftId: Number(r.draftId), revision: Number(r.revision) },
  };
}
const draftFrom =
  " FROM prescription_demo_drafts d JOIN appointments a ON a.id=d.appointment_id JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors p ON p.id=sl.doctor_id AND p.user_id=d.author_id AND p.is_demo=TRUE JOIN users provider ON provider.id=p.user_id AND provider.is_demo=TRUE AND provider.is_active=TRUE AND provider.role='doctor' WHERE a.patient_id=? AND a.status IN ('IN_PROGRESS','COMPLETED') AND d.is_demo=TRUE AND d.status='SHARED'";
demoReminderCompletion.get("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  z.object({}).strict().parse(req.query);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const reminders = await rows<Reminder>(
      tx,
      reminderSelect + " WHERE r.patient_id=? ORDER BY r.id DESC LIMIT 100",
      [u.id],
    );
    const drafts = await rows<{
      draftId: number;
      appointmentId: number;
      label: string;
      demoItem: string;
      instructions: string;
      revision: number;
    }>(
      tx,
      "SELECT d.id AS draftId,d.appointment_id AS appointmentId,d.label,d.demo_item AS demoItem,d.instructions,COALESCE((SELECT MAX(v.revision) FROM demo_prescription_revisions v WHERE v.draft_id=d.id),1) AS revision" +
        draftFrom +
        " ORDER BY d.id DESC LIMIT 100",
      [u.id],
    );
    const sharedDrafts = [];
    for (const d of drafts) {
      const [i] = await rows<{ reminderId: number }>(
        tx,
        "SELECT i.reminder_id AS reminderId FROM demo_reminder_imports i JOIN medication_reminders r ON r.id=i.reminder_id AND r.patient_id=? WHERE i.source_draft_id=? AND i.source_revision=?",
        [u.id, d.draftId, d.revision],
      );
      sharedDrafts.push({
        draftId: Number(d.draftId),
        appointmentId: Number(d.appointmentId),
        label: d.label,
        revision: Number(d.revision),
        safeInstructionCopy: safeTemplate(d.demoItem, d.instructions)
          ? { demoItem: d.demoItem, instructions: d.instructions }
          : null,
        importedReminderId: i ? Number(i.reminderId) : null,
      });
    }
    return { reminders: reminders.map(view), sharedDrafts };
  });
  send(res, data);
});
demoReminderCompletion.patch("/reminders/:id/expiry", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const rid = id.parse(req.params.id),
    b = expiryInput.parse(req.body);
  if (
    b.expiryDate !== null &&
    (b.expiryDate < "1900-01-01" || b.expiryDate > "2100-12-31")
  )
    fail(400, "Choose a fictional expiry date in range");
  const data = await transaction(async (tx) => {
    await active(tx, u, true);
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM medication_reminders WHERE id=? AND patient_id=? FOR UPDATE",
          [rid, u.id],
        )
      ).length
    )
      fail(404, "Own synthetic reminder unavailable");
    await execute(
      tx,
      "INSERT INTO demo_reminder_expiry(reminder_id,expiry_date) VALUES(?,?) ON DUPLICATE KEY UPDATE expiry_date=VALUES(expiry_date)",
      [rid, b.expiryDate],
    );
    await audit(tx, u, "update_expiry", "demo_reminder_expiry", rid);
    const [r] = await rows<Reminder>(
      tx,
      reminderSelect + " WHERE r.id=? AND r.patient_id=?",
      [rid, u.id],
    );
    if (!r) fail(404, "Own synthetic reminder unavailable");
    return view(r);
  });
  send(res, data, "Fictional expiry metadata saved; no medication advice");
});
demoReminderCompletion.post("/import", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const b = importInput.parse(req.body);
  const result = await transaction(async (tx) => {
    await active(tx, u, true);
    const [draft] = await rows<{
      id: number;
      demoItem: string;
      instructions: string;
    }>(
      tx,
      "SELECT d.id,d.demo_item AS demoItem,d.instructions" +
        draftFrom +
        " AND d.id=? FOR UPDATE",
      [u.id, b.draftId],
    );
    if (!draft)
      fail(404, "Own shared synthetic prescription draft unavailable");
    const [latest] = await rows<{ revision: number }>(
      tx,
      "SELECT revision FROM demo_prescription_revisions WHERE draft_id=? ORDER BY revision DESC LIMIT 1 FOR SHARE",
      [b.draftId],
    );
    const revision = Number(latest?.revision ?? 1);
    if (revision !== b.expectedRevision)
      fail(409, "Synthetic draft revision changed");
    if (
      b.copyFictionalInstructions &&
      !safeTemplate(draft.demoItem, draft.instructions)
    )
      fail(
        400,
        "This exact shared draft does not contain the allowed nonclinical training instruction template",
      );
    const [existing] = await rows<{
      reminderId: number;
      enabled: number;
      copiedItem: string | null;
    }>(
      tx,
      "SELECT i.reminder_id AS reminderId,r.enabled,c.source_item AS copiedItem FROM demo_reminder_imports i JOIN medication_reminders r ON r.id=i.reminder_id AND r.patient_id=? LEFT JOIN demo_reminder_instruction_copies c ON c.reminder_id=i.reminder_id WHERE i.source_draft_id=? AND i.source_revision=? FOR UPDATE",
      [u.id, b.draftId, revision],
    );
    if (existing) {
      if (Boolean(existing.copiedItem) !== b.copyFictionalInstructions)
        fail(409, "This revision was already imported using a different mode");
      return {
        existing: true,
        data: {
          reminderId: Number(existing.reminderId),
          draftId: b.draftId,
          revision,
          enabled: Boolean(existing.enabled),
          copiedFictionalInstructions: Boolean(existing.copiedItem),
        },
      };
    }
    if (
      b.startDate < todayIST() ||
      b.startDate > todayIST(Date.now() + 90 * 86400000)
    )
      fail(400, "Choose a fictional start date within the next 90 days");
    // Copy only the exact allowlisted nonclinical training text after explicit
    // patient opt-in, never infer actual medicine/dose/frequency/timing.
    const r = await execute(
      tx,
      "INSERT INTO medication_reminders(patient_id,medicine_name,dose_text,instructions,reminder_time,start_date,end_date,enabled) VALUES(?,?,'Demo only; no dose recorded',?,?,?,NULL,FALSE)",
      [
        u.id,
        b.copyFictionalInstructions ? draft.demoItem : "Demo imported reminder",
        b.copyFictionalInstructions
          ? draft.instructions
          : "Fictional reminder exercise; no medication or frequency recommendation.",
        b.reminderTime + ":00",
        b.startDate,
      ],
    );
    await execute(
      tx,
      "INSERT INTO demo_reminder_imports(reminder_id,source_draft_id,source_revision) VALUES(?,?,?)",
      [r.insertId, b.draftId, revision],
    );
    if (b.copyFictionalInstructions)
      await execute(
        tx,
        "INSERT INTO demo_reminder_instruction_copies(reminder_id,source_item,source_instructions) VALUES(?,?,?)",
        [r.insertId, draft.demoItem, draft.instructions],
      );
    await audit(tx, u, "import", "demo_reminder_import", r.insertId);
    return {
      existing: false,
      data: {
        reminderId: r.insertId,
        draftId: b.draftId,
        revision,
        enabled: false,
        copiedFictionalInstructions: b.copyFictionalInstructions,
      },
    };
  });
  send(
    res,
    result.data,
    "Synthetic draft origin retained; disabled fictional reminder only",
    result.existing ? 200 : 201,
  );
});

import { Router } from "express";
import { z } from "zod";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { current, requireAuth, type AuthRequest, type User } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { transaction, rows, execute, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id, text } from "../http/validation.js";
export const demoDraftHistory = Router();
demoDraftHistory.use(requireAuth);
const kinds = z.enum(["consultation", "prescription"]);
type Kind = z.infer<typeof kinds>;
const defs = {
  consultation: {
    table: "consultation_demo_notes",
    history: "demo_consultation_revisions",
    label: "title",
    body: "summary",
    item: "NULL",
  },
  prescription: {
    table: "prescription_demo_drafts",
    history: "demo_prescription_revisions",
    label: "label",
    body: "instructions",
    item: "demo_item",
  },
} as const;
function actor(req: AuthRequest) {
  const u = current(req, "patient", "doctor");
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Synthetic draft history only");
  return u;
}
const stamp = (s: string) =>
  `CONCAT(DATE_FORMAT(${s},'%Y-%m-%dT%H:%i:%s'),'Z')`;
type Draft = {
  id: number;
  status: "DRAFT" | "SHARED";
  appointmentStatus: string;
  label: string;
  text: string;
  demoItem: string | null;
  createdAt: string;
};
async function load(
  tx: Sql,
  u: User,
  kind: Kind,
  aid: number,
  did: number,
  write = false,
) {
  const d = defs[kind];
  const [row] = await rows<Draft>(
    tx,
    `SELECT r.id,r.status,a.status AS appointmentStatus,r.${d.label} AS label,r.${d.body} AS text,${kind === "prescription" ? "r.demo_item" : "NULL"} AS demoItem,${stamp("r.created_at")} AS createdAt FROM ${d.table} r JOIN appointments a ON a.id=r.appointment_id JOIN appointment_slots sl ON sl.id=a.slot_id JOIN doctors doc ON doc.id=sl.doctor_id JOIN users p ON p.id=a.patient_id JOIN users dr ON dr.id=doc.user_id WHERE r.id=? AND a.id=? AND r.is_demo=TRUE AND doc.is_demo=TRUE AND p.is_demo=TRUE AND dr.is_demo=TRUE AND p.is_active=TRUE AND dr.is_active=TRUE AND ${u.role === "patient" ? "a.patient_id=? AND r.status='SHARED'" : "doc.user_id=? AND r.author_id=doc.user_id"} ${write ? "FOR UPDATE" : "FOR SHARE"}`,
    [did, aid, u.id],
  );
  if (!row) fail(404, "Synthetic draft not found");
  return row;
}
async function history(tx: Sql, kind: Kind, r: Draft) {
  const d = defs[kind];
  const versions = await rows<{
    revision: number;
    label: string;
    text: string;
    demoItem: string | null;
    createdAt: string;
  }>(
    tx,
    `SELECT revision,label,body AS text,${d.item} AS demoItem,${stamp("created_at")} AS createdAt FROM ${d.history} WHERE draft_id=? ORDER BY revision DESC`,
    [r.id],
  );
  return versions.length
    ? versions
    : [
        {
          revision: 1,
          label: r.label,
          text: r.text,
          demoItem: r.demoItem,
          createdAt: r.createdAt,
        },
      ];
}
function params(req: AuthRequest) {
  return {
    kind: kinds.parse(req.params.kind),
    aid: id.parse(req.params.appointmentId),
    did: id.parse(req.params.draftId),
  };
}
async function read(req: AuthRequest) {
  const u = actor(req),
    p = params(req);
  return transaction(async (tx) => {
    const row = await load(tx, u, p.kind, p.aid, p.did),
      versions = await history(tx, p.kind, row);
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'read','demo_draft_history',?)",
      [u.id, String(row.id)],
    );
    return {
      currentRevision: Number(versions[0]!.revision),
      status: row.status,
      versions: u.role === "patient" ? versions.slice(0, 1) : versions,
    };
  });
}
demoDraftHistory.get("/:kind/:appointmentId/:draftId", async (req, res) =>
  send(res, await read(req)),
);
demoDraftHistory.patch("/:kind/:appointmentId/:draftId", async (req, res) => {
  const u = actor(req),
    p = params(req);
  if (u.role !== "doctor") fail(403, "Author only");
  const schema = z
    .object({
      expectedRevision: z.number().int().min(1).max(99),
      label: z
        .string()
        .trim()
        .min(5)
        .max(160)
        .regex(/^demo\b/i),
      text:
        p.kind === "consultation"
          ? text(2000)
          : z
              .string()
              .trim()
              .min(5)
              .max(1000)
              .regex(/^demo\b/i),
      demoItem:
        p.kind === "prescription"
          ? z
              .string()
              .trim()
              .min(5)
              .max(160)
              .regex(/^demo\b/i)
          : z.never().optional(),
    })
    .strict();
  const b = schema.parse(req.body);
  const result = await transaction(async (tx) => {
    const r = await load(tx, u, p.kind, p.aid, p.did, true);
    if (
      r.status !== "DRAFT" ||
      !["IN_PROGRESS", "COMPLETED"].includes(r.appointmentStatus)
    )
      fail(409, "Only an eligible unshared draft can be amended");
    const vs = await history(tx, p.kind, r),
      rev = Number(vs[0]!.revision);
    if (rev !== b.expectedRevision || rev >= 100)
      fail(409, "Draft revision changed or limit reached");
    const d = defs[p.kind];
    if (rev === 1) {
      await execute(
        tx,
        `INSERT INTO ${d.history}(draft_id,revision,label,body${p.kind === "prescription" ? ",demo_item" : ""},created_at) VALUES(?,?,?,?${p.kind === "prescription" ? ",?" : ""},?)`,
        [
          r.id,
          1,
          r.label,
          r.text,
          ...(p.kind === "prescription" ? [r.demoItem] : []),
          r.createdAt.replace("T", " ").replace("Z", ""),
        ],
      );
    }
    await execute(
      tx,
      `INSERT INTO ${d.history}(draft_id,revision,label,body${p.kind === "prescription" ? ",demo_item" : ""}) VALUES(?,?,?,?${p.kind === "prescription" ? ",?" : ""})`,
      [
        r.id,
        rev + 1,
        b.label,
        b.text,
        ...(p.kind === "prescription" ? [b.demoItem] : []),
      ],
    );
    await execute(
      tx,
      `UPDATE ${d.table} SET ${d.label}=?,${d.body}=?${p.kind === "prescription" ? ",demo_item=?" : ""} WHERE id=?`,
      [
        b.label,
        b.text,
        ...(p.kind === "prescription" ? [b.demoItem] : []),
        r.id,
      ],
    );
    await execute(
      tx,
      "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,'amend','demo_draft_history',?)",
      [u.id, String(r.id)],
    );
    const updated = await load(tx, u, p.kind, p.aid, p.did);
    return {
      currentRevision: rev + 1,
      status: updated.status,
      versions: await history(tx, p.kind, updated),
    };
  });
  send(res, result, "Synthetic draft amended; not clinical documentation");
});
demoDraftHistory.get(
  "/:kind/:appointmentId/:draftId/statement.pdf",
  async (req, res) => {
    const p = params(req),
      r = await read(req);
    const doc = await PDFDocument.create(),
      page = doc.addPage([595, 420]),
      font = await doc.embedFont(StandardFonts.Helvetica),
      bold = await doc.embedFont(StandardFonts.HelveticaBold);
    page.drawText("MediSync educational draft metadata", {
      x: 35,
      y: 360,
      size: 21,
      font: bold,
    });
    const lines = [
      `Synthetic ${p.kind} draft only`,
      `Revision: ${r.currentRevision}`,
      `State: ${r.status}`,
      `Recorded UTC: ${r.versions[0]!.createdAt}`,
      "No patient identity, clinical details, medication directions or signature.",
      "Not a prescription, diagnosis, medical report or official clinical document.",
    ];
    lines.forEach((line, i) =>
      page.drawText(line, { x: 35, y: 312 - i * 24, size: 11, font }),
    );
    res
      .set("Cache-Control", "no-store")
      .attachment("medisync-educational-draft-metadata.pdf")
      .type("application/pdf")
      .send(Buffer.from(await doc.save()));
  },
);

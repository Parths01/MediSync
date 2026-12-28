import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { execute, rows, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { date, id, text } from "../http/validation.js";

export const demoRecordTools = Router();
demoRecordTools.use(requireAuth);
const categoryValues = [
  "personal_note",
  "appointment_planning",
  "document_checklist",
  "account_and_access",
  "reflection",
] as const;
const category = z.enum(categoryValues);
const pageQuery = {
  page: z.coerce.number().int().min(1).max(100).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
};
const listQuery = z
  .object({
    ...pageQuery,
    category: z.enum(["all", ...categoryValues]).default("all"),
    q: z.string().trim().min(1).max(100).optional(),
    from: date.optional(),
    to: date.optional(),
  })
  .strict();
const historyQuery = z.object(pageQuery).strict();
const payload = z
  .object({
    title: text(160),
    content: text(10000),
    category,
    confirmedDemo: z.literal(true),
  })
  .strict();
const amendment = payload
  .extend({ expectedRevision: z.number().int().min(1).max(100) })
  .strict();
const iso = (expr: string) =>
  `CONCAT(DATE_FORMAT(${expr},'%Y-%m-%dT%H:%i:%s'),'Z')`;
const source =
  "medical_records r LEFT JOIN demo_record_note_metadata m ON m.record_id=r.id";
const own =
  "r.patient_id=? AND r.created_by=r.patient_id AND r.category='patient_note'";
const categoryColumn = "COALESCE(m.category,'personal_note')";
const projection = `SELECT r.id,r.title,r.content,${categoryColumn} AS category,COALESCE(m.current_revision,1) AS revision,${iso("r.created_at")} AS createdAt,${iso("COALESCE(m.updated_at,r.created_at)")} AS updatedAt,m.record_id IS NOT NULL AS versioned FROM ${source}`;
type Note = {
  id: number;
  title: string;
  content: string;
  category: z.infer<typeof category>;
  revision: number;
  createdAt: string;
  updatedAt: string;
  versioned: number;
};
type Revision = {
  revision: number;
  title: string;
  content: string;
  category: z.infer<typeof category>;
  amendedAt: string;
};
const noteView = (n: Note) => ({
  id: Number(n.id),
  title: n.title,
  content: n.content,
  category: n.category,
  revision: Number(n.revision),
  createdAt: n.createdAt,
  updatedAt: n.updatedAt,
});
const historyView = (n: Revision) => ({ ...n, revision: Number(n.revision) });
const sqlDate = (v: string) => v.replace("T", " ").replace("Z", "");
function demo(u: User) {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA || !u.isDemo)
    fail(403, "Fictional personal notes only");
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
    fail(403, "Account inactive");
}
async function note(tx: Sql, u: User, rid: number, write = false) {
  const [n] = await rows<Note>(
    tx,
    projection +
      " WHERE " +
      own +
      " AND r.id=?" +
      (write ? " FOR UPDATE" : " FOR SHARE"),
    [u.id, rid],
  );
  if (!n) fail(404, "Own fictional personal note not found");
  return n;
}
async function audit(tx: Sql, u: User, action: string, rid: number) {
  await execute(
    tx,
    "INSERT INTO audit_logs(actor_id,action,resource_type,resource_id) VALUES(?,?,'demo_personal_note',?)",
    [u.id, action, String(rid)],
  );
}
function escaped(q: string) {
  return "%" + q.replace(/[!%_]/g, (c) => "!" + c) + "%";
}
function page<T>(data: T[], p: { page: number; limit: number }) {
  return {
    items: data.slice(0, p.limit),
    page: p.page,
    limit: p.limit,
    hasMore: data.length > p.limit,
  };
}
demoRecordTools.get("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const q = listQuery.parse(req.query);
  if (
    (q.from === undefined) !== (q.to === undefined) ||
    (q.from &&
      q.to &&
      (q.from < "1000-01-01" ||
        q.to > "9998-12-30" ||
        q.to < q.from ||
        Date.parse(q.to) - Date.parse(q.from) > 365 * 86400000))
  )
    fail(
      400,
      "Choose both dates in an inclusive IST range of at most 366 days",
    );
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const filters = [own],
      args: unknown[] = [u.id];
    if (q.category !== "all") {
      filters.push(categoryColumn + "=?");
      args.push(q.category);
    }
    if (q.q) {
      filters.push(
        "(r.title LIKE ? ESCAPE '!' OR r.content LIKE ? ESCAPE '!')",
      );
      const term = escaped(q.q);
      args.push(term, term);
    }
    if (q.from && q.to) {
      filters.push(
        "r.created_at>=DATE_SUB(?,INTERVAL 330 MINUTE) AND r.created_at<DATE_SUB(DATE_ADD(?,INTERVAL 1 DAY),INTERVAL 330 MINUTE)",
      );
      args.push(q.from, q.to);
    }
    const found = await rows<Note>(
      tx,
      projection +
        " WHERE " +
        filters.join(" AND ") +
        " ORDER BY r.created_at DESC,r.id DESC LIMIT ? OFFSET ?",
      [...args, q.limit + 1, (q.page - 1) * q.limit],
    );
    await audit(tx, u, "list", 0);
    return page(found.map(noteView), q);
  });
  send(res, data);
});
demoRecordTools.post("/", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const b = payload.parse(req.body);
  const data = await transaction(async (tx) => {
    await active(tx, u, true);
    // No generated clinical facts, diagnosis, or provider record. The owner's
    // explicit fictional confirmation is required before writing user text.
    const r = await execute(
      tx,
      "INSERT INTO medical_records(patient_id,created_by,title,category,content) VALUES(?,? ,?,'patient_note',?)",
      [u.id, u.id, b.title, b.content],
    );
    const rid = r.insertId;
    await execute(
      tx,
      "INSERT INTO demo_record_note_metadata(record_id,category,current_revision,updated_at) VALUES(?,?,1,UTC_TIMESTAMP())",
      [rid, b.category],
    );
    await execute(
      tx,
      "INSERT INTO demo_record_note_revisions(record_id,revision,category,title,content,amended_at) VALUES(?,1,?,?,?,UTC_TIMESTAMP())",
      [rid, b.category, b.title, b.content],
    );
    await audit(tx, u, "create", rid);
    return noteView(await note(tx, u, rid));
  });
  send(res, data, "Fictional personal note saved", 201);
});
demoRecordTools.patch("/:id", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const rid = id.parse(req.params.id),
    b = amendment.parse(req.body);
  const data = await transaction(async (tx) => {
    await active(tx, u, true);
    const prior = await note(tx, u, rid, true),
      revision = Number(prior.revision);
    if (revision !== b.expectedRevision || revision >= 100)
      fail(409, "Personal note revision changed or amendment limit reached");
    if (
      prior.title === b.title &&
      prior.content === b.content &&
      prior.category === b.category
    )
      fail(409, "No note changes to amend");
    if (!prior.versioned) {
      // Existing owner-created legacy note: preserve its original exact text
      // before amending it. Never infer past changes or regenerate content.
      if (prior.title.length > 160 || prior.content.length > 10000)
        fail(409, "Legacy personal note exceeds revision bounds");
      const original = sqlDate(prior.createdAt);
      await execute(
        tx,
        "INSERT INTO demo_record_note_metadata(record_id,category,current_revision,updated_at) VALUES(?,?,1,?)",
        [rid, prior.category, original],
      );
      await execute(
        tx,
        "INSERT INTO demo_record_note_revisions(record_id,revision,category,title,content,amended_at) VALUES(?,1,?,?,?,?)",
        [rid, prior.category, prior.title, prior.content, original],
      );
    } else {
      const [currentRevision] = await rows<{
        title: string;
        content: string;
        category: string;
      }>(
        tx,
        "SELECT title,content,category FROM demo_record_note_revisions WHERE record_id=? AND revision=? FOR SHARE",
        [rid, revision],
      );
      if (
        !currentRevision ||
        currentRevision.title !== prior.title ||
        currentRevision.content !== prior.content ||
        currentRevision.category !== prior.category
      )
        fail(409, "Current note revision integrity unavailable");
    }
    const next = revision + 1;
    await execute(
      tx,
      "INSERT INTO demo_record_note_revisions(record_id,revision,category,title,content,amended_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP())",
      [rid, next, b.category, b.title, b.content],
    );
    const updated = await execute(
      tx,
      "UPDATE demo_record_note_metadata SET category=?,current_revision=?,updated_at=UTC_TIMESTAMP() WHERE record_id=? AND current_revision=?",
      [b.category, next, rid, revision],
    );
    if (updated.affectedRows !== 1) fail(409, "Personal note revision changed");
    await execute(
      tx,
      "UPDATE medical_records SET title=?,content=? WHERE id=? AND patient_id=? AND created_by=? AND category='patient_note'",
      [b.title, b.content, rid, u.id, u.id],
    );
    await audit(tx, u, "amend", rid);
    return noteView(await note(tx, u, rid));
  });
  send(res, data, "Fictional personal note amended; prior revision retained");
});
demoRecordTools.get("/:id/history", async (req, res) => {
  const u = current(req, "patient");
  demo(u);
  const rid = id.parse(req.params.id),
    q = historyQuery.parse(req.query);
  const data = await transaction(async (tx) => {
    await active(tx, u);
    const n = await note(tx, u, rid);
    let results: Revision[];
    if (!n.versioned)
      results =
        q.page === 1
          ? [
              {
                revision: 1,
                title: n.title,
                content: n.content,
                category: n.category,
                amendedAt: n.createdAt,
              },
            ]
          : [];
    else
      results = await rows<Revision>(
        tx,
        `SELECT revision,title,content,category,${iso("amended_at")} AS amendedAt FROM demo_record_note_revisions WHERE record_id=? ORDER BY revision DESC LIMIT ? OFFSET ?`,
        [rid, q.limit + 1, (q.page - 1) * q.limit],
      );
    await audit(tx, u, "read_history", rid);
    return page(results.map(historyView), q);
  });
  send(res, data);
});

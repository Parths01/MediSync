import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { requireAuth, current } from "../accounts/auth.js";
import { pool, rows } from "../db/database.js";
import { fail, send } from "../http/errors.js";
const publicTypes = [
  "doctor",
  "hospital",
  "pharmacy",
  "laboratory",
  "insurer",
  "medicine",
  "lab_test",
  "article",
] as const;
const privateTypes = ["appointment", "record", "reminder", "support"] as const;
const pageQuery = {
  q: z.string().trim().min(2).max(100),
  page: z.coerce.number().int().min(1).max(20).default(1),
  limit: z.coerce.number().int().min(1).max(20).default(10),
};
export function escapedSearch(q: string) {
  return "%" + q.replace(/[!%_]/g, (x) => "!" + x) + "%";
}
const publicQuery = z
  .object({
    ...pageQuery,
    category: z.enum(["all", ...publicTypes]).default("all"),
  })
  .strict();
const ownQuery = z
  .object({
    ...pageQuery,
    category: z.enum(["all", ...privateTypes]).default("all"),
  })
  .strict();
type Fragment = { sql: string; args: unknown[] };
type Match = {
  category: string;
  id: string | number;
  title: string;
  subtitle: string;
  href: string;
  isDemo: number | boolean;
};
async function matches(fragment: Fragment[], page: number, limit: number) {
  if (!fragment.length) return { items: [], page, limit, hasMore: false };
  const data = await rows<Match>(
    pool,
    `SELECT * FROM (${fragment.map((x) => x.sql).join(" UNION ALL ")}) results ORDER BY title,category,id LIMIT ? OFFSET ?`,
    [...fragment.flatMap((x) => x.args), limit + 1, (page - 1) * limit],
  );
  return {
    items: data
      .slice(0, limit)
      .map((x) => ({ ...x, isDemo: Boolean(x.isDemo) })),
    page,
    limit,
    hasMore: data.length > limit,
  };
}
export const search = Router();
search.get("/", async (req, res) => {
  const q = publicQuery.parse(req.query),
    p = escapedSearch(q.q),
    sel = q.category === "all" ? publicTypes : [q.category],
    f: Fragment[] = [];
  const include = (x: string) => sel.includes(x as never);
  if (include("doctor"))
    f.push({
      sql: `SELECT 'doctor' AS category,d.id,u.display_name AS title,CONCAT(s.name,' · ',d.city) AS subtitle,'/doctors' AS href,d.is_demo AS isDemo FROM doctors d JOIN users u ON u.id=d.user_id JOIN specialties s ON s.id=d.specialty_id WHERE u.is_active=TRUE AND ((d.verified=TRUE AND d.is_demo=FALSE) OR (? AND d.is_demo=TRUE)) AND (u.display_name LIKE ? ESCAPE '!' OR s.name LIKE ? ESCAPE '!' OR d.city LIKE ? ESCAPE '!')`,
      args: [config.ENABLE_DEMO_DATA, p, p, p],
    });
  for (const [kind, dbtype, href] of [
    ["hospital", "hospital", "/hospitals"],
    ["pharmacy", "pharmacy", "/pharmacy"],
    ["laboratory", "laboratory", "/laboratory"],
    ["insurer", "insurer", "/dashboard/insurance"],
  ] as const) {
    if (include(kind))
      f.push({
        sql: `SELECT '${kind}' AS category,o.id,o.name AS title,o.city AS subtitle,'${href}' AS href,o.is_demo AS isDemo FROM organizations o WHERE o.type=? AND ((o.verified=TRUE AND o.is_demo=FALSE) OR (? AND o.is_demo=TRUE)) AND (o.name LIKE ? ESCAPE '!' OR o.city LIKE ? ESCAPE '!')`,
        args: [dbtype, config.ENABLE_DEMO_DATA, p, p],
      });
  }
  if (config.ENABLE_DEMO_DATA && include("medicine"))
    f.push({
      sql: "SELECT DISTINCT 'medicine' AS category,m.id,m.name AS title,m.category AS subtitle,'/pharmacy' AS href,m.is_demo AS isDemo FROM medicines m JOIN pharmacy_catalog pc ON pc.medicine_id=m.id JOIN organizations o ON o.id=pc.pharmacy_id AND o.is_demo=TRUE WHERE m.is_demo=TRUE AND (m.name LIKE ? ESCAPE '!' OR m.category LIKE ? ESCAPE '!')",
      args: [p, p],
    });
  if (config.ENABLE_DEMO_DATA && include("lab_test"))
    f.push({
      sql: "SELECT DISTINCT 'lab_test' AS category,t.id,t.name AS title,t.category AS subtitle,'/laboratory' AS href,t.is_demo AS isDemo FROM lab_tests t JOIN lab_catalog lc ON lc.test_id=t.id JOIN organizations o ON o.id=lc.lab_id AND o.is_demo=TRUE WHERE t.is_demo=TRUE AND (t.name LIKE ? ESCAPE '!' OR t.category LIKE ? ESCAPE '!')",
      args: [p, p],
    });
  if (config.ENABLE_DEMO_DATA && include("article"))
    f.push({
      sql: "SELECT 'article' AS category,a.id,a.title,a.category AS subtitle,CONCAT('/help/',a.id) AS href,a.is_demo AS isDemo FROM demo_help_articles a WHERE a.is_demo=TRUE AND a.status='PUBLISHED' AND a.title LIKE ? ESCAPE '!'",
      args: [p],
    });
  send(res, await matches(f, q.page, q.limit));
});
search.get("/private", requireAuth, async (req, res) => {
  const u = current(req, "patient");
  if (!config.ENABLE_DEMO_DATA || !u.isDemo || config.NODE_ENV === "production")
    fail(403, "Synthetic patient workspace search only");
  const q = ownQuery.parse(req.query),
    p = escapedSearch(q.q),
    sel = q.category === "all" ? privateTypes : [q.category],
    f: Fragment[] = [];
  const include = (x: string) => sel.includes(x as never);
  if (include("appointment"))
    f.push({
      sql: "SELECT 'appointment' AS category,a.id,u.display_name AS title,a.status AS subtitle,'/dashboard/appointments' AS href,TRUE AS isDemo FROM appointments a JOIN appointment_slots s ON s.id=a.slot_id JOIN doctors d ON d.id=s.doctor_id JOIN users u ON u.id=d.user_id WHERE a.patient_id=? AND (u.display_name LIKE ? ESCAPE '!' OR a.status LIKE ? ESCAPE '!')",
      args: [u.id, p, p],
    });
  if (include("record"))
    f.push({
      sql: "SELECT 'record' AS category,r.id,r.title,r.category AS subtitle,'/dashboard/records' AS href,TRUE AS isDemo FROM medical_records r WHERE r.patient_id=? AND r.title LIKE ? ESCAPE '!'",
      args: [u.id, p],
    });
  if (include("reminder"))
    f.push({
      sql: "SELECT 'reminder' AS category,r.id,r.medicine_name AS title,TIME_FORMAT(r.reminder_time,'%H:%i') AS subtitle,'/dashboard/reminders' AS href,TRUE AS isDemo FROM medication_reminders r WHERE r.patient_id=? AND r.medicine_name LIKE ? ESCAPE '!'",
      args: [u.id, p],
    });
  if (include("support"))
    f.push({
      sql: "SELECT 'support' AS category,t.id,t.subject AS title,t.status AS subtitle,'/dashboard/support' AS href,TRUE AS isDemo FROM support_tickets t WHERE t.user_id=? AND t.subject LIKE ? ESCAPE '!'",
      args: [u.id, p],
    });
  send(res, await matches(f, q.page, q.limit));
});

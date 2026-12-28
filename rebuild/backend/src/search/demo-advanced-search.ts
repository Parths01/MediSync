import { Router } from "express";
import { z } from "zod";
import { config } from "../config/config.js";
import { current, requireAuth, type User } from "../accounts/auth.js";
import { pool, rows, execute, transaction, type Sql } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { escapedSearch } from "./search.js";
import { publicOptionCache } from "./public-option-cache.js";
import {
  getPublicTaxonomy,
  publicTaxonomyCategories,
} from "./public-taxonomy-redis.js";
export const demoAdvancedSearch = Router(),
  demoPublicOverview = Router();
const categories = publicTaxonomyCategories;
const kind = z.enum(categories);
type Kind = z.infer<typeof kind>;
const name = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .regex(/^[\p{L}\p{N} .&(),'-]+$/u);
const numberQuery = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d{1,6}$/)
    .transform(Number)
    .refine((x) => x >= min && x <= max);
const query = z
  .object({
    q: z.string().trim().min(2).max(100).optional(),
    category: z.enum(["all", ...categories]).default("all"),
    page: numberQuery(1, 20).default(1),
    limit: numberQuery(1, 20).default(10),
    sort: z
      .enum(["relevance", "distance", "price", "rating", "title"])
      .default("relevance"),
    city: name.optional(),
    originCity: name.optional(),
    maxDistanceKm: numberQuery(1, 3000).optional(),
    specialty: name.optional(),
    maxFeePaise: numberQuery(0, 100000).optional(),
    minRating: numberQuery(1, 5).optional(),
    language: z.enum(["en", "hi", "mr", "gu"]).optional(),
    consultationType: z.enum(["in_person", "online"]).optional(),
    availableOnly: z.literal("true").optional(),
  })
  .strict();
const gate = () => {
  if (config.NODE_ENV === "production" || !config.ENABLE_DEMO_DATA)
    fail(403, "Fictional public search only");
};
const docBase =
  " FROM doctors d JOIN users u ON u.id=d.user_id AND u.is_demo=TRUE AND u.is_active=TRUE AND u.role='doctor' JOIN specialties sp ON sp.id=d.specialty_id";
const docWhere = "d.is_demo=TRUE";
const approved =
  "m.review_status='APPROVED' AND (m.affiliation_id IS NULL OR EXISTS(SELECT 1 FROM organization_members om WHERE om.organization_id=m.affiliation_id AND om.user_id=d.user_id))";
const fee =
  "COALESCE(CASE WHEN " +
  approved +
  " THEN m.illustrative_fee_paise END,d.consultation_fee_paise)";
const eligibleSlots =
  " FROM appointment_slots sl WHERE sl.doctor_id=d.id AND d.consultation_fee_paise=0 AND sl.enabled=TRUE AND sl.starts_at>UTC_TIMESTAMP() AND NOT EXISTS(SELECT 1 FROM appointments a WHERE a.active_slot=sl.id) AND NOT EXISTS(SELECT 1 FROM demo_hospital_service_settings x WHERE x.hospital_id=d.organization_id AND x.appointments_open=FALSE) AND NOT EXISTS(SELECT 1 FROM demo_provider_leaves x WHERE x.doctor_id=d.id AND x.status='ACTIVE' AND sl.starts_at<DATE_SUB(DATE_ADD(x.end_date,INTERVAL 1 DAY),INTERVAL 330 MINUTE) AND sl.ends_at>DATE_SUB(x.start_date,INTERVAL 330 MINUTE))";
const availability = "EXISTS(SELECT 1" + eligibleSlots + ")";
const ratingFrom =
  " FROM demo_appointment_reviews r JOIN users p ON p.id=r.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE JOIN appointments a ON a.id=r.appointment_id AND a.patient_id=r.patient_id AND a.status='COMPLETED' JOIN appointment_slots s ON s.id=a.slot_id AND s.doctor_id=d.id WHERE r.doctor_id=d.id AND r.is_demo=TRUE AND r.status='PUBLISHED'";
const rating = "(SELECT AVG(r.rating)" + ratingFrom + ")";
const hrefs = {
  doctor: "/doctors",
  hospital: "/hospitals",
  pharmacy: "/pharmacy",
  laboratory: "/laboratory",
  insurer: "/dashboard/insurance",
  medicine: "/pharmacy",
  lab_test: "/laboratory",
  article: "/help",
} as const;
const orgs = ["hospital", "pharmacy", "laboratory", "insurer"];
type Fragment = { sql: string; args: unknown[] };
type Result = {
  id: number;
  category: Kind;
  title: string;
  subtitle: string;
  href: string;
  distanceKm: number | null;
  illustrativeFeePaise: number | null;
  rating: number | null;
  available: number | null;
  relevance: number;
};
// Only identical, non-personal, public taxonomy. All actual results and
// private requests continue querying the database and returning no-store.
const optionsCache = publicOptionCache(15_000, () =>
  getPublicTaxonomy(async () => ({
    cities: await rows<{ city: string }>(
      pool,
      "SELECT city FROM demo_search_city_anchors ORDER BY city LIMIT 100",
    ),
    categories,
    specialties: await rows<{ id: number; name: string }>(
      pool,
      "SELECT id,name FROM specialties ORDER BY name LIMIT 100",
    ),
  })),
);
demoAdvancedSearch.get("/options", async (_req, res) => {
  gate();
  send(res, await optionsCache.get());
});
demoAdvancedSearch.get("/public", async (req, res) => {
  gate();
  const q = query.parse(req.query);
  if ((q.sort === "distance" || q.maxDistanceKm !== undefined) && !q.originCity)
    fail(400, "Choose a fictional city anchor for distance");
  const origin = q.originCity
    ? (
        await rows<{ latitude: number; longitude: number }>(
          pool,
          "SELECT latitude,longitude FROM demo_search_city_anchors WHERE city=?",
          [q.originCity],
        )
      )[0]
    : null;
  if (q.originCity && !origin) fail(400, "Unknown fictional city anchor");
  const fts = q.q?.match(/[\p{L}\p{N}]+/gu)?.join(" ") ?? "";
  const p = q.q ? escapedSearch(q.q) : "",
    fragments: Fragment[] = [];
  const location = Boolean(q.city || q.originCity || q.maxDistanceKm),
    doctorOnly = Boolean(
      q.specialty ||
      q.maxFeePaise !== undefined ||
      q.minRating !== undefined ||
      q.language ||
      q.consultationType ||
      q.availableOnly ||
      q.sort === "price" ||
      q.sort === "rating",
    );
  const selected = (q.category === "all" ? categories : [q.category])
    .filter((k) => !doctorOnly || k === "doctor")
    .filter((k) => !location || k === "doctor" || orgs.includes(k));
  const locExpr = origin
    ? "CASE WHEN ca.city IS NULL THEN NULL ELSE ROUND(ST_Distance_Sphere(POINT(ca.longitude,ca.latitude),POINT(?,?))/1000,1) END"
    : "NULL";
  const locArgs = origin
    ? [Number(origin.longitude), Number(origin.latitude)]
    : [];
  function add(
    k: Kind,
    {
      title,
      subtitle,
      from,
      where,
      args,
      city,
      feeExpr = "NULL",
      ratingExpr = "NULL",
      availableExpr = "NULL",
      score,
      scoreArgs = [],
    }: {
      title: string;
      subtitle: string;
      from: string;
      where: string[];
      args: unknown[];
      city?: string;
      feeExpr?: string;
      ratingExpr?: string;
      availableExpr?: string;
      score?: string;
      scoreArgs?: unknown[];
    },
  ) {
    const href =
      k === "article" ? "CONCAT('/help/',a.id)" : "'" + hrefs[k] + "'";
    const alias =
      k === "doctor"
        ? "d"
        : k === "article"
          ? "a"
          : k === "medicine"
            ? "m"
            : k === "lab_test"
              ? "t"
              : "o";
    if (city && q.city) {
      where.push(city + "=?");
      args.push(q.city);
    }
    fragments.push({
      sql: `SELECT '${k}' AS category,${alias}.id,${title} AS title,${subtitle} AS subtitle,${href} AS href,${city ? locExpr : "NULL"} AS distanceKm,${feeExpr} AS illustrativeFeePaise,${ratingExpr} AS rating,${availableExpr} AS available,${score ?? "0"} AS relevance ${from}${city ? " LEFT JOIN demo_search_city_anchors ca ON ca.city=" + city : ""} WHERE ${where.join(" AND ")}`,
      args: [...(city ? locArgs : []), ...scoreArgs, ...args],
    });
  }
  for (const k of selected) {
    if (k === "doctor") {
      const w = [docWhere],
        a: unknown[] = [];
      if (q.q) {
        w.push(
          "(u.display_name LIKE ? ESCAPE '!' OR sp.name LIKE ? ESCAPE '!' OR d.city LIKE ? ESCAPE '!' OR MATCH(d.bio) AGAINST (? IN BOOLEAN MODE)>0 OR d.bio LIKE ? ESCAPE '!')",
        );
        a.push(p, p, p, fts, p);
      }
      if (q.specialty) {
        w.push("sp.name=?");
        a.push(q.specialty);
      }
      if (q.maxFeePaise !== undefined) {
        w.push(fee + "<=?");
        a.push(q.maxFeePaise);
      }
      if (q.minRating !== undefined) {
        w.push(rating + ">=?");
        a.push(q.minRating);
      }
      if (q.language) {
        w.push(
          "(" +
            approved +
            ") AND JSON_CONTAINS(m.languages,JSON_QUOTE(?))=TRUE",
        );
        a.push(q.language);
      }
      if (q.consultationType) {
        w.push(
          "(" +
            approved +
            ") AND JSON_CONTAINS(m.consultation_types,JSON_QUOTE(?))=TRUE",
        );
        a.push(q.consultationType);
      }
      if (q.availableOnly) w.push(availability);
      add(k, {
        title: "u.display_name",
        subtitle: "CONCAT(sp.name,' · ',d.city)",
        from:
          docBase +
          " LEFT JOIN demo_provider_training_profiles m ON m.doctor_id=d.id",
        where: w,
        args: a,
        city: "d.city",
        feeExpr: fee,
        ratingExpr: rating,
        availableExpr: availability,
        score: q.q
          ? "CASE WHEN u.display_name LIKE ? ESCAPE '!' THEN 2 ELSE 0 END + CASE WHEN MATCH(d.bio) AGAINST (? IN BOOLEAN MODE)>0 THEN 1 ELSE 0 END"
          : "0",
        scoreArgs: q.q ? [p, fts] : [],
      });
    } else if (orgs.includes(k)) {
      const w = ["o.is_demo=TRUE", "o.type=?"],
        a: unknown[] = [k];
      if (q.q) {
        w.push("(o.name LIKE ? ESCAPE '!' OR o.city LIKE ? ESCAPE '!')");
        a.push(p, p);
      }
      add(k, {
        title: "o.name",
        subtitle: "o.city",
        from: " FROM organizations o",
        where: w,
        args: a,
        city: "o.city",
        score: q.q
          ? "CASE WHEN o.name LIKE ? ESCAPE '!' THEN 2 ELSE 0 END"
          : "0",
        scoreArgs: q.q ? [p] : [],
      });
    } else if (k === "article") {
      const w = ["a.is_demo=TRUE", "a.status='PUBLISHED'"],
        a: unknown[] = [];
      if (q.q) {
        w.push(
          "(a.title LIKE ? ESCAPE '!' OR a.summary LIKE ? ESCAPE '!' OR MATCH(a.title,a.summary,a.body) AGAINST (? IN BOOLEAN MODE)>0 OR a.body LIKE ? ESCAPE '!')",
        );
        a.push(p, p, fts, p);
      }
      add(k, {
        title: "a.title",
        subtitle: "a.category",
        from: " FROM demo_help_articles a",
        where: w,
        args: a,
        score: q.q
          ? "CASE WHEN a.title LIKE ? ESCAPE '!' THEN 2 ELSE 0 END + CASE WHEN MATCH(a.title,a.summary,a.body) AGAINST (? IN BOOLEAN MODE)>0 THEN 1 ELSE 0 END"
          : "0",
        scoreArgs: q.q ? [p, fts] : [],
      });
    } else if (k === "medicine" || k === "lab_test") {
      const item = k === "medicine" ? "m" : "t",
        table = k === "medicine" ? "medicines" : "lab_tests",
        catalog = k === "medicine" ? "pharmacy_catalog" : "lab_catalog",
        fk = k === "medicine" ? "medicine_id" : "test_id",
        org = k === "medicine" ? "pharmacy_id" : "lab_id";
      const w = [
          item + ".is_demo=TRUE",
          `EXISTS(SELECT 1 FROM ${catalog} c JOIN organizations o ON o.id=c.${org} AND o.is_demo=TRUE WHERE c.${fk}=${item}.id)`,
        ],
        a: unknown[] = [];
      if (q.q) {
        w.push(
          `(${item}.name LIKE ? ESCAPE '!' OR ${item}.category LIKE ? ESCAPE '!')`,
        );
        a.push(p, p);
      }
      add(k, {
        title: item + ".name",
        subtitle: item + ".category",
        from: " FROM " + table + " " + item,
        where: w,
        args: a,
        score: q.q
          ? "CASE WHEN " + item + ".name LIKE ? ESCAPE '!' THEN 2 ELSE 0 END"
          : "0",
        scoreArgs: q.q ? [p] : [],
      });
    }
  }
  const sort = {
    relevance: "relevance DESC,title,category,id",
    distance: "distanceKm IS NULL,distanceKm,title,category,id",
    price:
      "illustrativeFeePaise IS NULL,illustrativeFeePaise,title,category,id",
    rating: "rating IS NULL,rating DESC,title,category,id",
    title: "title,category,id",
  }[q.sort];
  const result = fragments.length
    ? await rows<Result>(
        pool,
        "SELECT * FROM (" +
          fragments.map((f) => f.sql).join(" UNION ALL ") +
          ") results " +
          (q.maxDistanceKm !== undefined ? "WHERE distanceKm<=? " : "") +
          "ORDER BY " +
          sort +
          " LIMIT ? OFFSET ?",
        [
          ...fragments.flatMap((f) => f.args),
          ...(q.maxDistanceKm !== undefined ? [q.maxDistanceKm] : []),
          q.limit + 1,
          (q.page - 1) * q.limit,
        ],
      )
    : [];
  send(res, {
    items: result.slice(0, q.limit).map((x) => ({
      ...x,
      distanceKm: x.distanceKm === null ? null : Number(x.distanceKm),
      illustrativeFeePaise:
        x.illustrativeFeePaise === null ? null : Number(x.illustrativeFeePaise),
      rating: x.rating === null ? null : Number(x.rating),
      available: x.available === null ? null : Boolean(x.available),
      relevance: Number(x.relevance),
    })),
    page: q.page,
    limit: q.limit,
    hasMore: result.length > q.limit,
    notice:
      "Fictional training catalog only. Distances are approximate exercise city-center geometry, never clinic distance or user location. Fees and ratings synthetic, no actual care, verified credentials or real payment.",
  });
});
async function lockedOwner(tx: Sql, u: User) {
  gate();
  if (
    !u.isDemo ||
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND is_demo=TRUE AND is_active=TRUE AND role=? FOR UPDATE",
        [u.id, u.role],
      )
    ).length
  )
    fail(403, "Fictional account required");
}
async function findPublic(tx: Sql, k: Kind, id: number) {
  let sql = "",
    args: unknown[] = [id];
  if (k === "doctor")
    sql =
      "SELECT u.display_name AS title" +
      docBase +
      " WHERE " +
      docWhere +
      " AND d.id=?";
  else if (orgs.includes(k)) {
    sql =
      "SELECT name AS title FROM organizations WHERE id=? AND is_demo=TRUE AND type=?";
    args.push(k);
  } else if (k === "article")
    sql =
      "SELECT title FROM demo_help_articles WHERE id=? AND is_demo=TRUE AND status='PUBLISHED'";
  else if (k === "medicine")
    sql =
      "SELECT m.name AS title FROM medicines m WHERE m.id=? AND m.is_demo=TRUE AND EXISTS(SELECT 1 FROM pharmacy_catalog c JOIN organizations o ON o.id=c.pharmacy_id AND o.is_demo=TRUE WHERE c.medicine_id=m.id)";
  else
    sql =
      "SELECT t.name AS title FROM lab_tests t WHERE t.id=? AND t.is_demo=TRUE AND EXISTS(SELECT 1 FROM lab_catalog c JOIN organizations o ON o.id=c.lab_id AND o.is_demo=TRUE WHERE c.test_id=t.id)";
  return (await rows<{ title: string }>(tx, sql + " FOR SHARE", args))[0];
}
demoAdvancedSearch.get("/recents", requireAuth, async (req, res) => {
  const u = current(req);
  send(
    res,
    await transaction(async (tx) => {
      await lockedOwner(tx, u);
      const prior = await rows<{
        category: Kind;
        itemId: number;
        savedAt: string;
      }>(
        tx,
        "SELECT category,item_id AS itemId,CONCAT(DATE_FORMAT(saved_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS savedAt FROM demo_public_search_recents WHERE user_id=? ORDER BY saved_at DESC,category,item_id LIMIT 20",
        [u.id],
      );
      const items = [];
      for (const r of prior) {
        const p = await findPublic(tx, r.category, r.itemId);
        if (p) items.push({ ...r, title: p.title });
      }
      return { items };
    }),
  );
});
demoAdvancedSearch.post("/recents", requireAuth, async (req, res) => {
  const u = current(req),
    b = z
      .object({
        category: kind,
        itemId: z.number().int().positive(),
        confirmedPublic: z.literal(true),
      })
      .strict()
      .parse(req.body);
  send(
    res,
    await transaction(async (tx) => {
      await lockedOwner(tx, u);
      const p = await findPublic(tx, b.category, b.itemId);
      if (!p) fail(404, "Public fictional suggestion unavailable");
      await execute(
        tx,
        "INSERT INTO demo_public_search_recents(user_id,category,item_id) VALUES(?,?,?) ON DUPLICATE KEY UPDATE saved_at=UTC_TIMESTAMP()",
        [u.id, b.category, b.itemId],
      );
      const excess = await rows<{ category: Kind; itemId: number }>(
        tx,
        "SELECT category,item_id AS itemId FROM demo_public_search_recents WHERE user_id=? ORDER BY saved_at DESC,category,item_id LIMIT 100 OFFSET 20",
        [u.id],
      );
      for (const x of excess)
        await execute(
          tx,
          "DELETE FROM demo_public_search_recents WHERE user_id=? AND category=? AND item_id=?",
          [u.id, x.category, x.itemId],
        );
      return { category: b.category, itemId: b.itemId, title: p.title };
    }),
    "Selected public fictional suggestion saved; no raw private search text",
    201,
  );
});
demoAdvancedSearch.delete("/recents", requireAuth, async (req, res) => {
  const u = current(req);
  z.object({})
    .strict()
    .parse(req.body ?? {});
  await transaction(async (tx) => {
    await lockedOwner(tx, u);
    await execute(
      tx,
      "DELETE FROM demo_public_search_recents WHERE user_id=?",
      [u.id],
    );
  });
  send(res, { cleared: true });
});
demoPublicOverview.get("/", async (_req, res) => {
  gate();
  const [count] = await rows<Record<string, number>>(
    pool,
    "SELECT (SELECT COUNT(*)" +
      docBase +
      " WHERE " +
      docWhere +
      ") AS doctors,(SELECT COUNT(*) FROM organizations WHERE is_demo=TRUE AND type='hospital') AS hospitals,(SELECT COUNT(*) FROM organizations WHERE is_demo=TRUE AND type='pharmacy') AS pharmacies,(SELECT COUNT(*) FROM organizations WHERE is_demo=TRUE AND type='laboratory') AS laboratories,(SELECT COUNT(*) FROM demo_help_articles WHERE is_demo=TRUE AND status='PUBLISHED') AS publishedHelp,(SELECT COUNT(*) FROM demo_appointment_reviews r JOIN doctors d ON d.id=r.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.is_active=TRUE JOIN users p ON p.id=r.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE JOIN appointments a ON a.id=r.appointment_id AND a.patient_id=r.patient_id AND a.status='COMPLETED' JOIN appointment_slots s ON s.id=a.slot_id AND s.doctor_id=d.id WHERE r.is_demo=TRUE AND r.status='PUBLISHED') AS publishedFeedback",
  );
  const specialties = await rows<{ name: string; count: number }>(
    pool,
    "SELECT sp.name,COUNT(*) AS count" +
      docBase +
      " WHERE " +
      docWhere +
      " GROUP BY sp.id,sp.name ORDER BY count DESC,sp.name LIMIT 8",
  );
  const availableDoctors = await rows(
    pool,
    "SELECT d.id,u.display_name AS displayName,sp.name AS specialty,d.city,(SELECT CONCAT(DATE_FORMAT(MIN(sl.starts_at),'%Y-%m-%dT%H:%i:%s'),'Z')" +
      eligibleSlots +
      ") AS nextSlotStartsAt" +
      docBase +
      " WHERE " +
      docWhere +
      " AND " +
      availability +
      " ORDER BY nextSlotStartsAt,d.id LIMIT 6",
  );
  const hospitals = await rows(
    pool,
    "SELECT id,name,city FROM organizations WHERE is_demo=TRUE AND type='hospital' ORDER BY name,id LIMIT 12",
  );
  const articles = await rows(
    pool,
    "SELECT id,title,summary,category,CONCAT(DATE_FORMAT(published_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS publishedAt FROM demo_help_articles WHERE is_demo=TRUE AND status='PUBLISHED' ORDER BY published_at DESC,id DESC LIMIT 6",
  );
  const feedback = await rows(
    pool,
    "SELECT r.id,r.rating,NULL AS comment,CONCAT(DATE_FORMAT(r.created_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS createdAt FROM demo_appointment_reviews r JOIN doctors d ON d.id=r.doctor_id AND d.is_demo=TRUE JOIN users du ON du.id=d.user_id AND du.is_demo=TRUE AND du.is_active=TRUE JOIN users p ON p.id=r.patient_id AND p.is_demo=TRUE AND p.is_active=TRUE JOIN appointments a ON a.id=r.appointment_id AND a.patient_id=r.patient_id AND a.status='COMPLETED' JOIN appointment_slots s ON s.id=a.slot_id AND s.doctor_id=d.id WHERE r.is_demo=TRUE AND r.status='PUBLISHED' ORDER BY r.id DESC LIMIT 5",
  );
  send(res, {
    counts: Object.fromEntries(
      Object.entries(count ?? {}).map(([k, v]) => [k, Number(v)]),
    ),
    specialties: specialties.map((x) => ({ ...x, count: Number(x.count) })),
    availableDoctors,
    hospitals,
    articles,
    feedback,
  });
});

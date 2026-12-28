import { z } from "zod";
import { rows, type Sql } from "../db/database.js";
const positive = (max: number, fallback: number) =>
  z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .transform(Number)
    .refine((v) => v <= max)
    .default(fallback);
export const listQuery = z
  .object({
    page: positive(100, 1),
    limit: positive(50, 20),
    q: z.string().trim().min(1).max(100).optional(),
    status: z.string().trim().min(1).max(32).optional(),
    sort: z.enum(["recent", "oldest", "title"]).default("recent"),
  })
  .strict();
export type ListQuery = z.infer<typeof listQuery>;
export function literalLike(q: string) {
  return "%" + q.replace(/[!%_]/g, (c) => "!" + c) + "%";
}
// The SQL source and projection are exclusively server-authored constants.
// The caller binds mandatory owner/organization scope before these optional filters.
export async function scopedPage<T>(
  tx: Sql,
  source: string,
  scopeArgs: unknown[],
  q: ListQuery,
  columns: string,
) {
  const predicates: string[] = [],
    args = [...scopeArgs];
  if (q.status && q.status !== "all") {
    predicates.push("x.status=?");
    args.push(q.status);
  }
  if (q.q) {
    predicates.push("x.title LIKE ? ESCAPE '!'");
    args.push(literalLike(q.q));
  }
  const from =
    " FROM (" +
    source +
    ") x" +
    (predicates.length ? " WHERE " + predicates.join(" AND ") : "");
  const [count] = await rows<{ n: number }>(
    tx,
    "SELECT COUNT(*) AS n" + from,
    args,
  );
  const order =
    q.sort === "title"
      ? "x.title,x.id"
      : q.sort === "oldest"
        ? "x.observedAt ASC,x.id ASC"
        : "x.observedAt DESC,x.id DESC";
  const items = await rows<T>(
    tx,
    "SELECT " + columns + from + " ORDER BY " + order + " LIMIT ? OFFSET ?",
    [...args, q.limit, (q.page - 1) * q.limit],
  );
  const total = Number(count?.n ?? 0);
  return {
    items,
    meta: {
      page: q.page,
      limit: q.limit,
      total,
      hasMore: q.page * q.limit < total,
    },
    simulationOnly: true as const,
  };
}

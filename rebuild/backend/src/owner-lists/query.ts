import { z } from "zod";
import { date } from "../http/validation.js";
import { domains } from "./catalog.js";
import { fail } from "../http/errors.js";
export const ownerListQuery = z
  .object({
    kind: z.enum([
      "appointments",
      "records",
      "notifications",
      "reminders",
      "support",
      "invoices",
      "pharmacy",
      "laboratory",
      "insurance",
      "intake",
      "journey",
      "vaccinations",
      "policies",
      "claims",
    ]),
    q: z.string().trim().min(1).max(100).optional(),
    status: z.string().min(1).max(32).default("all"),
    sort: z.enum(["recent", "oldest", "title"]).default("recent"),
    page: z.coerce.number().int().min(1).max(100).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    from: date.optional(),
    to: date.optional(),
  })
  .strict()
  .refine(
    (x) => (x.from === undefined) === (x.to === undefined),
    "Choose both date bounds or neither",
  )
  .refine(
    (x) =>
      !x.from ||
      !x.to ||
      (x.from <= x.to &&
        Date.parse(x.to) - Date.parse(x.from) <= 366 * 86400000),
    "Choose an inclusive range of at most 367 days",
  );

export type OwnerListQuery = z.infer<typeof ownerListQuery>;
export function parseOwnerListQuery(raw: unknown): OwnerListQuery {
  const b = ownerListQuery.parse(raw);
  if (
    b.status !== "all" &&
    !(domains[b.kind].statuses as readonly string[]).includes(b.status)
  )
    fail(400, "Status not valid for selected list");
  return b;
}
export function literalSearch(q: string) {
  return "%" + q.replace(/[!%_]/g, (m) => "!" + m) + "%";
}

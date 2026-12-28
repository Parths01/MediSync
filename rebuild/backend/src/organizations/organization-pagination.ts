import { z } from "zod";
import { id } from "../http/validation.js";

export const organizationPage = z.object({
  organizationId: id,
  page: id.pipe(z.number().max(100000)).default(1),
  pageSize: id.pipe(z.number().max(100)).default(25),
  search: z.string().trim().min(1).max(100).optional(),
  sort: z.enum(["newest", "oldest"]).default("newest"),
});

// The caller always uses a parameter with explicit ESCAPE '!'. Wildcards in
// user input are literal rather than widening the search.
export const literalContains = (value: string) =>
  "%" + value.replace(/[!%_]/g, (character) => "!" + character) + "%";

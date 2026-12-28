import { z } from "zod";
import { fail } from "../http/errors.js";
export const ARTICLE_PREFIX = "MEDISYNC_HELP_V1\n";
const shortText = (n: number) => z.string().trim().min(1).max(n);
const block = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("heading"), text: shortText(140) }).strict(),
  z.object({ kind: z.literal("paragraph"), text: shortText(700) }).strict(),
  z
    .object({
      kind: z.literal("list"),
      items: z.array(shortText(200)).min(1).max(6),
    })
    .strict(),
]);
const document = z
  .object({
    blocks: z.array(block).min(1).max(10),
    references: z
      .array(
        z.enum([
          "/help",

          "/doctors",
          "/hospitals",
          "/pharmacy",
          "/laboratory",
          "/reviews",
          "/emergency",
        ]),
      )
      .max(5)
      .refine((x) => new Set(x).size === x.length),
  })
  .strict();
export function validateStructuredArticle(body: string) {
  if (!body.startsWith(ARTICLE_PREFIX)) return body;
  let raw: unknown;
  try {
    raw = JSON.parse(body.slice(ARTICLE_PREFIX.length));
  } catch {
    fail(400, "Invalid structured platform-help content");
  }
  const d = document.parse(raw);
  const normalized = ARTICLE_PREFIX + JSON.stringify(d);
  if (normalized.length > 5000)
    fail(400, "Structured platform-help content exceeds length limit");
  return normalized;
}

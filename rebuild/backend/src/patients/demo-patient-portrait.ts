import { z } from "zod";
export const recipeSchema = z
  .object({
    theme: z.enum(["coral", "ocean", "forest"]),
    style: z.enum(["round", "square", "diamond"]),
    accent: z.enum(["none", "star", "leaf"]),
  })
  .strict();
export type Recipe = z.infer<typeof recipeSchema>;
export const portraitInput = z
  .object({
    recipe: recipeSchema.nullable(),
    confirmedTraining: z.literal(true),
  })
  .strict();
const themes = {
  coral: ["#FDE8D8", "#9F1239"],
  ocean: ["#DBEAFE", "#075985"],
  forest: ["#D1FAE5", "#065F46"],
} as const;
const styles = {
  round: '<circle cx="44" cy="34" r="17"/>',
  square: '<rect x="27" y="17" width="34" height="34" rx="9"/>',
  diamond: '<path d="M44 12 65 34 44 56 23 34Z"/>',
} as const;
const accents = {
  none: "",
  star: '<path d="M70 8 73 15 81 15 75 21 77 29 70 24 63 29 65 21 59 15 67 15Z"/>',
  leaf: '<path d="M62 28 Q58 8 81 8 Q83 28 62 28Z"/>',
} as const;
// Every byte comes from fixed templates, with no user-supplied URI, text, or markup.
export function portraitImage(untrusted: Recipe): string {
  const recipe = recipeSchema.parse(untrusted);
  const [bg, ink] = themes[recipe.theme];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88" viewBox="0 0 88 88"><rect width="88" height="88" rx="22" fill="${bg}"/><g fill="#D49D78">${styles[recipe.style]}</g><g fill="${ink}"><path d="M9 88Q12 59 44 59Q76 59 79 88"/>${accents[recipe.accent]}</g><g fill="#38291F"><circle cx="38" cy="34" r="2"/><circle cx="50" cy="34" r="2"/></g><path d="M39 43Q44 47 49 43" fill="none" stroke="#38291F" stroke-width="1.8"/></svg>`;
  return (
    "data:image/svg+xml;base64," + Buffer.from(svg, "utf8").toString("base64")
  );
}

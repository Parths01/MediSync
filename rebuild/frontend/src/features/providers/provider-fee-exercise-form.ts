import type { FieldErrors, Resolver } from "react-hook-form";
import { z } from "zod";

const DAY_MS = 86400000;
export const feeTrainingDay = (offset = 0) =>
  new Date(Date.now() + 19800000 + offset * DAY_MS).toISOString().slice(0, 10);
export const feeRangeError =
  "Choose an inclusive date range of 1–31 days through today (IST).";
const confirmationError = "Confirm this exact fictional fee exercise first.";

export const feeRangeSchema = z
  .object({
    from: z.iso.date({ error: feeRangeError }),
    to: z.iso.date({ error: feeRangeError }),
  })
  .strict()
  .superRefine(({ from, to }, ctx) => {
    const span = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
    if (
      !Number.isFinite(span) ||
      span < 1 ||
      span > 31 ||
      to > feeTrainingDay()
    )
      ctx.addIssue({ code: "custom", path: ["to"], message: feeRangeError });
  });

export const feeConfirmationSchema = z
  .object({
    confirmedTraining: z
      .boolean()
      .refine((confirmed) => confirmed, { error: confirmationError }),
  })
  .strict();

export type FeeExerciseRange = z.infer<typeof feeRangeSchema>;
export type FeeExerciseConfirmation = z.infer<typeof feeConfirmationSchema>;

// Explicit, narrow resolver adapters retain each control's accessible error
// association and avoid a second general-purpose resolver dependency.
export const feeRangeResolver: Resolver<FeeExerciseRange> = (values) => {
  const parsed = feeRangeSchema.safeParse(values);
  if (parsed.success) return { values: parsed.data, errors: {} };
  const errors: FieldErrors<FeeExerciseRange> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] === "from" ? "from" : "to";
    errors[field] = { type: "validate", message: feeRangeError };
  }
  return { values: {}, errors };
};

export const feeConfirmationResolver: Resolver<FeeExerciseConfirmation> = (
  values,
) => {
  const parsed = feeConfirmationSchema.safeParse(values);
  if (parsed.success) return { values: parsed.data, errors: {} };
  const errors: FieldErrors<FeeExerciseConfirmation> = {
    confirmedTraining: { type: "validate", message: confirmationError },
  };
  return { values: {}, errors };
};

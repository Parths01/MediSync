import { z } from "zod";
export const profileInput = z
  .object({
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 -]{7,20}$/)
      .refine((v) => {
        const digits = v.replace(/[^0-9]/g, "");
        return digits.length >= 7 && digits.length <= 15;
      }, "Enter 7 to 15 phone digits")
      .nullable(),
    displayName: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .refine(
        (v) =>
          Array.from(v).every((c) => {
            const n = c.charCodeAt(0);
            return n >= 32 && n !== 127;
          }),
        "Display name contains unsupported characters",
      )
      .optional(),
    city: z.string().trim().max(100).nullable(),
    preferredLanguage: z.enum(["en", "hi", "gu", "mr"]),
  })
  .strict();

export type PatientProfileInput = z.infer<typeof profileInput>;

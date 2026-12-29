import { z } from "zod";
// Accept six ASCII, Devanagari, or Gujarati digits and store canonical ASCII.
// This only validates syntax, not a postal code's existence or deliverability.
export const trainingPin = z
  .string()
  .max(6)
  .transform((value) =>
    value.replace(/[०-९૦-૯]/g, (digit) =>
      String(digit.charCodeAt(0) - (digit >= "૦" ? 0x0ae6 : 0x0966)),
    ),
  )
  .pipe(z.string().regex(/^[1-9][0-9]{5}$/));

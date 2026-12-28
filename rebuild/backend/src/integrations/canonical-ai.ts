import { Router } from "express";
import { requireAuth } from "../accounts/auth.js";
import { platformHelpLimiter, platformHelpHandler } from "./integrations.js";

// Exact alias for the existing opt-in fixed-topic Gemini preview. No second
// provider call, no independent rate bucket, no new permissions or prompt model.
export const canonicalAi = Router({ caseSensitive: true, strict: true });
canonicalAi.post(
  "/platform-help",
  requireAuth,
  platformHelpLimiter,
  platformHelpHandler,
);

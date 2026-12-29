import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { current, requireAuth } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { fail, send } from "../http/errors.js";
import { geminiHelpPreview, helpTopic } from "../integrations/gemini-help.js";
export const productionHelp = Router();
productionHelp.use(requireAuth);
productionHelp.post(
  "/gemini",
  (req, _res, next) => {
    const user = current(req, "super_admin");
    if (
      user.isDemo ||
      !user.emailVerified ||
      user.mustRotatePassword ||
      !config.ENABLE_CLIENT_GEMINI_HELP ||
      config.PRODUCTION_PROFILE !== "restricted_scheduling"
    )
      fail(403, "Approved client platform help unavailable");
    next();
  },
  rateLimit({
    windowMs: 60000,
    limit: 3,
    keyGenerator: () => "client-help-global",
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
  async (req, res) => {
    const input = z
      .object({ topic: helpTopic, confirmProviderRequest: z.literal(true) })
      .strict()
      .parse(req.body);
    const result = await geminiHelpPreview(input.topic, {
      apiKey: config.GEMINI_API_KEY!,
      model: config.GEMINI_MODEL!,
      client: true,
    });
    send(res, result);
  },
);

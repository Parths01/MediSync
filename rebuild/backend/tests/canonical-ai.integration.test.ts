import { test, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";
import { auth } from "../src/accounts/auth.js";
import { integrations } from "../src/integrations/integrations.js";
import { canonicalAi } from "../src/integrations/canonical-ai.js";
import { config } from "../src/config/config.js";
import { pool } from "../src/db/database.js";
import { errorHandler } from "../src/http/errors.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic integration only");
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/v1/auth", auth);
app.use("/api/v1/integrations", integrations);
app.use("/api/v1/ai", canonicalAi);
app.use(errorHandler);
const admin = request.agent(app),
  patient = request.agent(app),
  legacy = "/api/v1/integrations/ai/help-preview",
  canonical = "/api/v1/ai/platform-help";
after(() => pool.end());
test("canonical and original help preview share auth, unavailable behavior and quota; no provider call or account text", async () => {
  const originalFetch = globalThis.fetch;
  let providerCalls = 0;
  globalThis.fetch = async () => {
    providerCalls++;
    throw Error("Unexpected external call");
  };
  try {
    for (const [agent, role] of [
      [admin, "super_admin"],
      [patient, "patient"],
    ] as const)
      assert.equal(
        (
          await agent
            .post("/api/v1/auth/login")
            .set("Origin", config.CLIENT_URL)
            .send({
              email: role + "@demo.invalid",
              password: process.env.DEMO_PASSWORD,
            })
        ).status,
        200,
      );
    const body = { topic: "privacy", confirmProviderRequest: true };
    const post = (agent: typeof admin, path: string, value: unknown) =>
      agent.post(path).set("Origin", config.CLIENT_URL).send(value);
    for (const path of [legacy, canonical]) {
      assert.equal((await request(app).post(path).send(body)).status, 401);
      assert.equal((await post(patient, path, body)).status, 403);
    }
    // Exact response bodies, not just response codes.
    const a = await post(admin, legacy, body),
      b = await post(admin, canonical, body);
    assert.equal(a.status, 503);
    assert.equal(b.status, 503);
    assert.deepEqual(b.body, a.body);
    const rejected = await post(admin, canonical, {
      ...body,
      symptoms: "SYNTHETIC PRIVATE BODY",
      confirmProviderRequest: true,
    });
    assert.equal(rejected.status, 400);
    assert.ok(
      !JSON.stringify(rejected.body).includes("SYNTHETIC PRIVATE BODY"),
    );
    assert.ok(!JSON.stringify(a.body).includes("GEMINI_API_KEY"));
    // Two old/new valid attempts plus one malformed canonical attempt consume one
    // combined per-account budget. Fourth attempt via the old alias is blocked.
    const rate = await post(admin, legacy, body);
    assert.equal(rate.status, 429);
    assert.equal(rate.body.message, "Gemini preview rate limit reached");
    assert.equal(providerCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

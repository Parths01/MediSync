import { createServer as createHttpServer } from "node:http";
import { attachDemoRealtime } from "./messaging/demo-realtime.js";
import { startDemoArticlePublication } from "./content/editorial-extended.js";
import { startDemoReminderDelivery } from "./messaging/inapp-delivery.js";
import { createServer } from "node:https";
import { createApp } from "./app.js";
import { config } from "./config/config.js";
import { pool } from "./db/database.js";
import {
  productionHttpsOptions,
  verifyProductionDatabase,
  ProductionGateError,
} from "./production/production-preflight.js";

async function start() {
  if (config.DEMO_QUEUE_ROLE === "worker")
    throw Error("Use isolated demo queue worker entrypoint");
  const app = createApp();
  let realtime: ReturnType<typeof attachDemoRealtime> = null;
  const server =
    config.NODE_ENV === "production"
      ? await (async () => {
          await verifyProductionDatabase();
          const options = await productionHttpsOptions();
          // Direct TLS, no trust in externally supplied forwarded protocol/IP.
          return createServer(options, app).listen(
            config.PORT,
            config.BIND_HOST,
            () => console.log("Restricted account HTTPS listener ready"),
          );
        })()
      : (() => {
          const httpServer = createHttpServer(app);
          realtime = attachDemoRealtime(httpServer);
          return httpServer.listen(config.PORT, config.BIND_HOST, () =>
            console.log("MediSync API listening on port " + config.PORT),
          );
        })();
  const stopDelivery = startDemoReminderDelivery(),
    stopPublication = startDemoArticlePublication();
  let stopping = false;
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => {
      if (stopping) return;
      stopping = true;
      stopDelivery();
      stopPublication();
      const finish = () => void pool.end().finally(() => process.exit(0));
      if (realtime) void realtime.close().finally(finish);
      else server.close(finish);
    });
}
start().catch(async (error) => {
  // Do not print raw database errors, certificate bytes or secret paths.
  console.error(
    "MediSync startup refused:",
    error instanceof ProductionGateError
      ? error.message
      : "configuration, TLS, database or listener preflight failed",
  );
  await pool.end().catch(() => {});
  process.exitCode = 1;
});

import { startDemoArticlePublication } from "./editorial-extended.js";
import { startDemoReminderDelivery } from "./inapp-delivery.js";
import { createServer } from "node:https";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { pool } from "./database.js";
import {
  productionHttpsOptions,
  verifyProductionDatabase,
  ProductionGateError,
} from "./production-preflight.js";

async function start() {
  const app = createApp();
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
      : app.listen(config.PORT, config.BIND_HOST, () =>
          console.log("MediSync API listening on port " + config.PORT),
        );
  const stopDelivery = startDemoReminderDelivery(),
    stopPublication = startDemoArticlePublication();
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.on(signal, () => {
      stopDelivery();
      stopPublication();
      server.close(() => pool.end().finally(() => process.exit(0)));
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

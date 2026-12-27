import { createApp } from "./app.js";
import { config } from "./config.js";
import { pool } from "./database.js";
const server = createApp().listen(config.PORT, config.BIND_HOST, () =>
  console.log("MediSync API listening on port " + config.PORT),
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () =>
    server.close(() => pool.end().finally(() => process.exit(0))),
  );

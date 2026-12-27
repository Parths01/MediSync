import { createApp } from "./app.js";
import { config } from "./config.js";
import { pool } from "./database.js";
const server = createApp().listen(config.PORT, "127.0.0.1", () =>
  console.log("MediSync API listening on port " + config.PORT),
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () =>
    server.close(() => pool.end().finally(() => process.exit(0))),
  );

import { startDemoQueueWorker } from "./demo-queue.js";
import { pool } from "../db/database.js";
async function main() {
  const worker = await startDemoQueueWorker();
  console.log("Isolated synthetic queue worker ready");
  let closing = false;
  for (const signal of ["SIGTERM", "SIGINT"] as const)
    process.on(signal, () => {
      if (closing) return;
      closing = true;
      void worker
        .close()
        .then(() => pool.end())
        .then(() => process.exit(0))
        .catch(() => process.exit(1));
    });
}
void main().catch(async () => {
  console.error("Local demo queue worker startup refused");
  await pool.end().catch(() => {});
  process.exitCode = 1;
});

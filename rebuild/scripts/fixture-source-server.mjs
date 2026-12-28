// Local-only deterministic fictional source for the operator-run refresh
// scheduler. No disk paths, private records, external URLs or credentials.
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { expandedDataset, validateExpanded } from "./expanded-dataset.mjs";
export function createFixtureServer(referenceDate, env = process.env) {
  if (
    !["development", "test"].includes(env.NODE_ENV) ||
    env.ENABLE_DEMO_DATA !== "true" ||
    env.DEMO_SOURCE_REFRESH_ACK !== "LOCAL_SYNTHETIC_SOURCE_ONLY"
  )
    throw Error("LOCAL_SOURCE_ACK_REQUIRED");
  const checked = validateExpanded(expandedDataset(referenceDate));
  if (!checked.ok) throw Error("SOURCE_GENERATION_FAILED");
  const body = Buffer.from(JSON.stringify(checked.manifest));
  const server = createServer(
    { requestTimeout: 5000, headersTimeout: 4000, maxHeaderSize: 8192 },
    (req, res) => {
      const address = req.socket.remoteAddress;
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Connection", "close");
      if (
        address !== "127.0.0.1" ||
        req.method !== "GET" ||
        req.url !== "/medisync-expanded-fixture.json" ||
        req.headers.authorization ||
        req.headers.cookie
      ) {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end('{"ok":false,"code":"SOURCE_ROUTE_UNAVAILABLE"}');
        return;
      }
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": body.length,
      });
      res.end(body);
    },
  );
  server.maxConnections = 8;
  server.setTimeout(5000, (socket) => socket.destroy());
  return server;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  let server;
  try {
    if (process.argv.length !== 4) throw Error("USAGE");
    const port = Number(process.argv[2]);
    if (!Number.isInteger(port) || port < 1024 || port > 65535)
      throw Error("PORT_CONFIG");
    server = createFixtureServer(process.argv[3]);
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", resolve);
    });
    console.log(
      JSON.stringify({
        status: "loopback_fixture_ready",
        source: "local_synthetic_fixture_http",
        port,
      }),
    );
    for (const sig of ["SIGINT", "SIGTERM"])
      process.once(sig, () => server.close());
  } catch {
    server?.close();
    console.error(
      JSON.stringify({ ok: false, code: "LOCAL_FIXTURE_SOURCE_FAILED" }),
    );
    process.exitCode = 1;
  }
}

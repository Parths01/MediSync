import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const routes = [
  "/",
  "/doctors",
  "/hospitals",
  "/pharmacy",
  "/laboratory",
  "/help",
  "/reviews",
  "/emergency",
].sort();
const cachePaths = [
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/icon-maskable-512.png",
  "/assets/medisync-mark.svg",
  "/offline.css",
  "/offline.html",
].sort();

test("actual two-version public service worker waits for explicit update and never reloads a private page", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const current = readFileSync(
    new URL("../public/sw.js", import.meta.url),
    "utf8",
  );
  const previous = current.replace(
    "medisync-public-offline-v2",
    "medisync-public-offline-fixture-v1",
  );
  expect(previous !== current).toBeTruthy();
  let updated = false;
  const upstreamOrigin = new URL(base).origin;
  // Isolated loopback fixture, serving the application's actual worker code and proxying its actual public app/static assets.
  // The first worker differs only by cache version. No simulated registration, activation or reload behavior.
  const server = createServer(async (req, res) => {
    try {
      const target = new URL(req.url || "/", upstreamOrigin);
      if (target.origin !== upstreamOrigin) {
        res.writeHead(400);
        res.end();
        return;
      }
      if (target.pathname === "/sw.js") {
        res.writeHead(200, {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": "no-store",
          "Service-Worker-Allowed": "/",
        });
        res.end(updated ? current : previous);
        return;
      }
      const method = req.method || "GET";
      const chunks: Buffer[] = [];
      if (method !== "GET" && method !== "HEAD")
        for await (const chunk of req) chunks.push(Buffer.from(chunk));
      const headers: Record<string, string> = {};
      for (const name of ["accept", "content-type", "origin"]) {
        const value = req.headers[name];
        if (typeof value === "string") headers[name] = value;
      }
      const upstream = await fetch(target, {
        method,
        headers,
        redirect: "manual",
        ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
      });
      const out: Record<string, string> = {};
      for (const name of [
        "content-type",
        "cache-control",
        "etag",
        "location",
      ]) {
        const value = upstream.headers.get(name);
        if (value) out[name] = value;
      }
      res.writeHead(upstream.status, out);
      res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      res.writeHead(502);
      res.end("Local fixture unavailable");
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("Local fixture failed");
  const fixture = "http://127.0.0.1:" + address.port;
  const context = await browser.newContext({
    serviceWorkers: "allow",
    viewport: { width: 1440, height: 900 },
  });
  try {
    const page = await context.newPage();
    await page.goto(fixture + "/");
    await expect(
      page.getByRole("heading", { name: /your health/i, level: 1 }),
    ).toBeVisible({ timeout: 20_000 });
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await expect
      .poll(
        () => page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
        { timeout: 20_000 },
      )
      .toBe(true);
    await page.evaluate(() => {
      (window as Window & { incumbent?: ServiceWorker | null }).incumbent =
        navigator.serviceWorker.controller;
    });
    expect(
      await page.evaluate(async () =>
        Object.keys(
          Object.fromEntries((await caches.keys()).map((k) => [k, true])),
        ),
      ),
    ).toContain("medisync-public-offline-fixture-v1");
    let fullNavigations = 0;
    page.on("request", (r) => {
      if (r.isNavigationRequest() && r.frame() === page.mainFrame())
        fullNavigations++;
    });
    updated = true;
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) throw Error("Worker missing");
      await registration.update();
    });
    const apply = page.getByRole("button", {
      name: "Apply public update",
      exact: true,
    });
    await expect(apply).toBeVisible({ timeout: 20_000 });
    await expect
      .poll(
        () =>
          page.evaluate(async () =>
            Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
          ),
        { timeout: 15_000 },
      )
      .toBe(true);
    expect(
      await page.evaluate(
        () =>
          navigator.serviceWorker.controller ===
          (window as Window & { incumbent?: ServiceWorker | null }).incumbent,
      ),
    ).toBeTruthy();
    expect(fullNavigations).toBe(0);
    // A direct message from an actual private navigation must also be refused by the waiting worker.
    // Keep the public incumbent page alive; the private page is a separate same-origin window client.
    const privatePage = await context.newPage();
    try {
      await privatePage.goto(fixture + "/login");
      await expect(
        privatePage.getByRole("heading", { name: "Welcome back", exact: true }),
      ).toBeVisible();
      await privatePage.evaluate(async () => {
        const waiting = (await navigator.serviceWorker.getRegistration())
          ?.waiting;
        if (!waiting)
          throw Error("Waiting worker missing before private message");
        waiting.postMessage({ type: "SKIP_WAITING" });
      });
      // Give the message event a chance to run; verify both the waiting state and incumbent identity.
      await privatePage.waitForTimeout(1000);
      expect(
        await privatePage.evaluate(
          async () =>
            (await navigator.serviceWorker.getRegistration())?.waiting?.state,
        ),
      ).toBe("installed");
      expect(
        await page.evaluate(
          () =>
            navigator.serviceWorker.controller ===
            (window as Window & { incumbent?: ServiceWorker | null }).incumbent,
        ),
      ).toBeTruthy();
    } finally {
      await privatePage.close();
    }
    // A waiting update is not presented on private login or workspace views.
    await page
      .locator("header")
      .getByRole("link", { name: "Sign in", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Welcome back", exact: true }),
    ).toBeVisible();
    await expect(apply).toHaveCount(0);
    expect(
      await page.evaluate(
        () =>
          navigator.serviceWorker.controller ===
          (window as Window & { incumbent?: ServiceWorker | null }).incumbent,
      ),
    ).toBeTruthy();
    await page.locator("header .logo").click();
    await expect(
      page.getByRole("heading", { name: /your health/i, level: 1 }),
    ).toBeVisible();
    await expect(apply).toBeVisible({ timeout: 15_000 });
    expect(fullNavigations).toBe(0);
    const navigation = page.waitForEvent("framenavigated", {
      predicate: (frame) =>
        frame === page.mainFrame() && frame.url() === fixture + "/",
      timeout: 20_000,
    });
    await apply.click();
    await navigation;
    await expect(
      page.getByRole("heading", { name: /your health/i, level: 1 }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(apply).toHaveCount(0);
    expect(fullNavigations).toBe(1);
    const contents = await page.evaluate(async () => {
      const keys = (await caches.keys()).filter((k) =>
        k.startsWith("medisync-public-offline-"),
      );
      const paths: string[] = [];
      for (const key of keys)
        for (const req of await (await caches.open(key)).keys())
          paths.push(new URL(req.url).pathname);
      return { keys, paths: paths.sort() };
    });
    expect(contents.keys).toEqual(["medisync-public-offline-v2"]);
    expect(contents.paths).toEqual(cachePaths);
  } finally {
    await context.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("educational SEO sitemap contains only public canonical pages and structured data disappears on private navigation", async ({
  page,
}) => {
  test.setTimeout(45_000);
  await page.goto(base);
  await expect(
    page.getByRole("heading", { name: /your health/i, level: 1 }),
  ).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "index,follow",
  );
  const json = page.locator("script#medisync-public-structured-data");
  await expect(json).toHaveCount(1);
  const schema = JSON.parse((await json.textContent()) || "{}");
  expect(
    schema["@graph"].map((node: { ["@type"]: string }) => node["@type"]),
  ).toEqual(["WebSite", "WebPage"]);
  expect(schema["@graph"][1].url).toBe(new URL(base).origin + "/");
  expect(schema["@graph"][0].description).toContain(
    "No actual clinical or financial service",
  );
  const sitemap = await page.request.get(base + "/sitemap.xml");
  expect(sitemap.ok()).toBeTruthy();
  expect(sitemap.headers()["content-type"]).toMatch(/xml/i);
  const xml = await sitemap.text();
  const found = await page.evaluate(
    (value) =>
      Array.from(
        new DOMParser()
          .parseFromString(value, "application/xml")
          .querySelectorAll("loc"),
      )
        .map((n) => new URL(n.textContent || "").pathname)
        .sort(),
    xml,
  );
  expect(found).toEqual(routes);
  const robots = await page.request.get(base + "/robots.txt");
  expect(robots.ok()).toBeTruthy();
  const directives = await robots.text();
  expect(directives).toContain("Disallow: /dashboard");
  expect(directives).toContain("Disallow: /api/");
  expect(directives).toMatch(/Sitemap: https?:\/\/[^\s]+\/sitemap\.xml/);
  await page
    .locator("header")
    .getByRole("link", { name: "Sign in", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Welcome back", exact: true }),
  ).toBeVisible();
  await expect(json).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex,nofollow,noarchive",
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  // Unknown capability is also fail-closed (no metadata or indexing).
  await page.route("**/api/v1/system/capabilities", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        success: false,
        message: "Unavailable",
        data: null,
      }),
    }),
  );
  await page.goto(base);
  await expect(
    page.getByRole("heading", { name: "Service unavailable", exact: true }),
  ).toBeVisible();
  await expect(json).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex,nofollow,noarchive",
  );
});

test("restricted production SEO is nonindexable and exposes no educational sitemap", async ({
  browser,
}) => {
  const prod = process.env.PROD_TEST_URL;
  test.skip(!prod, "Requires actual restricted production HTTPS fixture.");
  if (!prod) return;
  const url = new URL(prod);
  expect(url.protocol).toBe("https:");
  const context = await browser.newContext({
    ignoreHTTPSErrors:
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
      process.env.PROD_TEST_IGNORE_TLS === "1",
  });
  try {
    const page = await context.newPage();
    await page.goto(prod);
    await expect(
      page.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex,nofollow,noarchive",
    );
    await expect(page.locator("#medisync-public-structured-data")).toHaveCount(
      0,
    );
    await expect(page.locator('link[rel="manifest"]')).toHaveCount(0);
    const sitemap = await page.request.get(prod + "/sitemap.xml");
    expect(sitemap.status()).toBe(404);
    expect(sitemap.headers()["x-robots-tag"]).toContain("noindex");
    const robots = await page.request.get(prod + "/robots.txt");
    expect(robots.ok()).toBeTruthy();
    expect(await robots.text()).toMatch(/Disallow:\s*\/\s*(?:\r?\n|$)/);
    expect(await robots.text()).not.toContain("Sitemap:");
  } finally {
    await context.close();
  }
});

test("legacy routes preserve authenticated navigation and never grant old clinical or admin access", async ({
  page,
}) => {
  const pw = process.env.DEMO_PASSWORD;
  if (!pw) throw Error("Synthetic fixture only");
  await page.goto(
    base + "/history?patientId=999&return=https://invalid.example#old",
  );
  await expect(page).toHaveURL(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(base + "/dashboard/records");
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
  await page.goto(base + "/profile?userId=999");
  await expect(page).toHaveURL(base + "/dashboard/profile");
  await page.goto(base + "/appointments/new?doctor_id=999");
  await expect(page).toHaveURL(base + "/dashboard/doctors");
  await page.goto(base + "/admin/reports");
  await expect(
    page.getByRole("heading", { name: "Legacy service unavailable" }),
  ).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex,nofollow,noarchive",
  );
  await page.goto(base + "/symptoms");
  await expect(
    page.getByRole("heading", { name: "Legacy service unavailable" }),
  ).toBeVisible();
  await page.goto(base + "/ai-assistant");
  await expect(
    page.getByRole("heading", { name: "Legacy service unavailable" }),
  ).toBeVisible();
  await page.goto(base + "/contact");
  await expect(page).toHaveURL(base + "/help");
});

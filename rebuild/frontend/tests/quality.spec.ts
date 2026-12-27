import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";

const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;
const widths = [320, 375, 390, 414, 768, 1024, 1280, 1440, 1920];
const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
function report(name: string, value: unknown) {
  mkdirSync("ci-previews", { recursive: true });
  writeFileSync(
    "ci-previews/" + name + ".json",
    JSON.stringify(value, null, 2),
  );
}
async function login(page: Page, role: string) {
  if (!password)
    throw Error("DEMO_PASSWORD required for isolated synthetic QA.");
  await page.goto(base + "/login");
  await page.getByLabel("Email address").fill(role + "@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /hello, demo/i, level: 1 }),
  ).toBeVisible({ timeout: 20_000 });
}
async function screenWidth(page: Page, width: number) {
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  return await page.evaluate(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    const scrollWidth = document.documentElement.scrollWidth;
    const offenders =
      scrollWidth > innerWidth + 1
        ? Array.from(document.querySelectorAll("body *"))
            .map((element) => ({
              element,
              box: element.getBoundingClientRect(),
            }))
            .filter(({ box }) => box.width > 0 && box.right > innerWidth + 1)
            .sort((a, b) => b.box.right - a.box.right)
            .slice(0, 12)
            .map(({ element, box }) => ({
              tag: element.tagName,
              className:
                typeof element.className === "string" ? element.className : "",
              right: Math.round(box.right),
              width: Math.round(box.width),
            }))
        : [];
    return { width: innerWidth, scrollWidth, offenders };
  });
}

test("nine viewport matrix measures public and patient dashboard layouts, with route metadata privacy", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const results: Array<{
    page: string;
    width: number;
    scrollWidth: number;
    offenders: Array<{
      tag: string;
      className: string;
      right: number;
      width: number;
    }>;
  }> = [];
  await page.goto(base);
  await expect(
    page.getByRole("heading", { name: /your health/i, level: 1 }),
  ).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "index,follow",
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    base + "/",
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    base + "/assets/medisync-social.png",
  );
  for (const width of widths)
    results.push({
      page: "public landing",
      ...(await screenWidth(page, width)),
    });
  await page.goto(base + "/doctors");
  await expect(
    page.getByRole("heading", { name: "Find the right doctor." }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Doctor directory | MediSync demonstration");
  await login(page, "patient");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex,nofollow,noarchive",
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  for (const width of widths)
    results.push({
      page: "synthetic patient overview",
      ...(await screenWidth(page, width)),
    });
  report("responsive-matrix", {
    scope:
      "Actual Chromium document horizontal overflow measurement, not all app pages or device hardware.",
    widths,
    results,
  });
  const overflows = results.filter((r) => r.scrollWidth > r.width + 1);
  expect(overflows, "Measured page widths exceeding viewport").toEqual([]);
});

const roles = [
  ["patient", "Health tracking"],
  ["doctor", "Availability"],
  ["hospital_admin", "Hospital intake"],
  ["receptionist", "Appointment queue"],
  ["pharmacist", "Pharmacy requests"],
  ["lab_technician", "Lab requests"],
  ["ambulance_operator", "Emergency training"],
  ["insurance_manager", "Insurance requests"],
  ["support_executive", "Support demo queue"],
  ["super_admin", "Review moderation"],
] as const;
test("all ten demo roles have scoped navigation, keyboard focus and measured WCAG A/AA axe results", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const results: Array<{
    role: string;
    passes: number;
    incomplete: number;
    violations: Array<{
      id: string;
      impact: string | null | undefined;
      help: string;
      nodes: Array<{ target: unknown; failureSummary: string | undefined }>;
    }>;
  }> = [];
  for (const [role, expected] of roles) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    try {
      const page = await context.newPage();
      await login(page, role);
      const nav = page.getByRole("navigation", {
        name: "Workspace navigation",
      });
      await expect(
        nav.getByRole("link", { name: expected, exact: true }),
      ).toBeVisible();
      if (role !== "patient")
        await expect(
          nav.getByRole("link", { name: "Health tracking", exact: true }),
        ).toHaveCount(0);
      if (role !== "super_admin")
        await expect(
          nav.getByRole("link", { name: "Review moderation", exact: true }),
        ).toHaveCount(0);
      const skip = page.getByRole("link", {
        name: "Skip to content",
        exact: true,
      });
      await skip.focus();
      await expect(skip).toBeFocused();
      await skip.press("Enter");
      await expect(page.getByRole("main")).toBeFocused();
      // Desktop axe runs on current actual synthetic role overview, with no exclusions.
      const axe = await new AxeBuilder({ page }).withTags(tags).analyze();
      expect(axe.passes.length).toBeGreaterThan(0);
      results.push({
        role,
        passes: axe.passes.length,
        incomplete: axe.incomplete.length,
        violations: axe.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            failureSummary: n.failureSummary,
          })),
        })),
      });
      await page.setViewportSize({ width: 390, height: 844 });
      const open = page.getByRole("button", { name: "Open menu", exact: true });
      await open.focus();
      await open.press("Enter");
      await expect(
        nav.getByRole("link", { name: expected, exact: true }),
      ).toBeVisible();
      await expect(open).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Escape");
      await expect(open).toHaveAttribute("aria-expanded", "false");
      await expect(open).toBeFocused();
      report("role-accessibility", {
        scope:
          "Automated axe WCAG2.0/2.1 A/AA overview scans only; not certification; no excluded nodes/rules. Keyboard skip/menu focus checks for all fixtures.",
        tags,
        results,
      });
    } finally {
      await context.close().catch(() => {});
    }
  }
  const highImpact = results.flatMap((r) =>
    r.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({ role: r.role, id: v.id, nodes: v.nodes })),
  );
  expect(
    highImpact,
    "Measured serious or critical role overview violations",
  ).toEqual([]);
});

test("educational public-only PWA has an install manifest, exact cache allowlist and no private offline fallback", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ serviceWorkers: "allow" });
  try {
    const page = await context.newPage();
    await page.goto(base);
    await expect(
      page.getByRole("heading", { name: /your health/i, level: 1 }),
    ).toBeVisible();
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      "/manifest.webmanifest",
    );
    const install = await page.evaluate(async () => {
      const manifest = await fetch("/manifest.webmanifest", {
        credentials: "omit",
        cache: "no-store",
      }).then((r) => r.json());
      await navigator.serviceWorker.ready;
      return {
        display: manifest.display,
        icons: manifest.icons.map((i: { sizes: string; purpose: string }) => ({
          sizes: i.sizes,
          purpose: i.purpose,
        })),
      };
    });
    expect(install.display).toBe("standalone");
    expect(install.icons).toEqual(
      expect.arrayContaining([
        { sizes: "192x192", purpose: "any" },
        { sizes: "512x512", purpose: "any" },
        { sizes: "512x512", purpose: "maskable" },
      ]),
    );
    await expect
      .poll(
        () => page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
        { timeout: 20_000 },
      )
      .toBe(true);
    await login(page, "patient");
    // Load actual authenticated routes before inspecting cache: no private HTML, API or auth data may appear.
    const privateResponse = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/medical-records") &&
        r.request().method() === "GET",
    );
    await page.goto(base + "/dashboard/records");
    await expect(
      page.getByRole("heading", {
        name: "Your personal health notes.",
        exact: true,
      }),
    ).toBeVisible();
    expect((await privateResponse).ok()).toBeTruthy();
    const entries = await page.evaluate(async () => {
      const keys = (await caches.keys()).filter((k) =>
        k.startsWith("medisync-public-offline-"),
      );
      const paths: string[] = [];
      for (const key of keys) {
        for (const request of await (await caches.open(key)).keys())
          paths.push(new URL(request.url).pathname);
      }
      return { keys, paths: paths.sort() };
    });
    const allow = [
      "/assets/icon-192.png",
      "/assets/icon-512.png",
      "/assets/icon-maskable-512.png",
      "/assets/medisync-mark.svg",
      "/offline.css",
      "/offline.html",
    ].sort();
    expect(entries.keys.length).toBe(1);
    expect(entries.paths).toEqual(allow);
    await context.setOffline(true);
    await page.goto(base + "/doctors");
    await expect(
      page.getByRole("heading", { name: "You're offline.", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        /No\s+personal records, account information or health data are stored/,
      ),
    ).toBeVisible();
    let privateNavigationFailed = false;
    try {
      await page.goto(base + "/dashboard/records", {
        waitUntil: "domcontentloaded",
        timeout: 10_000,
      });
    } catch {
      privateNavigationFailed = true;
    }
    expect(privateNavigationFailed).toBeTruthy();
    await context.setOffline(false);
    report("pwa-safety", {
      scope:
        "Educational demo public-only install manifest and service-worker cache; no push, private offline access or installation prompt certification.",
      install,
      entries,
      offlinePublicFallback: true,
      privateOfflineNavigationFailed: privateNavigationFailed,
    });
  } finally {
    await context.close().catch(() => {});
  }
});

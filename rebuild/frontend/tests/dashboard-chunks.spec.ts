import { test, expect } from "@playwright/test";
import {
  existsSync,
  readFileSync,
  statSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { resolve } from "node:path";

type ManifestEntry = {
  file: string;
  imports?: string[];
  dynamicImports?: string[];
  name?: string;
  isEntry?: boolean;
  isDynamicEntry?: boolean;
};
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";

test("compiled public landing defers dashboard feature chunks until authenticated route navigation", async ({
  page,
}) => {
  test.setTimeout(90000);
  const dist = existsSync(resolve("frontend/dist/.vite/manifest.json"))
    ? resolve("frontend/dist")
    : resolve("dist");
  const manifest: Record<string, ManifestEntry> = JSON.parse(
    readFileSync(resolve(dist, ".vite/manifest.json"), "utf8"),
  );
  const dashboardNames = [
    "training-invoice-branch-tools",
    "provider-extended-tools",
    "admin-operations-control-tools",
    "descriptive-health-tools",
    "family-reminder-completion",
    "cart-package-tools",
    "security-vaccination-tools",
    "supply-assignment-tools",
    "hospital-administration-tools",
    "record-draft-tools",
    "insurance-policy-tools",
    "readiness-billing-tools",
    "admin-report-tools",
    "realtime-tools",
    "profile-extended-tools",
    "calendar-checkin-tools",
    "operational-extended-tools",
    "inapp-delivery-tools",
    "patient-extended-tools",
    "advanced-search-tools",
  ];
  const findSource = (name: string) =>
    Object.keys(manifest).find((key) => manifest[key].name === name)!;
  const entryKey = Object.keys(manifest).find((key) => manifest[key].isEntry)!;
  const demoKey = Object.keys(manifest).find(
    (key) => manifest[key].name === "demo-app" && manifest[key].isDynamicEntry,
  )!;
  expect(manifest[entryKey]?.isEntry).toBe(true);
  expect(manifest[demoKey]?.isDynamicEntry).toBe(true);
  const staticClosure = new Set<string>();
  function visit(key: string) {
    if (staticClosure.has(key)) return;
    staticClosure.add(key);
    for (const dep of manifest[key]?.imports ?? []) visit(dep);
  }
  visit(entryKey);
  visit(demoKey);
  const lazyFiles = dashboardNames.map((name) => {
    const key = findSource(name);
    expect(manifest[key]?.isDynamicEntry, name).toBe(true);
    expect(staticClosure.has(key), name).toBe(false);
    return manifest[key].file;
  });
  const initialFiles = [
    ...new Set([...staticClosure].map((key) => manifest[key].file)),
  ];
  const scriptRequests = new Set<string>();
  page.on("response", (r) => {
    const u = new URL(r.url());
    if (
      u.origin === new URL(base).origin &&
      u.pathname.endsWith(".js") &&
      r.ok()
    )
      scriptRequests.add(u.pathname.slice(1));
  });
  await page.goto(base);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /Your Health.*Connected.*Simplified/i,
    }),
  ).toBeVisible();
  // Wait for a real populated landing marker; there is no artificial route or mock network.
  await expect(page.locator('[data-landing-section="stats"]')).toBeVisible();
  expect(scriptRequests.has(manifest[demoKey].file)).toBe(true);
  expect(lazyFiles.filter((f) => scriptRequests.has(f))).toEqual([]);
  const publicFiles = [...scriptRequests];
  const password = process.env.DEMO_PASSWORD;
  if (!password)
    throw Error("DEMO_PASSWORD required for synthetic chunk navigation");
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await expect(nav).toBeVisible();
  const health = ["descriptive-health-tools", "patient-extended-tools"].map(
    (n) => manifest[findSource(n)].file,
  );
  expect(health.filter((f) => scriptRequests.has(f))).toEqual([]);
  await nav.getByRole("link", { name: "Health tracking", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "Descriptive health tracking and period comparison",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Health tracking goals", exact: true }),
  ).toBeVisible();
  expect(health.filter((f) => scriptRequests.has(f))).toEqual(health);
  await expect(nav).toBeVisible();
  const bytes = (paths: string[]) =>
    paths.reduce((sum, path) => sum + statSync(resolve(dist, path)).size, 0);
  const report = {
    scope:
      "Compiled local educational landing and synthetic patient health route; uncompressed JS asset sizes, not network-transfer or Lighthouse metrics",
    eagerPublicStaticGraphBytes: bytes(initialFiles),
    observedPublicScriptAssetBytes: bytes(publicFiles),
    demoAppChunkBytes: statSync(resolve(dist, manifest[demoKey].file)).size,
    deferredDashboardModules: lazyFiles.length,
    deferredDashboardModuleBytes: bytes([...new Set(lazyFiles)]),
    healthRouteChunks: health.map((file) => ({
      file,
      bytes: statSync(resolve(dist, file)).size,
    })),
  };
  mkdirSync("ci-previews", { recursive: true });
  writeFileSync(
    "ci-previews/dashboard-chunks.json",
    JSON.stringify(report, null, 2),
  );
});

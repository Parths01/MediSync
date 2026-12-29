import { test, expect, type Page } from "@playwright/test";
const base = process.env.CLIENT_V2_TEST_URL || process.env.SCHED_TEST_URL;
test.setTimeout(90000);
test.use({ actionTimeout: 15000 });

test.skip(!base, "Requires an isolated local frontend preview.");
if (process.env.CLIENT_V2_CHROMIUM)
  test.use({
    launchOptions: {
      executablePath: process.env.CLIENT_V2_CHROMIUM,
      args: ["--no-sandbox"],
    },
  });
const today = new Date();
const future = new Date(today.getTime() + 86400000 * 2);
future.setUTCHours(10, 0, 0, 0);
const past = new Date(today.getTime() - 86400000 * 3);
const booking = (start: Date, id: string, name: string) => ({
  id,
  slotId: "slot-" + id,
  providerId: "provider-1",
  publicName: name,
  city: "Pune",
  startsAt: start.toISOString(),
  endsAt: new Date(start.getTime() + 1800000).toISOString(),
  status: "BOOKED",
  providerAvailable: true,
  createdAt: today.toISOString(),
});
async function setup(
  page: Page,
  role: "patient" | "super_admin",
  options: { error?: boolean; rotate?: boolean; help?: boolean } = {},
) {
  const urls: string[] = [];
  const posts: unknown[] = [];
  const b = new URL(base!);
  expect(["localhost", "127.0.0.1", "[::1]"].includes(b.hostname)).toBe(true);
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(
      /^\/api\/v1/,
      "",
    );
    urls.push(path);
    const json = (data: unknown) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data }),
      });
    switch (path) {
      case "/system/capabilities":
        return json({
          mode: "restricted_scheduling",
          production: true,
          clinicalEnabled: false,
          schedulingEnabled: true,
          signupEnabled: false,
          demoEnabled: false,
          clientGeminiHelpEnabled: options.help === false ? undefined : true,
          message: "Administrative coordination only.",
        });
      case "/auth/me":
        return json({
          id: 1,
          email: "fixture@example.invalid",
          displayName:
            role === "patient" ? "Sample Patient" : "Sample Administrator",
          role,
          isDemo: false,
          emailVerified: true,
          mustRotatePassword: options.rotate === true,
        });
      case "/auth/sessions":
      case "/auth/login-history":
        return json([]);
      case "/scheduling/me/bookings":
        if (options.error)
          return route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({ success: false, message: "Unavailable" }),
          });
        return json([
          booking(future, "future", "Sample Provider"),
          booking(past, "past", "Earlier Provider"),
        ]);
      case "/scheduling/providers":
        return json([
          { id: "provider-1", publicName: "Sample Provider", city: "Pune" },
        ]);
      case "/scheduling/admin/providers":
        return json([
          {
            id: "provider-1",
            publicName: "Sample Provider",
            city: "Pune",
            status: "APPROVED",
            reviewedAt: past.toISOString(),
          },
          {
            id: "provider-2",
            publicName: "Pending Provider",
            city: "Mumbai",
            status: "PENDING",
            reviewedAt: null,
          },
        ]);
      case "/scheduling/admin/audit-summary":
        return json([
          { action: "BOOKING_CREATED", count: 4 },
          { action: "BOOKING_CANCELLED", count: 1 },
        ]);
      case "/platform-help/gemini":
        posts.push(route.request().postDataJSON());
        return json({
          provider: "gemini",
          topic: "navigation",
          title: "Fixture help",
          body: "Reviewed platform navigation instructions.",
        });
      default:
        return route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({
            success: false,
            message: "Unlisted fixture route",
          }),
        });
    }
  });
  await page.goto(base!);
  return { urls, posts };
}
const nav = (page: Page) =>
  page.getByRole("navigation", { name: "Account portal navigation" });
test("patient client V2 uses returned booking records, navigates and fits desktop/mobile", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 920 },
    ignoreHTTPSErrors: process.env.SCHED_TEST_IGNORE_TLS === "1",
    timezoneId: "UTC",
  });
  const page = await context.newPage();
  try {
    const { urls } = await setup(page, "patient");
    await expect(page.getByTestId("patient-overview")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Sample Provider", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Earlier Provider", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Your week" }),
    ).toBeVisible();
    await expect(
      page.getByText("No appointment data", { exact: true }),
    ).toHaveCount(0);
    expect(urls).not.toContain("/scheduling/admin/providers");
    expect(urls).not.toContain("/platform-help/gemini");
    if (process.env.CLIENT_V2_SCREENSHOT_DIR)
      await page.screenshot({
        path:
          process.env.CLIENT_V2_SCREENSHOT_DIR +
          "/client-v2-patient-desktop.png",
        fullPage: true,
      });
    await page
      .getByRole("button", { name: "View appointment", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Appointment scheduling" }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("navigation", { name: "Scheduling navigation" })
        .getByRole("button", { name: "My bookings" }),
    ).toHaveAttribute("aria-pressed", "true");
    await nav(page)
      .getByRole("button", { name: "Overview", exact: true })
      .click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      page.getByRole("heading", { name: "Sample Provider", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Your week" }),
    ).not.toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    if (process.env.CLIENT_V2_SCREENSHOT_DIR)
      await page.screenshot({
        path:
          process.env.CLIENT_V2_SCREENSHOT_DIR +
          "/client-v2-patient-mobile.png",
        fullPage: true,
      });
    await nav(page)
      .getByRole("button", { name: "Find providers", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Approved public listings" }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
test("admin V2 only calls authorized aggregate data, exposes bounded Gemini help and audit navigation", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 920 },
    ignoreHTTPSErrors: process.env.SCHED_TEST_IGNORE_TLS === "1",
  });
  const page = await context.newPage();
  try {
    const { urls, posts } = await setup(page, "super_admin");
    await expect(page.getByTestId("admin-overview")).toBeVisible();
    await expect(
      page.getByText("Pending Provider", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Scheduling audit action counts" }),
    ).toBeVisible();
    expect(urls).not.toContain("/scheduling/me/bookings");
    expect(posts).toEqual([]);
    if (process.env.CLIENT_V2_SCREENSHOT_DIR)
      await page.screenshot({
        path:
          process.env.CLIENT_V2_SCREENSHOT_DIR + "/client-v2-admin-desktop.png",
        fullPage: true,
      });
    await page.getByRole("button", { name: "Request Gemini help" }).click();
    await expect(
      page.getByRole("heading", { name: "Fixture help" }),
    ).toBeVisible();
    expect(posts).toEqual([
      { topic: "navigation", confirmProviderRequest: true },
    ]);
    await nav(page)
      .getByRole("button", { name: "Audit summary", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Redacted scheduling audit" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Operator listing review" }),
    ).toHaveCount(0);
  } finally {
    await context.close();
  }
});
test("overview failure is not shown as zero bookings, and password rotation never mounts dashboard", async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    ignoreHTTPSErrors: process.env.SCHED_TEST_IGNORE_TLS === "1",
  });
  try {
    const p = await ctx.newPage();
    await setup(p, "patient", { error: true });
    await expect(
      p.getByText("Unable to load this information right now.").first(),
    ).toBeVisible({ timeout: 15000 });
    await expect(
      p.getByRole("heading", { name: "No upcoming bookings" }),
    ).toHaveCount(0);
    const q = await ctx.newPage();
    const { urls } = await setup(q, "patient", { rotate: true });
    await expect(
      q.getByRole("heading", { name: /password/i }).first(),
    ).toBeVisible();
    await expect(q.getByTestId("patient-overview")).toHaveCount(0);
    expect(urls).not.toContain("/scheduling/me/bookings");
  } finally {
    await ctx.close();
  }
});

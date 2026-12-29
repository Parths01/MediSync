import { test, expect, type Page } from "@playwright/test";
const base = process.env.CLIENT_V2_TEST_URL || process.env.MEDISYNC_TEST_URL;
test.skip(!base, "Requires isolated local preview.");
test.setTimeout(180000);
if (process.env.CLIENT_V2_CHROMIUM)
  test.use({
    launchOptions: {
      executablePath: process.env.CLIENT_V2_CHROMIUM,
      args: ["--no-sandbox"],
    },
  });
async function fixture(page: Page, role?: string) {
  const target = new URL(base!);
  expect(["127.0.0.1", "localhost", "[::1]"].includes(target.hostname)).toBe(
    true,
  );
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const data = (result: unknown) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: result }),
      });
    if (path.endsWith("/system/capabilities"))
      return data({
        mode: "educational_demo",
        production: false,
        clinicalEnabled: false,
        schedulingEnabled: false,
        signupEnabled: true,
        demoEnabled: true,
        message: "Educational demo",
      });
    if (path.endsWith("/auth/me") && role)
      return data({
        id: 1,
        email: "fixture@demo.invalid",
        displayName: "Sample workspace account",
        role,
        isDemo: true,
        emailVerified: true,
      });
    if (path.endsWith("/auth/me") || path.endsWith("/auth/refresh"))
      return route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({
          success: false,
          message: "Authentication required",
        }),
      });
    return route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        success: false,
        message: "Isolated visual check: data unavailable",
      }),
    });
  });
}
async function checkPalette(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() =>
        getComputedStyle(document.documentElement)
          .getPropertyValue("--primary")
          .trim(),
      ),
    )
    .toBe("#2446d8");
}
async function screenshot(page: Page, name: string) {
  if (process.env.CLIENT_V2_SCREENSHOT_DIR)
    await page.screenshot({
      path: process.env.CLIENT_V2_SCREENSHOT_DIR + "/" + name + ".png",
      fullPage: false,
      animations: "disabled",
    });
}
test("flat theme reaches all public route families plus sign-in, recovery, register and verification", async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 920 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  try {
    const page = await ctx.newPage();
    await fixture(page);
    await page.goto(base!);
    await expect(page.locator(".hero-heart-render")).toBeVisible({
      timeout: 45000,
    });
    await expect(page.locator(".hero-heart-render")).toHaveAttribute(
      "src",
      "/assets/brand/hero-illustration-v2.svg",
    );
    await checkPalette(page);
    await expect
      .poll(() =>
        page
          .locator(".hero-heart-render")
          .evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0),
      )
      .toBe(true);
    await screenshot(page, "v2-public-home-desktop");
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await screenshot(page, "v2-public-home-mobile");
    for (const path of [
      "/doctors",
      "/hospitals",
      "/pharmacy",
      "/laboratory",
      "/help",
      "/reviews",
      "/emergency",
      "/login",
      "/register",
      "/recover-password",
      "/verify-email",
      "/reset-password",
    ]) {
      await page.goto(base + path);
      await expect(page.locator("main").first()).toBeVisible({
        timeout: 45000,
      });
      await checkPalette(page);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        path,
      ).toBe(true);
      if (path === "/login")
        await screenshot(page, "v2-portfolio-login-mobile");
    }
  } finally {
    await ctx.close();
  }
});
test("flat theme reaches authenticated role shell and module routes with training boundaries unchanged", async ({
  browser,
}) => {
  for (const [role, paths] of [
    [
      "patient",
      [
        "/dashboard",
        "/dashboard/appointments",
        "/dashboard/health",
        "/dashboard/records",
        "/dashboard/notifications",
        "/dashboard/security",
      ],
    ],
    [
      "doctor",
      ["/dashboard", "/dashboard/appointments", "/dashboard/provider-records"],
    ],
    [
      "super_admin",
      ["/dashboard", "/dashboard/audit", "/dashboard/admin-articles"],
    ],
  ] as [string, string[]][]) {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 920 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    try {
      const page = await ctx.newPage();
      await fixture(page, role);
      for (const path of paths) {
        await page.goto(base + path);
        await expect(page.locator(".app-shell")).toBeVisible({
          timeout: 45000,
        });
        await checkPalette(page);
        await expect(page.locator(".user-chip")).toContainText("demo");
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
          role + path,
        ).toBe(true);
        if (path === "/dashboard")
          await screenshot(page, "v2-portfolio-" + role + "-desktop");
      }
    } finally {
      await ctx.close();
    }
  }
});

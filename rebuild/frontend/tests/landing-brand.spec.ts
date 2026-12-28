import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const expected = [
  "hero",
  "search",
  "services",
  "specialties",
  "available-doctors",
  "hospitals",
  "ai",
  "how-it-works",
  "passport",
  "online-consultation",
  "pharmacy",
  "laboratory",
  "emergency",
  "stats",
  "doctor-benefits",
  "hospital-benefits",
  "reviews",
  "articles",
  "faq",
  "mobile-pwa",
  "newsletter",
  "registration",
  "footer",
];
const previews = "ci-previews/p12-brand-mockups/";
async function login(page: Page, role: string) {
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw Error("DEMO_PASSWORD required synthetic brand capture");
  page.setDefaultTimeout(15000);
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(role + "@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
}
test("all 23 educational landing sections, actual public counts, city selection, accessible decorative pulse and brand assets", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const overview = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/demo-public-overview" && r.ok(),
    { timeout: 20000 },
  );
  await page.goto(base);
  const actual = (await (await overview).json()).data;
  await expect(
    page.getByRole("heading", {
      name: /Your Health.*Connected.*Simplified/i,
      level: 1,
    }),
  ).toBeVisible();
  const heart = page.locator(".hero-heart-render");
  await expect(heart).toBeVisible();
  await expect
    .poll(() =>
      heart.evaluate(
        (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
      ),
    )
    .toBe(true);
  await expect(heart).toHaveAttribute("alt", "");
  await expect(page.locator(".hero-ecg")).toBeVisible();
  expect(
    await page
      .locator("[data-landing-section]")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute("data-landing-section")),
      ),
  ).toEqual(expected);
  await expect(
    page
      .locator('[data-landing-section="hero"]')
      .getByRole("link", { name: "Book an Appointment", exact: true }),
  ).toHaveAttribute("href", "/doctors");
  await expect(
    page
      .locator('[data-landing-section="hero"]')
      .getByRole("link", { name: "Ask MediSync AI", exact: true }),
  ).toHaveAttribute("href", "#landing-ai");
  const stats = page.locator("#landing-stats");
  for (const [label, key] of [
    ["Listed fictional providers", "doctors"],
    ["Synthetic hospitals", "hospitals"],
    ["Synthetic pharmacies", "pharmacies"],
    ["Synthetic laboratories", "laboratories"],
    ["Published platform-help articles", "publishedHelp"],
    ["Published synthetic feedback entries", "publishedFeedback"],
  ]) {
    await expect(
      stats.getByText(label, { exact: true }).locator("..").locator("dd"),
    ).toHaveText(Number(actual.counts[key]).toLocaleString("en-IN"));
  }
  const doctorCards = page
    .locator("#landing-available-doctors")
    .locator(".landing-small-card");
  await expect(doctorCards).toHaveCount(actual.availableDoctors.length);
  if (actual.availableDoctors.length)
    await expect(doctorCards.first()).toContainText(
      actual.availableDoctors[0].displayName,
    );
  const articleCards = page
    .locator("#landing-articles")
    .locator(".landing-small-card");
  await expect(articleCards).toHaveCount(actual.articles.length);
  const feedback = page.locator("#landing-reviews");
  await expect(
    feedback.getByText(/not genuine patient testimonials/),
  ).toBeVisible();
  await expect(feedback.locator(".landing-small-card")).toHaveCount(
    actual.feedback.length,
  );
  expect(
    actual.feedback.every(
      (r: { comment: string | null }) => r.comment === null,
    ),
  ).toBeTruthy();
  if (actual.hospitals.length) {
    const city = actual.hospitals[0].city;
    await page
      .getByRole("combobox", { name: "Hospital directory city", exact: true })
      .selectOption(city);
    await page
      .getByRole("button", { name: "Find listed hospitals", exact: true })
      .click();
    await expect(page.locator("#landing-title-hospitals")).toBeFocused();
    await expect(
      page.locator("#landing-hospitals").locator(".landing-small-card"),
    ).toHaveCount(
      actual.hospitals.filter((h: { city: string }) => h.city === city).length,
    );
  }
  const pulse = stats.getByRole("button", {
    name: "Play decorative pulse",
    exact: true,
  });
  await pulse.click();
  await expect(
    stats.getByRole("button", { name: "Pause decorative pulse", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await stats
    .getByRole("button", { name: "Pause decorative pulse", exact: true })
    .click();
  await expect(pulse).toHaveAttribute("aria-pressed", "false");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(
    stats.getByRole("button", {
      name: "Motion reduced (static illustration)",
      exact: true,
    }),
  ).toBeDisabled();
  expect(
    await stats
      .locator(".pulse-lit")
      .evaluate((node) => getComputedStyle(node).animationName),
  ).toBe("none");
  for (const width of [320, 390, 768, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `landing width ${width}`,
    ).toBeLessThanOrEqual(width + 1);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => scrollTo(0, 0));
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    axe.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    ),
  ).toEqual([]);
  await page.screenshot({
    path: previews + "landing-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({
    path: previews + "landing-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  for (const [file, mime] of [
    ["wordmark-light.svg", "image/svg+xml"],
    ["wordmark-dark.png", "image/png"],
    ["mark-monochrome.svg", "image/svg+xml"],
    ["favicon-32.png", "image/png"],
    ["hero-illustration.webp", "image/webp"],
    ["background-grid.webp", "image/webp"],
    ["social-open-graph.png", "image/png"],
    ["landing-wireframe-desktop.svg", "image/svg+xml"],
    ["landing-wireframe-mobile.png", "image/png"],
  ]) {
    const response = await page.request.get(base + "/assets/brand/" + file);
    expect(response.ok(), file).toBeTruthy();
    expect(response.headers()["content-type"]).toContain(mime);
    expect((await response.body()).length).toBeGreaterThan(100);
  }
});
test("capture actual synthetic patient, appointment, doctor and administrator brand mockups", async ({
  browser,
}) => {
  test.setTimeout(120000);
  for (const role of ["patient", "doctor", "super_admin"]) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    try {
      const page = await context.newPage();
      await login(page, role);
      await expect(
        page.getByText(
          "Demo workspace. Do not enter real patient information.",
          { exact: true },
        ),
      ).toBeVisible();
      await page.screenshot({
        path: previews + role + "-dashboard.png",
        animations: "disabled",
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page).toHaveURL(/\/dashboard\/?$/);
      await expect(
        page.getByRole("heading", { name: /^Hello,/i, level: 1 }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(391);
      await page.screenshot({
        path: previews + role + "-dashboard-mobile.png",
        animations: "disabled",
      });
      if (role === "patient") {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page
          .getByRole("navigation", { name: "Workspace navigation" })
          .getByRole("link", { name: "Appointments", exact: true })
          .click();
        await expect(page).toHaveURL(/\/dashboard\/appointments$/);
        await expect(
          page.getByRole("heading", {
            name: "Your care schedule.",
            exact: true,
            level: 1,
          }),
        ).toBeVisible();
        await page.screenshot({
          path: previews + "appointment-workspace.png",
          animations: "disabled",
        });
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page).toHaveURL(/\/dashboard\/appointments$/);
        await expect(
          page.getByRole("heading", {
            name: "Your care schedule.",
            exact: true,
            level: 1,
          }),
        ).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(391);
        await page.screenshot({
          path: previews + "appointment-workspace-mobile.png",
          animations: "disabled",
        });
      }
    } finally {
      await context.close().catch(() => {});
    }
  }
});

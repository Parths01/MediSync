import { test, expect } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  password = process.env.DEMO_PASSWORD,
  headers = { Origin: new URL(base).origin },
  root = "/api/v1/demo-patient-preferences";
test.setTimeout(90_000);
test.use({ trace: "off", screenshot: "off", video: "off" });
test("private synthetic patient preferences persist and apply accessibility to authenticated workspace", async ({
  page,
  browser,
}) => {
  if (!password) throw Error("DEMO_PASSWORD required; synthetic fixture only.");
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(15_000);
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("verification_patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  const logged = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/auth/login" &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  expect((await logged).ok()).toBeTruthy();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
  const initialResponse = await page.request.get(base + root);
  expect(initialResponse.ok()).toBeTruthy();
  const { cityOptions, ...original } = (await initialResponse.json()).data;
  expect(cityOptions.length).toBeGreaterThan(0);
  try {
    await page.goto(base + "/dashboard/profile");
    const panel = page.getByRole("region", {
      name: "Accessibility, language and regional preferences",
    });
    const form = panel.getByRole("form", {
      name: "Edit fictional patient preferences",
    });
    await form.getByLabel("Display timezone").selectOption("UTC");
    await form.getByLabel("Text size").selectOption("large");
    await form
      .getByRole("checkbox", { name: "Reduce decorative motion" })
      .check();
    await form.getByRole("checkbox", { name: "Higher contrast" }).check();
    await form.getByLabel("Fictional city").selectOption("Pune");
    await expect(form.getByLabel("Matching fictional state")).toHaveValue(
      "Maharashtra",
    );
    await form.getByLabel("Training PIN format").fill("४११०००");
    await expect(form.getByLabel("Training PIN format")).toHaveValue("411000");
    const saved = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root && r.request().method() === "PATCH",
    );
    await form
      .getByRole("button", { name: "Save fictional patient preferences" })
      .click();
    const response = await saved;
    expect(response.ok()).toBeTruthy();
    const data = (await response.json()).data;
    expect(data).toMatchObject({
      timezone: "UTC",
      textScale: "large",
      reducedMotion: true,
      highContrast: true,
      address: { city: "Pune", state: "Maharashtra", pin: "411000" },
    });
    await expect(
      panel
        .getByRole("group", { name: "Saved display preview" })
        .getByText("Asia/Kolkata (IST, unchanged)", { exact: true }),
    ).toBeVisible();
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-medisync-text-scale", "large");
    await expect(html).toHaveAttribute("data-medisync-reduced-motion", "true");
    await expect(html).toHaveAttribute("data-medisync-high-contrast", "true");
    expect(
      await html.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
    ).toBeGreaterThan(16);
    expect(
      await html.evaluate((el) => getComputedStyle(el).scrollBehavior),
    ).toBe("auto");
    await page.reload();
    await expect(form.getByLabel("Display timezone")).toHaveValue("UTC");
    await expect(form.getByLabel("Training PIN format")).toHaveValue("411000");
    await expect(html).toHaveAttribute("data-medisync-text-scale", "large");
    await page.locator("#medisync-ui-language").selectOption("gu");
    await expect(html).toHaveAttribute("lang", "gu");
    const guCity = page.getByLabel("કાલ્પનિક શહેર", { exact: true });
    await expect(guCity.locator('option[value="Ahmedabad"]')).toHaveText(
      "અમદાવાદ",
    );
    await guCity.selectOption("Ahmedabad");
    await expect(page.getByLabel("મેળ ખાતું કાલ્પનિક રાજ્ય")).toHaveValue("ગુજરાત");
    const guPin = page.getByLabel("તાલીમ પિન ફોર્મેટ");
    await guPin.fill("૩૮૦૦૦૦");
    await expect(guPin).toHaveValue("380000");
    await expect(guPin).toHaveAttribute("aria-describedby", "pp-pin-hint");
    await page.locator("#medisync-ui-language").selectOption("en");
    await expect(html).toHaveAttribute("lang", "en");
    await page.goto(base + "/dashboard");
    await expect(html).toHaveAttribute("data-medisync-high-contrast", "true");
    await expect(html).toHaveAttribute("data-medisync-reduced-motion", "true");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(
      () =>
        new Promise<void>((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    const other = await browser.newContext();
    try {
      const second = await other.newPage();
      await second.goto(base + "/login");
      await expect(second.locator("html")).not.toHaveAttribute(
        "data-medisync-high-contrast",
        "true",
      );
    } finally {
      await other.close().catch(() => {});
    }
  } finally {
    const restored = await page.request.patch(base + root, {
      headers,
      data: original,
    });
    expect(restored.ok()).toBeTruthy();
  }
});

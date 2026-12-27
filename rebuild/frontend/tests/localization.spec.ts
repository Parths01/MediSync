import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const selector = (page: Page) => page.locator("#medisync-ui-language");
async function choose(page: Page, language: string) {
  await expect(selector(page)).toBeEnabled({ timeout: 15000 });
  await selector(page).selectOption(language);
  await expect(page.locator("html")).toHaveAttribute("lang", language, {
    timeout: 15000,
  });
  await expect(selector(page)).toHaveValue(language);
}
async function loginHindi(page: Page, role: string) {
  const password = process.env.DEMO_PASSWORD;
  if (!password)
    throw Error("DEMO_PASSWORD required for synthetic localization");
  await page.goto(base + "/login");
  await expect(
    page.getByRole("heading", { name: "फिर से स्वागत है", exact: true, level: 1 }),
  ).toBeVisible();
  await page
    .getByLabel("ईमेल पता", { exact: true })
    .fill(role + "@demo.invalid");
  await page.getByLabel("पासवर्ड", { exact: true }).fill(password);
  await page.getByRole("button", { name: "साइन इन करें", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard(?:\/)?$/, { timeout: 15000 });
  await expect(selector(page)).toBeEnabled({ timeout: 15000 });
}
async function readLanguage(page: Page) {
  const response = await page.request.get(base + "/api/v1/ui-preferences");
  expect(response.ok()).toBeTruthy();
  return (await response.json()).data.language;
}
test("Hindi and Marathi interface preferences persist per account and do not leak to another account", async ({
  page,
}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(15000);
  await page.goto(base);
  await expect(
    page.getByRole("heading", { name: /your health/i, level: 1 }),
  ).toBeVisible();
  await test.step("Public preference stays on this browser without account mutation", async () => {
    await choose(page, "hi");
    await expect(
      page.getByRole("heading", { name: /आपका स्वास्थ्य/, level: 1 }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("navigation", { name: "मुख्य नेविगेशन" })
        .getByRole("link", { name: "डॉक्टर खोजें", exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "hi");
    await expect(selector(page)).toHaveValue("hi");
    expect(
      await page.evaluate(() =>
        localStorage.getItem("medisync-public-language"),
      ),
    ).toBe("hi");
    expect(
      (await page.request.get(base + "/api/v1/ui-preferences")).status(),
    ).toBe(401);
  });
  await test.step("Account preference overrides anonymous Hindi on sign-in", async () => {
    await loginHindi(page, "patient");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(await readLanguage(page)).toBe("en");
    await expect(
      page.getByRole("navigation", { name: "Workspace navigation" }),
    ).toBeVisible();
  });
  await test.step("Marathi preference saves on server and rerenders demo workspace", async () => {
    await choose(page, "mr");
    await expect(
      page
        .getByRole("navigation", { name: "कार्यक्षेत्र नेव्हिगेशन" })
        .getByRole("link", { name: "आढावा", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /नमस्कार/, level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText("डेमो कार्यक्षेत्र. खरी रुग्ण माहिती प्रविष्ट करू नका.", {
        exact: true,
      }),
    ).toBeVisible();
    expect(await readLanguage(page)).toBe("mr");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "mr");
    await expect(selector(page)).toHaveValue("mr");
    expect(
      await page.evaluate(() =>
        localStorage.getItem("medisync-public-language"),
      ),
    ).toBe("hi");
    await page
      .getByRole("button", { name: "साइन आउट करा", exact: true })
      .click();
    await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  });
  await test.step("Another demo account keeps its own English preference", async () => {
    await loginHindi(page, "verification_patient");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(await readLanguage(page)).toBe("en");
    await expect(
      page.getByRole("navigation", { name: "Workspace navigation" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
  });
  await test.step("Original patient reloads Marathi; restore fixture's English preference", async () => {
    await loginHindi(page, "patient");
    await expect(page.locator("html")).toHaveAttribute("lang", "mr");
    expect(await readLanguage(page)).toBe("mr");
    await choose(page, "en");
    expect(await readLanguage(page)).toBe("en");
  });
});
test("localized public navigation fits mobile width and keyboard language selection is available", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base);
  await expect(selector(page)).toBeEnabled();
  await selector(page).focus();
  await expect(selector(page)).toBeFocused();
  await choose(page, "mr");
  await expect(
    page.getByRole("heading", { name: /तुमचे आरोग्य/, level: 1 }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
  await page.getByRole("button", { name: "नेव्हिगेशन उघडा किंवा बंद करा" }).click();
  await expect(
    page
      .getByRole("navigation", { name: "मुख्य नेव्हिगेशन" })
      .getByRole("link", { name: "डॉक्टर शोधा", exact: true }),
  ).toBeVisible();
  await choose(page, "en");
});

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
    await page.goto(base + "/doctors");
    await expect(
      page.getByRole("heading", { name: "सही डॉक्टर खोजें।", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByLabel("नाम या खोज शब्द", { exact: true }),
    ).toBeVisible();
    await page.goto(base);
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
    await page.goto(base + "/dashboard/reminders");
    await expect(
      page.getByRole("heading", { name: "वेळापत्रक पाळा.", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "स्मरणपत्र जतन करा", exact: true }),
    ).toBeVisible();
    await page.goto(base + "/dashboard/notifications");
    await expect(
      page.getByRole("heading", { name: "सूचना.", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "सर्व वाचले म्हणून चिन्हांकित करा",
        exact: true,
      }),
    ).toBeVisible();
    await page.goto(base + "/dashboard");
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

test("Gujarati selected interface labels, anonymous and account preferences, and responsive navigation", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(15000);
  const password = process.env.DEMO_PASSWORD;
  if (!password)
    throw Error(
      "DEMO_PASSWORD required for synthetic Gujarati preference test",
    );
  await page.goto(base);
  await choose(page, "gu");
  await expect(
    page.getByRole("heading", { name: /તમારું આરોગ્ય/, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("option", { name: "ગુજરાતી", exact: true }),
  ).toHaveAttribute("lang", "gu");
  await page.locator(".global-search-trigger").click();
  const search = page.getByRole("dialog", { name: "MediSync માં શોધો" });
  await expect(search).toBeVisible();
  await expect(
    search.getByRole("combobox", { name: "શોધ શ્રેણી" }),
  ).toBeVisible();
  await expect(search.getByRole("status")).toContainText(
    "ઓછામાં ઓછા બે અક્ષરો દાખલ કરો.",
  );
  await search.getByRole("button", { name: "શોધ બંધ કરો" }).click();
  await expect(search).not.toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "નેવિગેશન ખોલો અથવા બંધ કરો", exact: true })
    .click();
  await expect(
    page
      .getByRole("navigation", { name: "મુખ્ય નેવિગેશન" })
      .getByRole("link", { name: "ડૉક્ટરો શોધો", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "gu");
  expect(
    await page.evaluate(() => localStorage.getItem("medisync-public-language")),
  ).toBe("gu");
  await page.goto(base + "/login");
  await expect(
    page.getByRole("heading", { name: "ફરી સ્વાગત છે", exact: true, level: 1 }),
  ).toBeVisible();
  await page
    .getByLabel("ઈમેલ સરનામું", { exact: true })
    .fill("patient@demo.invalid");
  await page.getByLabel("પાસવર્ડ", { exact: true }).fill(password);
  await page.getByRole("button", { name: "સાઇન ઇન કરો", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/?$/);
  await expect(selector(page)).toBeEnabled();
  const original = await readLanguage(page);
  const context = await browser.newContext();
  try {
    expect(original).toBe("en");
    await choose(page, "gu");
    await expect(
      page.getByRole("heading", { name: /નમસ્તે/, level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText("ડેમો કાર્યક્ષેત્ર. વાસ્તવિક દર્દીની માહિતી દાખલ ન કરો.", {
        exact: true,
      }),
    ).toBeVisible();
    expect(await readLanguage(page)).toBe("gu");
    const list = page.getByRole("region", { name: "ખાનગી કાલ્પનિક યાદી" });
    await expect(
      list.getByRole("button", { name: "ખાનગી યાદી લોડ કરો" }),
    ).toBeVisible();
    await list
      .getByRole("combobox", { name: "ખાનગી યાદી", exact: true })
      .selectOption("vaccinations");
    await list.getByRole("button", { name: "ખાનગી યાદી લોડ કરો" }).click();
    await expect(list.getByRole("status").first()).toContainText(
      "મેળ ખાતા રેકોર્ડ",
    );
    await page.goto(base + "/dashboard/profile");
    await expect(
      page.getByRole("heading", { name: "તમારી પ્રોફાઇલ.", exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("ફોન નંબર", { exact: false })).toBeVisible();
    await expect(
      page.getByLabel("દર્શાવવાનું નામ", { exact: false }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "ફેરફારો સાચવો", exact: true }),
    ).toBeVisible();

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "gu");
    await expect(selector(page)).toHaveValue("gu");
    const other = await context.newPage();
    await other.goto(base + "/login");
    await other
      .getByLabel("Email address", { exact: true })
      .fill("verification_patient@demo.invalid");
    await other.getByLabel("Password", { exact: true }).fill(password);
    await other.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      other.getByRole("navigation", { name: "Workspace navigation" }),
    ).toBeVisible();
    await expect(selector(other)).toBeEnabled();
    expect(await readLanguage(other)).toBe("en");
  } finally {
    await page.request
      .patch(base + "/api/v1/ui-preferences", {
        headers: { Origin: new URL(base).origin },
        data: { language: original },
      })
      .catch(() => {});
    await context.close().catch(() => {});
  }
});

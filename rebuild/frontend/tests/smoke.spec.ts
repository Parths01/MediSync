import { test, expect } from "@playwright/test";

const baseURL = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;

test("public home and directory adapt to mobile without overflow", async ({
  page,
}) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", (e) => runtimeErrors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(baseURL);
  await expect(
    page.getByRole("heading", { name: /your health/i, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Find doctors", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Find doctors", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Find the right doctor." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Demo doctor", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Hospitals", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Explore hospitals." }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(baseURL);
  await expect(
    page.getByRole("heading", { name: /your health/i, level: 1 }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await expect(
    page.getByRole("link", { name: "Find doctors", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Find doctors", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Find the right doctor." }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
  expect(runtimeErrors).toEqual([]);
});

test("seeded synthetic patient logs in, reads profile and saves personal note", async ({
  page,
}) => {
  if (!password)
    throw new Error(
      "DEMO_PASSWORD required for browser smoke; use synthetic fixture only.",
    );
  await page.goto(baseURL + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /hello, demo/i, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByText("Demo workspace. Do not enter real patient information."),
  ).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await nav.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your profile." }),
  ).toBeVisible();
  await expect(page.getByLabel("City", { exact: true })).toHaveValue(
    "Pune (demo)",
  );
  await nav.getByRole("link", { name: "Health notes", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your personal health notes." }),
  ).toBeVisible();
  const title = "Synthetic browser smoke " + Date.now();
  await page.getByLabel("Note title").fill(title);
  await page
    .getByLabel("Note content")
    .fill("Synthetic verification text, no real medical information.");
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await expect(page.getByText("Saved successfully.")).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await nav.getByRole("link", { name: "Health tracking", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Track your wellbeing." }),
  ).toBeVisible();
  await expect(page.getByLabel("Measurement (unit)")).toBeVisible();
  await nav
    .getByRole("link", { name: "Sharing permissions", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Manage sharing permissions." }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
  await page.getByRole("button", { name: "Open menu", exact: true }).click();
  await expect(nav).toBeVisible();
  await nav.getByRole("link", { name: "Notifications", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Notifications." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open menu", exact: true }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
});

test("synthetic patient creates administrative pharmacy, lab, insurance and onboarding requests", async ({
  page,
}) => {
  if (!password)
    throw new Error("DEMO_PASSWORD required for synthetic browser smoke.");
  await page.goto(baseURL + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /hello, demo/i, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Workspace summary" }),
  ).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await nav
    .getByRole("link", { name: "Pharmacy requests", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Pharmacy requests." }),
  ).toBeVisible();
  const pharmacy = page.getByLabel("Pharmacy", { exact: true });
  await expect(pharmacy.locator("option").nth(1)).toBeAttached();
  await pharmacy.selectOption({ index: 1 });
  const medicine = page.getByLabel("Nonprescription item", { exact: true });
  await expect(medicine.locator("option").nth(1)).toBeAttached();
  await medicine.selectOption({ index: 1 });
  await page.getByLabel("Quantity").fill("1");
  await page.getByRole("button", { name: "Save request", exact: true }).click();
  await expect(
    page.getByText(
      "Request saved. This is not a confirmed purchase, appointment or payment.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByText("Requested", { exact: true }).first(),
  ).toBeVisible();
  await nav.getByRole("link", { name: "Lab requests", exact: true }).click();
  const laboratory = page.getByLabel("Laboratory", { exact: true });
  await expect(laboratory.locator("option").nth(1)).toBeAttached();
  await laboratory.selectOption({ index: 1 });
  const labTest = page.getByLabel("Test", { exact: true });
  await expect(labTest.locator("option").nth(1)).toBeAttached();
  await labTest.selectOption({ index: 1 });
  await page
    .getByLabel("Requested date")
    .fill(new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Save request", exact: true }).click();
  await expect(
    page.getByText(
      "Request saved. This is not a confirmed purchase, appointment or payment.",
      { exact: true },
    ),
  ).toBeVisible();
  await nav
    .getByRole("link", { name: "Insurance requests", exact: true })
    .click();
  await page
    .getByLabel("Insurer name")
    .selectOption({ label: "Demo Assurance" });
  await page
    .getByLabel("Synthetic policy reference")
    .fill("DEMO-" + Date.now());
  await page
    .getByLabel("Request description")
    .fill("Synthetic coordination request. Not a real policy.");
  await page.getByRole("button", { name: "Save request", exact: true }).click();
  await expect(
    page.getByText("Synthetic request saved. No claim was submitted.", {
      exact: true,
    }),
  ).toBeVisible();
  await nav
    .getByRole("link", { name: "Organization application", exact: true })
    .click();
  const organization = "Demo browser organization " + Date.now();
  await page.getByLabel("Organization name").fill(organization);
  await page.getByLabel("City", { exact: true }).fill("Pune (demo)");
  await page
    .getByLabel("Document note (metadata only)")
    .fill("Synthetic demo documentation only.");
  await page
    .getByRole("button", { name: "Submit application for review" })
    .click();
  await expect(
    page.getByText(
      "Application recorded for review. No role or professional verification was granted.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByText(organization, { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
});

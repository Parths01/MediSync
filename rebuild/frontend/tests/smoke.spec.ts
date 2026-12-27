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

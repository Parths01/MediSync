import { test, expect } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  password = process.env.DEMO_PASSWORD;
test.setTimeout(90_000);

test("keyboard global search returns real public and own private search results without exposing notes to another account", async ({
  page,
  browser,
}) => {
  if (!password) throw Error("DEMO_PASSWORD required for synthetic search");
  await page.goto(base);
  const launch = page
    .locator("header")
    .getByRole("button", { name: "Search", exact: true });
  await expect(launch).toBeVisible();
  await launch.focus();
  await page.keyboard.press("Control+k");
  const modal = page.getByRole("dialog", { name: "Search MediSync" });
  await expect(modal).toBeVisible();
  await expect(modal.getByLabel("Search terms", { exact: true })).toBeFocused();
  await modal
    .getByRole("combobox", { name: "Search category" })
    .selectOption("doctor");
  await modal.getByLabel("Search terms", { exact: true }).fill("Demo doctor");
  await expect(modal.getByRole("button", { name: /Demo doctor/ })).toBeVisible({
    timeout: 15_000,
  });
  await page.keyboard.press("Escape");
  await expect(modal).not.toBeVisible();
  await expect(launch).toBeFocused();
  await page.goto(base + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await expect(nav).toBeVisible();
  await nav.getByRole("link", { name: "Health notes", exact: true }).click();
  const note = "Synthetic own search " + Date.now();
  await page.getByLabel("Note title", { exact: true }).fill(note);
  await page
    .getByLabel("Note content", { exact: true })
    .fill("Synthetic note content for search privacy.");
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await expect(page.getByText(note, { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await page
    .locator("header")
    .getByRole("button", { name: "Search", exact: true })
    .click();
  await modal
    .getByRole("combobox", { name: "Search scope" })
    .selectOption("private");
  await modal
    .getByRole("combobox", { name: "Search category" })
    .selectOption("record");
  await modal.getByLabel("Search terms", { exact: true }).fill(note);
  await expect(
    modal.getByRole("button", { name: new RegExp(note) }),
  ).toBeVisible({ timeout: 15_000 });
  await modal.getByRole("button", { name: new RegExp(note) }).click();
  await expect(
    page.getByRole("heading", { name: "Your personal health notes." }),
  ).toBeVisible();
  const context = await browser.newContext();
  try {
    const other = await context.newPage();
    await other.goto(base + "/login");
    await other
      .getByLabel("Email address")
      .fill("verification_patient@demo.invalid");
    await other.getByLabel("Password", { exact: true }).fill(password);
    await other.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      other.getByRole("navigation", { name: "Workspace navigation" }),
    ).toBeVisible();
    const response = await other.request.get(
      base +
        "/api/v1/search/private?" +
        new URLSearchParams({
          q: note,
          category: "record",
          page: "1",
          limit: "10",
        }),
    );
    expect(response.ok()).toBeTruthy();
    expect((await response.json()).data.items).toHaveLength(0);
    const publicResponse = await other.request.get(
      base +
        "/api/v1/search?" +
        new URLSearchParams({
          q: note,
          category: "all",
          page: "1",
          limit: "10",
        }),
    );
    expect(publicResponse.ok()).toBeTruthy();
    expect((await publicResponse.json()).data.items).toHaveLength(0);
  } finally {
    await context.close().catch(() => {});
  }
});

test("own synthetic in-app delivery settings persist, due check is repeat-safe, and categorized inbox filters", async ({
  page,
}) => {
  if (!password)
    throw Error("DEMO_PASSWORD required for synthetic in-app delivery");
  await page.goto(base + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await expect(nav).toBeVisible();
  // Create a synthetic reminder due at 00:00 IST today regardless of current UTC day.
  await nav
    .getByRole("link", { name: "Medicine reminders", exact: true })
    .click();
  const now = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  const name = "Demo in-app check " + Date.now();
  // Use real form controls, not an external service.
  await page.getByLabel("Medicine name", { exact: true }).fill(name);
  await page
    .getByLabel("Dose as instructed", { exact: true })
    .fill("Demo only");
  await page.getByLabel("Reminder time", { exact: true }).fill("00:00");
  await page.getByLabel("Start date", { exact: true }).fill(now);
  await page
    .getByRole("button", { name: "Save reminder", exact: true })
    .click();
  await expect(
    page.locator(".record-row").getByText(name, { exact: true }),
  ).toBeVisible({
    timeout: 15_000,
  });
  await nav.getByRole("link", { name: "Notifications", exact: true }).click();
  const toggle = page.getByLabel("Enable optional local reminder delivery", {
    exact: true,
  });
  await toggle.check();
  await page.getByLabel("Quiet start (IST)", { exact: true }).fill("");
  await page.getByLabel("Quiet end (IST)", { exact: true }).fill("");
  await page
    .getByRole("button", { name: "Save delivery preferences", exact: true })
    .click();
  await expect(
    page.getByText("In-app delivery preferences saved.", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(toggle).toBeChecked({ timeout: 15_000 });
  const first = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/notifications/check-reminders") &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Check due in-app reminders", exact: true })
    .click();
  const firstResponse = await first;
  expect(firstResponse.ok()).toBeTruthy();
  expect((await firstResponse.json()).data.createdCount).toBeGreaterThanOrEqual(
    0,
  );
  await expect(page.getByText(/Local check complete:/)).toBeVisible({
    timeout: 15_000,
  });
  const second = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/notifications/check-reminders") &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Check due in-app reminders", exact: true })
    .click();
  const secondResponse = await second;
  expect(secondResponse.ok()).toBeTruthy();
  expect((await secondResponse.json()).data.createdCount).toBe(0);
  await page
    .getByRole("combobox", { name: "Inbox category" })
    .selectOption("reminder");
  const inbox = page
    .getByRole("heading", { name: "Categorized inbox", exact: true })
    .locator("..");
  await expect(
    inbox.getByText("An in-app reminder is due", { exact: true }).first(),
  ).toBeVisible({ timeout: 15_000 });
  await page
    .getByRole("combobox", { name: "Updates per page" })
    .selectOption("50");
  await page
    .getByRole("button", { name: "Mark all inbox updates read" })
    .click();
  await expect(
    page.getByText("All updates marked read.", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Unread updates only", { exact: true }).check();
  await expect(
    inbox.getByText("No matching inbox updates.", { exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  // Restore default opt-out for shared synthetic account.
  await toggle.uncheck();
  await page
    .getByRole("button", { name: "Save delivery preferences", exact: true })
    .click();
  await expect(
    page.getByText("In-app delivery preferences saved.", { exact: true }),
  ).toBeVisible();
});

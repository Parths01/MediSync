import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  password = process.env.DEMO_PASSWORD,
  headers = { Origin: new URL(base).origin },
  root = "/api/v1/demo-patient-overview";
test.setTimeout(120000);
test.use({ trace: "off", screenshot: "off", video: "off" });
async function login(page: Page, email: string) {
  if (!password)
    throw Error("DEMO_PASSWORD required; synthetic fixtures only.");
  page.setDefaultTimeout(15000);
  await page.goto(base + "/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const pending = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/auth/login" &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const response = await pending;
  expect(
    response.ok(),
    "Synthetic login HTTP " + response.status(),
  ).toBeTruthy();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
}
async function summary(page: Page) {
  const response = await page.request.get(base + root);
  expect(response.ok()).toBeTruthy();
  return (await response.json()).data;
}
test("own complete patient bento matches actual summaries, changes after note and remains private and responsive", async ({
  page,
  browser,
}) => {
  await login(page, "patient@demo.invalid");
  await page.goto(base + "/dashboard");
  const panel = page.getByRole("region", {
    name: "My complete patient overview",
    exact: true,
  });
  await expect(panel).toBeVisible();
  const data = await summary(page);
  const card = (title: string) =>
    panel.getByRole("article", { name: title, exact: true });
  const fact = async (title: string, label: string, value: number | string) => {
    const term = card(title)
      .getByRole("term")
      .filter({ hasText: new RegExp("^" + label + "$") });
    await expect(term.locator("..").locator("dd")).toHaveText(String(value));
  };
  await expect(
    card("Profile completeness").locator("progress"),
  ).toHaveAttribute("value", String(data.profile.completed));
  await fact(
    "Upcoming appointments",
    "Upcoming appointments",
    data.appointments.upcomingCount,
  );
  await fact(
    "Educational drafts",
    "Shared fictional prescription drafts",
    data.prescriptions.sharedDraftCount,
  );
  await fact(
    "Shared laboratory reports",
    "Shared reports",
    data.reports.sharedCount,
  );
  await fact("Own records", "Notes", data.records.noteCount);
  await fact("Own records", "Attachments", data.records.attachmentCount);
  await fact("Reminder activity", "Due today", data.reminders.dueCount);
  await fact(
    "Own notifications",
    "Unread updates",
    data.notifications.unreadCount,
  );
  await fact(
    "Fictional billing and insurance",
    "Invoice exercises",
    data.billing.invoiceCount,
  );
  await fact(
    "Saved providers and platform help",
    "Saved providers",
    data.favorites.count,
  );
  expect(
    data.measurements.some((m: { metric: string }) => m.metric === "cycle_day"),
  ).toBe(false);
  expect(
    data.activity.every(
      (a: object) =>
        Object.keys(a).sort().join(",") === "action,createdAt,resourceType",
    ),
  ).toBe(true);
  const otherContext = await browser.newContext();
  try {
    const other = await otherContext.newPage();
    await login(other, "verification_patient@demo.invalid");
    const beforeOther = await summary(other);
    const note = await page.request.post(base + "/api/v1/medical-records", {
      headers,
      data: {
        category: "patient_note",
        title: "Demo complete overview " + Date.now(),
        content: "Fictional administrative training note.",
      },
    });
    expect(note.ok()).toBeTruthy();
    const refreshed = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root && r.request().method() === "GET",
    );
    await panel
      .getByRole("button", { name: "Refresh complete overview", exact: true })
      .click();
    const response = await refreshed;
    expect(response.ok()).toBeTruthy();
    const actual = (await response.json()).data;
    expect(actual.records.noteCount).toBe(data.records.noteCount + 1);
    await fact("Own records", "Notes", actual.records.noteCount);
    expect((await summary(other)).records.noteCount).toBe(
      beforeOther.records.noteCount,
    );
    const unscoped = await page.request.get(base + root + "?patientId=1");
    expect(unscoped.status()).toBe(400);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(
        () =>
          new Promise<void>((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r())),
          ),
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        "Document scroll width at " + width,
      ).toBeLessThanOrEqual(width);
      await expect(card("Fictional billing and insurance")).toBeVisible();
    }
  } finally {
    await otherContext.close().catch(() => {});
  }
});

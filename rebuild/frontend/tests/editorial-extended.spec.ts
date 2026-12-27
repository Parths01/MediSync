import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  password = process.env.DEMO_PASSWORD;
const headers = { Origin: new URL(base).origin };
async function login(page: Page, role: string) {
  if (!password)
    throw Error("DEMO_PASSWORD required synthetic editorial fixtures");
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(20_000);
  await test.step("Sign in as synthetic " + role, async () => {
    await page.goto(base + "/login");
    await page
      .getByLabel("Email address", { exact: true })
      .fill(role + "@demo.invalid");
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      page.getByRole("navigation", { name: "Workspace navigation" }),
    ).toBeVisible({ timeout: 15_000 });
  });
}
async function nav(page: Page, name: string) {
  await test.step("Open workspace navigation: " + name, async () => {
    const link = page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name, exact: true });
    await expect(link).toBeVisible({ timeout: 15_000 });
    await link.click({ timeout: 15_000 });
  });
}
async function data(response: Awaited<ReturnType<Page["request"]["get"]>>) {
  expect(response.ok()).toBeTruthy();
  return (await response.json()).data;
}

test("reviewed platform-help schedule, cancellation, due publication and explicit private library actions", async ({
  browser,
}) => {
  test.setTimeout(100_000);
  const adminCtx = await browser.newContext({ timezoneId: "UTC" }),
    patientCtx = await browser.newContext(),
    otherCtx = await browser.newContext();
  try {
    const admin = await adminCtx.newPage(),
      patient = await patientCtx.newPage(),
      other = await otherCtx.newPage();
    await login(admin, "super_admin");
    await nav(admin, "Help article editor");
    const title = "Demo scheduled platform help " + Date.now();
    await admin.getByLabel("Article title", { exact: true }).fill(title);
    await admin
      .getByLabel("Summary", { exact: true })
      .fill("Synthetic platform navigation help");
    await admin
      .getByLabel("Plain text article", { exact: true })
      .fill(
        "Open the account workspace and review your own navigation settings.",
      );
    const created = admin.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/admin/articles") &&
        r.request().method() === "POST",
    );
    await admin
      .getByRole("button", { name: "Save article draft", exact: true })
      .click();
    const article = await data(await created);
    const id = article.id;
    await admin
      .getByRole("combobox", { name: "Draft to schedule", exact: true })
      .selectOption(String(id));
    const preview = admin.getByRole("article", { name: "Exact draft preview" });
    await expect(
      preview.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await expect(preview).toContainText("Synthetic platform navigation help");
    await expect(preview).toContainText(
      "Open the account workspace and review your own navigation settings.",
    );
    await expect(preview).toContainText("Category: Platform help");
    await admin
      .getByLabel("Publication time (local)", { exact: true })
      .fill(new Date(Date.now() + 360000).toISOString().slice(0, 16));
    await admin.getByLabel(/I reviewed this platform-only guide/).check();
    await admin
      .getByRole("button", { name: "Schedule platform article", exact: true })
      .click();
    const schedule = admin.getByTestId("article-schedule-" + id);
    await expect(schedule).toContainText("Scheduled");
    await schedule
      .getByRole("button", { name: "Cancel publication schedule" })
      .click();
    await expect(schedule).toContainText("Cancelled");
    // Exact-second fixture schedule lets the explicit due-publication UI be exercised without waiting a whole datetime-local minute.
    const draftList = await data(
      await admin.request.get(base + "/api/v1/admin/articles"),
    );
    const reviewedDraft = draftList.find(
      (a: { id: number | string; contentHash: string }) =>
        String(a.id) === String(id),
    );
    expect(
      /^[a-f0-9]{64}$/.test(reviewedDraft?.contentHash || ""),
    ).toBeTruthy();
    await data(
      await admin.request.post(base + "/api/v1/admin/article-schedules/" + id, {
        headers,
        data: {
          scheduledAt: new Date(Date.now() + 4000).toISOString(),
          confirmedPlatformOnly: true,
          expectedContentHash: reviewedDraft.contentHash,
        },
      }),
    );
    await admin.reload();
    await expect(schedule).toContainText("Scheduled");
    await new Promise((resolve) => setTimeout(resolve, 4500));
    await admin
      .getByLabel(/I confirm only reviewed platform-help drafts/)
      .check();
    await admin
      .getByRole("button", {
        name: "Publish due platform articles",
        exact: true,
      })
      .click();
    await expect(schedule).toContainText("Published", { timeout: 15_000 });
    await login(patient, "patient");
    await patient.goto(base + "/help/" + id);
    await expect(
      patient.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    const initial = await data(
      await patient.request.get(base + "/api/v1/article-library"),
    );
    expect(
      initial.items.some(
        (item: { articleId: number }) => String(item.articleId) === String(id),
      ),
    ).toBe(false);
    const actions = patient.getByRole("region", {
      name: "Private article actions",
    });
    await actions
      .getByRole("button", { name: "Bookmark article", exact: true })
      .click();
    await expect(
      actions.getByRole("button", { name: "Remove bookmark" }),
    ).toBeVisible({ timeout: 15_000 });
    await actions
      .getByRole("button", { name: "Mark article read", exact: true })
      .click();
    await expect(
      actions.getByRole("button", {
        name: "Clear reading history",
        exact: true,
      }),
    ).toBeVisible({ timeout: 15_000 });
    await login(other, "verification_patient");
    const otherLibrary = await data(
      await other.request.get(base + "/api/v1/article-library"),
    );
    expect(
      otherLibrary.items.some(
        (item: { articleId: number }) => String(item.articleId) === String(id),
      ),
    ).toBe(false);
    await patient.goto(base + "/help");
    const library = patient
      .getByRole("heading", { name: "My platform-help library" })
      .locator("..");
    await expect(
      library.getByRole("link", { name: title, exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    const item = library.locator(".editorial-row").filter({ hasText: title });
    await item.getByRole("button", { name: "Clear reading history" }).click();
    await expect(item.getByText(/Not marked read/)).toBeVisible({
      timeout: 15_000,
    });
    await item.getByRole("button", { name: "Remove bookmark" }).click();
    await expect(
      library.getByRole("link", { name: title, exact: true }),
    ).toHaveCount(0);
  } finally {
    await Promise.all(
      [adminCtx, patientCtx, otherCtx].map((c) => c.close().catch(() => {})),
    );
  }
});

test("owner feedback revision, independent provider response moderation and reporter hides current published revision", async ({
  browser,
}) => {
  test.setTimeout(140_000);
  const contexts = await Promise.all([
    browser.newContext(),
    browser.newContext(),
    browser.newContext(),
    browser.newContext(),
  ]);
  try {
    const [patient, doctor, admin, reporter] = await Promise.all(
      contexts.map((c) => c.newPage()),
    );
    await login(patient, "patient");
    await login(doctor, "doctor");
    await login(admin, "super_admin");
    await login(reporter, "verification_patient");
    const doctors = await data(
      await patient.request.get(base + "/api/v1/doctors"),
    );
    const provider = doctors.find(
      (d: { displayName: string; isDemo: boolean }) =>
        d.displayName === "Demo doctor" && d.isDemo,
    );
    expect(Boolean(provider)).toBeTruthy();
    const slots = await data(
      await patient.request.get(
        base + "/api/v1/doctors/" + provider.id + "/slots",
      ),
    );
    expect(slots.length).toBeGreaterThan(0);
    const appointment = await data(
      await patient.request.post(base + "/api/v1/appointments", {
        headers,
        data: {
          slotId: slots[0].id,
          consultationType: "in_person",
          reason: "Synthetic editorial workflow",
        },
      }),
    );
    for (const status of [
      "CONFIRMED",
      "CHECKED_IN",
      "IN_PROGRESS",
      "COMPLETED",
    ]) {
      await data(
        await doctor.request.patch(
          base + "/api/v1/appointments/" + appointment.id + "/status",
          { headers, data: { status } },
        ),
      );
    }
    await nav(patient, "My demo reviews");
    const original = "Synthetic review navigation " + Date.now(),
      edit = original + " revised";
    await patient
      .getByRole("combobox", {
        name: "Completed demo appointment",
        exact: true,
      })
      .selectOption(String(appointment.id));
    await patient
      .getByRole("combobox", { name: "Rating", exact: true })
      .selectOption("4");
    await patient.getByLabel("Synthetic comment").fill(original);
    const created = patient.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/reviews") && r.request().method() === "POST",
    );
    await patient
      .getByRole("button", { name: "Submit for moderation", exact: true })
      .click();
    const review = await data(await created);
    const id = review.id;
    const row = patient.locator(".record-row").filter({ hasText: original });
    await expect(row.getByText("Pending", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await test.step("Owner submits an edited feedback revision", async () => {
      await row.getByRole("button", { name: "Edit my feedback" }).click();
      await row
        .getByRole("combobox", { name: "Edited rating" })
        .selectOption("5");
      await row.getByLabel("Edited workflow feedback").fill(edit);
      const editResponse = patient.waitForResponse(
        (r) =>
          new URL(r.url()).pathname ===
            "/api/v1/review-tools/" + id + "/edit" &&
          r.request().method() === "PATCH",
        { timeout: 15000 },
      );
      await row.getByRole("button", { name: "Submit edited feedback" }).click();
      const response = await editResponse;
      expect(response.ok()).toBeTruthy();
      expect((await response.json()).data).toEqual({
        revision: 2,
        status: "PENDING",
      });
    });
    const edited = patient.locator(".record-row").filter({ hasText: edit });
    await expect(edited.getByText(edit, { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await expect(edited.getByText("Pending", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    const adminList = await data(
      await admin.request.get(base + "/api/v1/admin/reviews"),
    );
    const pending = adminList.find(
      (r: { id: number }) => String(r.id) === String(id),
    );
    expect(pending).toMatchObject({
      revision: 2,
      status: "PENDING",
      comment: edit,
      rating: 5,
    });
    await nav(admin, "Review moderation");
    const adminRow = admin
      .locator(".record-row")
      .filter({
        has: admin.getByText(new RegExp("Synthetic feedback #" + id + "$")),
      });
    await expect(adminRow.getByText(edit, { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await expect(adminRow.getByText("Pending", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await test.step("Admin publishes the current feedback revision", async () => {
      const moderation = admin.waitForResponse(
        (r) =>
          new URL(r.url()).pathname ===
            "/api/v1/admin/reviews/" + id + "/status" &&
          r.request().method() === "PATCH",
        { timeout: 15000 },
      );
      await adminRow
        .getByRole("button", { name: "Publish demo review", exact: true })
        .click();
      const response = await moderation;
      expect(response.ok()).toBeTruthy();
      expect(response.request().postDataJSON()).toEqual({
        status: "PUBLISHED",
        revision: 2,
      });
      await expect(
        adminRow.getByText("Published", { exact: true }),
      ).toBeVisible({ timeout: 15_000 });
    });
    await nav(doctor, "Provider feedback responses");
    const providerRow = doctor.getByTestId("provider-feedback-" + id);
    await expect(providerRow.getByText(edit, { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await providerRow
      .getByRole("button", { name: "Write platform response" })
      .click();
    const reply =
      "Thank you for synthetic platform navigation feedback " + Date.now();
    await providerRow.getByLabel("Platform-only response").fill(reply);
    await providerRow
      .getByLabel(
        /I confirm this reply contains only platform-workflow feedback/,
      )
      .check();
    await providerRow
      .getByRole("button", { name: "Submit response for moderation" })
      .click();
    await expect(providerRow.getByText("Pending", { exact: true })).toBeVisible(
      { timeout: 15_000 },
    );
    await reporter.goto(base + "/reviews");
    await expect(reporter.getByText(edit, { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(reporter.getByText(reply, { exact: true })).toHaveCount(0);
    await admin.reload();
    const responseRow = admin.getByTestId("response-review-" + id);
    await expect(responseRow.getByText(reply, { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await test.step("Admin independently approves provider response", async () => {
      await responseRow
        .getByLabel(/I independently reviewed this platform-only response/)
        .check();
      await responseRow
        .getByRole("button", { name: "Publish provider response" })
        .click();
      await expect(responseRow.locator(".badge")).toHaveText(
        "Published · Review Published",
        { timeout: 15_000 },
      );
    });
    await reporter.reload();
    await expect(reporter.getByText(reply, { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    const publicRow = reporter.locator(".record-row").filter({ hasText: edit });
    await publicRow
      .getByRole("button", { name: "Report feedback", exact: true })
      .click();
    await publicRow
      .getByRole("combobox", { name: "Report reason" })
      .selectOption("other");
    await publicRow
      .getByRole("button", { name: "Submit feedback report", exact: true })
      .click();
    await expect(
      publicRow.getByText("Report submitted for independent moderation.", {
        exact: true,
      }),
    ).toBeVisible({ timeout: 15_000 });
    const reports = await data(
      await admin.request.get(base + "/api/v1/review-tools/admin/reports"),
    );
    const report = reports.find(
      (r: { reviewId: number; status: string }) =>
        String(r.reviewId) === String(id) && r.status === "OPEN",
    );
    expect(Boolean(report)).toBeTruthy();
    await admin.reload();
    const reportRow = admin.getByTestId("feedback-report-" + report.id);
    await test.step("Admin hides the reported current revision", async () => {
      await reportRow
        .getByRole("button", { name: "Hide reported feedback" })
        .click();
      await expect(reportRow).toContainText("Hidden", { timeout: 15_000 });
    });
    await reporter.reload();
    await expect(reporter.getByText(edit, { exact: true })).toHaveCount(0);
    await expect(reporter.getByText(reply, { exact: true })).toHaveCount(0);
  } finally {
    await Promise.all(contexts.map((c) => c.close().catch(() => {})));
  }
});

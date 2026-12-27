import {
  test,
  expect,
  type Page,
  type APIResponse,
  type Response,
} from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  prefix = base + "/api/v1/demo-descriptive-health";
const day = (n = 0) =>
  new Date(Date.now() + (n * 1440 + 330) * 60000).toISOString().slice(0, 10);
async function payload(r: APIResponse | Response) {
  expect(r.ok()).toBeTruthy();
  return (await r.json()).data;
}
async function login(page: Page, role: string) {
  const password = process.env.DEMO_PASSWORD;
  if (!password)
    throw Error("DEMO_PASSWORD required for fictional measurement test");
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
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name: "Health tracking", exact: true })
    .click();
}
test("actual fictional measurements, paired components and comparative date ranges with accessible chart modes", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const otherCtx = await browser.newContext();
  try {
    await login(page, "verification_patient");
    const panel = page.locator(".descriptive-health");
    await expect(
      panel.getByRole("heading", {
        name: "Descriptive health tracking and period comparison",
        exact: true,
      }),
    ).toBeVisible();
    async function record(
      metric: string,
      value: string,
      date: string,
      privateMarker = false,
    ) {
      await panel
        .getByRole("combobox", { name: "Extra fictional metric", exact: true })
        .selectOption(metric);
      await panel
        .getByLabel("Extra recorded value", { exact: true })
        .fill(value);
      await panel
        .getByLabel("Extra recorded time (IST)", { exact: true })
        .fill(date + "T12:00");
      await panel
        .getByRole("checkbox", {
          name: "I confirm the additional measurement is fictional.",
          exact: true,
        })
        .check();
      if (privateMarker)
        await panel
          .getByRole("checkbox", {
            name: /I explicitly confirm this private marker is fictional/,
          })
          .check();
      const saved = page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname ===
            "/api/v1/demo-descriptive-health/measurements" &&
          r.request().method() === "POST",
        { timeout: 15000 },
      );
      await panel
        .getByRole("button", {
          name: "Save additional fictional measurement",
          exact: true,
        })
        .click();
      expect((await payload(await saved)).id).toBeTruthy();
    }
    await record("activity_minutes", "11", day(-11));
    await record("activity_minutes", "19", day(-9));
    await record("activity_minutes", "7", day(-15));
    await panel
      .getByRole("combobox", { name: "Comparison metric", exact: true })
      .selectOption("activity_minutes");
    await panel
      .getByRole("combobox", { name: "Comparison range", exact: true })
      .selectOption("custom");
    await panel
      .getByLabel("Comparison from date (IST)", { exact: true })
      .fill(day(-12));
    await panel
      .getByLabel("Comparison through date (IST)", { exact: true })
      .fill(day(-8));
    const compared = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/demo-descriptive-health/series" &&
        new URL(r.url()).searchParams.get("range") === "custom",
      { timeout: 15000 },
    );
    await panel
      .getByRole("button", { name: "Compare recorded periods", exact: true })
      .click();
    const result = await payload(await compared);
    expect(result.currentAverage).toBe(15);
    expect(result.previousAverage).toBe(7);
    expect(result.change).toBe(8);
    expect(result.points).toHaveLength(2);
    expect(result.previousPoints).toHaveLength(1);
    const comparison = panel.getByRole("region", {
      name: "Descriptive period comparison",
    });
    await expect(comparison.getByRole("table")).toBeVisible();
    for (const mode of ["line", "bar", "area"]) {
      await panel
        .getByRole("combobox", { name: "Chart mode", exact: true })
        .selectOption(mode);
      await expect(
        comparison.getByRole("img", {
          name: new RegExp("Current period " + mode + " chart"),
        }),
      ).toBeVisible();
    }
    await expect(
      comparison.getByRole("row").filter({ hasText: day(-11) }),
    ).toContainText("11");
    await expect(
      comparison.getByRole("row").filter({ hasText: day(-10) }),
    ).toHaveCount(0);
    await panel.getByLabel("Fictional systolic component (mmHg)").fill("110");
    await panel.getByLabel("Fictional diastolic component (mmHg)").fill("70");
    await panel
      .getByLabel("Paired recorded time (IST)")
      .fill(day(-2) + "T10:00");
    await panel
      .getByRole("checkbox", {
        name: /I confirm these paired components are fictional/,
      })
      .check();
    const paired = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/demo-descriptive-health/blood-pressure" &&
        r.request().method() === "POST",
      { timeout: 15000 },
    );
    await panel
      .getByRole("button", {
        name: "Save paired fictional components",
        exact: true,
      })
      .click();
    expect((await payload(await paired)).ids).toHaveLength(2);
    const other = await otherCtx.newPage();
    await login(other, "patient");
    const otherSeries = await payload(
      await other.request.get(
        prefix +
          "/series?metric=activity_minutes&range=custom&from=" +
          day(-12) +
          "&to=" +
          day(-8),
      ),
    );
    expect(
      otherSeries.points.some(
        (p: { date: string; value: number }) =>
          p.date === day(-11) && p.value === 11,
      ),
    ).toBe(false);
  } finally {
    await otherCtx.close().catch(() => {});
  }
});
test("private fictional marker opt-in, user-defined goal and local idempotent measurement reminders", async ({
  page,
}) => {
  test.setTimeout(90000);
  await login(page, "verification_patient");
  const panel = page.locator(".descriptive-health");
  await expect(
    panel
      .getByRole("combobox", { name: "Extra fictional metric", exact: true })
      .locator('option[value="cycle_day"]'),
  ).toHaveCount(0);
  await panel
    .getByRole("checkbox", {
      name: /I confirm the private marker preference change/,
    })
    .check();
  await panel
    .getByRole("button", {
      name: "Enable private fictional marker",
      exact: true,
    })
    .click();
  await panel
    .getByRole("combobox", { name: "Extra fictional metric", exact: true })
    .selectOption("cycle_day");
  await panel.getByLabel("Extra recorded value", { exact: true }).fill("4");
  await panel
    .getByLabel("Extra recorded time (IST)", { exact: true })
    .fill(day(-1) + "T10:00");
  await panel
    .getByRole("checkbox", {
      name: "I confirm the additional measurement is fictional.",
      exact: true,
    })
    .check();
  const save = panel.getByRole("button", {
    name: "Save additional fictional measurement",
    exact: true,
  });
  await expect(save).toBeDisabled();
  await panel
    .getByRole("checkbox", {
      name: /I explicitly confirm this private marker is fictional/,
    })
    .check();
  const marker = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname ===
        "/api/v1/demo-descriptive-health/measurements" &&
      r.request().method() === "POST",
    { timeout: 15000 },
  );
  await save.click();
  expect((await payload(await marker)).id).toBeTruthy();
  await panel
    .getByRole("combobox", { name: "Comparison metric", exact: true })
    .selectOption("cycle_day");
  await panel
    .getByRole("button", { name: "Compare recorded periods", exact: true })
    .click();
  await expect(
    panel.getByRole("table", { name: "Recorded daily data for both periods" }),
  ).toContainText(day(-1));
  await panel
    .getByRole("checkbox", {
      name: /I confirm the private marker preference change/,
    })
    .check();
  await panel
    .getByRole("button", {
      name: "Disable private fictional marker",
      exact: true,
    })
    .click();
  await expect(
    panel
      .getByRole("combobox", { name: "Extra fictional metric", exact: true })
      .locator('option[value="cycle_day"]'),
  ).toHaveCount(0);
  expect(
    (
      await page.request.get(prefix + "/series?metric=cycle_day&range=week")
    ).status(),
  ).toBe(403);
  // Independent synthetic observation fixture for this test's target arithmetic.
  await payload(
    await page.request.post(prefix + "/measurements", {
      headers: { Origin: new URL(base).origin },
      data: {
        metric: "mood_score",
        value: 3,
        measuredAt: day(-4) + "T12:00:00+05:30",
        confirmFictional: true,
      },
    }),
  );
  await panel
    .getByRole("combobox", { name: "Target metric", exact: true })
    .selectOption("mood_score");
  await panel
    .getByLabel("User-defined fictional target", { exact: true })
    .fill("2");
  await panel
    .getByLabel("Target start date (IST)", { exact: true })
    .fill(day(-4));
  await panel.getByLabel("Target end date (IST)", { exact: true }).fill(day());
  await panel
    .getByRole("checkbox", {
      name: /I define this as an arbitrary fictional target/,
    })
    .check();
  const goal = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/demo-descriptive-health/goals" &&
      r.request().method() === "POST",
    { timeout: 15000 },
  );
  await panel
    .getByRole("button", { name: "Create fictional target", exact: true })
    .click();
  const goalId = (await payload(await goal)).id;
  const goalRow = panel.getByTestId("descriptive-goal-" + goalId);
  await expect(goalRow).toContainText("User-defined criterion met");
  await goalRow
    .getByRole("button", { name: "Archive fictional target", exact: true })
    .click();
  await expect(goalRow).toContainText("archived");
  await panel
    .getByRole("combobox", { name: "Measurement reminder metric", exact: true })
    .selectOption("height");
  await panel.getByLabel("Measurement reminder time (IST)").fill("00:00");
  await panel
    .getByLabel("Reminder start date (IST)", { exact: true })
    .fill(day());
  await panel
    .getByLabel("Reminder end date (IST)", { exact: true })
    .fill(day(1));
  await panel
    .getByRole("checkbox", {
      name: /I confirm this reminder is a fictional exercise/,
    })
    .check();
  const reminder = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname ===
        "/api/v1/demo-descriptive-health/reminders" &&
      r.request().method() === "POST",
    { timeout: 15000 },
  );
  await panel
    .getByRole("button", {
      name: "Create fictional measurement reminder",
      exact: true,
    })
    .click();
  const reminderId = (await payload(await reminder)).id;
  const row = panel.getByTestId("descriptive-reminder-" + reminderId);
  await expect(row.getByTestId("measurement-reminder-status")).toHaveText(
    "Today: due",
  );
  async function check() {
    const response = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/demo-descriptive-health/reminders/check" &&
        r.request().method() === "POST",
      { timeout: 15000 },
    );
    await panel
      .getByRole("button", {
        name: "Check due fictional measurement notices",
        exact: true,
      })
      .click();
    return payload(await response);
  }
  expect((await check()).delivered).toBeGreaterThanOrEqual(1);
  await expect(row.getByTestId("measurement-reminder-status")).toHaveText(
    "Today: notified",
  );
  expect((await check()).delivered).toBe(0);
  await row
    .getByRole("button", { name: "Mark fictional occurrence", exact: true })
    .click();
  await expect(row.getByTestId("measurement-reminder-status")).toHaveText(
    "Today: marked",
  );
  await row
    .getByRole("button", {
      name: "Edit fictional measurement reminder",
      exact: true,
    })
    .click();
  await expect(
    panel.getByRole("combobox", {
      name: "Measurement reminder metric",
      exact: true,
    }),
  ).toBeDisabled();
  await panel
    .getByRole("checkbox", {
      name: "Enable local training reminder",
      exact: true,
    })
    .uncheck();
  await panel
    .getByRole("checkbox", {
      name: /I confirm this reminder is a fictional exercise/,
    })
    .check();
  await panel
    .getByRole("button", {
      name: "Update fictional measurement reminder",
      exact: true,
    })
    .click();
  await expect(row.getByTestId("measurement-reminder-status")).toHaveText(
    "Today: disabled",
  );
});

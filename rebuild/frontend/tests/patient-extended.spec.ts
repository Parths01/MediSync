import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;
test.setTimeout(90_000);
test.use({ timezoneId: "Asia/Kolkata", acceptDownloads: true });
const today = (offset = 0) =>
  new Date(Date.now() + 19800000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
async function login(page: import("@playwright/test").Page) {
  if (!password) throw Error("DEMO_PASSWORD required; synthetic fixture only.");
  await page.goto(base + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /hello, demo/i, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByText("Demo workspace. Do not enter real patient information."),
  ).toBeVisible();
}
test("demo patient saves real synthetic measurement, goal, report, CSV and PDF", async ({
  page,
}) => {
  await login(page);
  await page.goto(base + "/dashboard/health");
  await expect(
    page.getByRole("heading", { name: "Health tracking goals" }),
  ).toBeVisible();
  const goals = page.getByRole("region", { name: "Health tracking goals" });
  const goalList = await page.request.get(
    base + "/api/v1/health-tracking/goals",
  );
  expect(goalList.ok()).toBeTruthy();
  const existing = (await goalList.json()).data as {
    metric: string;
    status: string;
    startDate: string;
    endDate: string;
  }[];
  const candidates = [
    { key: "steps", label: "Steps", value: "1234", target: "1300" },
    { key: "water", label: "Water", value: "123", target: "130" },
    { key: "sleep", label: "Sleep", value: "3.25", target: "4" },
  ];
  const choice = candidates.find(
    (c) =>
      !existing.some(
        (g) =>
          g.status === "ACTIVE" &&
          g.metric === c.key &&
          g.startDate <= today() &&
          g.endDate >= today(-1),
      ),
  );
  if (!choice)
    throw Error("Synthetic fixture needs an available metric for this test.");
  await page.getByLabel("Measurement (unit)").selectOption(choice.key);
  await page.getByLabel("Measured value in the listed unit").fill(choice.value);
  await page
    .getByLabel("Measured at", { exact: true })
    .fill(new Date(Date.now() + 19800000 - 1000).toISOString().slice(0, 16));
  await page.getByRole("button", { name: "Save reading", exact: true }).click();
  await expect(
    page.getByText("Saved successfully.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Refresh goals" }).click();
  await goals.getByLabel("Goal measurement").selectOption(choice.key);
  await goals
    .getByLabel("Personal target", { exact: true })
    .fill(choice.target);
  await goals.getByLabel("Comparison direction").selectOption("at_least");
  await goals.getByLabel("Goal start date").fill(today(-1));
  await goals.getByLabel("Goal end date").fill(today());
  const created = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/health-tracking/goals") &&
      r.request().method() === "POST",
  );
  await goals.getByRole("button", { name: "Save tracking goal" }).click();
  expect((await created).ok()).toBeTruthy();
  await expect(
    goals.getByText("Self-entered tracking goal saved.", { exact: true }),
  ).toBeVisible();
  const card = goals
    .getByRole("article", { name: choice.label + " tracking goal" })
    .filter({ hasText: "Active" });
  await expect(card).toBeVisible();
  await expect(card.getByText(/Latest recorded:/)).toBeVisible();
  await card.getByRole("button", { name: "Edit goal", exact: true }).click();
  await goals.getByLabel("Comparison direction").selectOption("track_only");
  await goals.getByRole("button", { name: "Update tracking goal" }).click();
  await expect(
    goals.getByText("Self-entered tracking goal updated.", { exact: true }),
  ).toBeVisible();
  await expect(card.getByText(/Track only/)).toBeVisible();
  const report = page.getByRole("region", {
    name: "Measurement report & exports",
  });
  await report.getByLabel("Report from").fill(today(-1));
  await report.getByLabel("Report to").fill(today());
  await report.getByLabel("Report measurement").selectOption(choice.key);
  await report.getByRole("button", { name: "View measurement report" }).click();
  const table = report.getByRole("region", {
    name: "Measurement report results",
  });
  await expect(
    table.getByRole("cell", { name: choice.value, exact: true }).first(),
  ).toBeVisible();
  const csv = page.waitForEvent("download");
  await report
    .getByRole("button", { name: "Download CSV", exact: true })
    .click();
  const csvFile = await csv;
  const csvPath = await csvFile.path();
  if (!csvPath) throw Error("CSV download missing");
  const csvText = await readFile(csvPath, "utf8");
  expect(csvText).toContain("measured_at_utc,metric,value,unit,source");
  expect(csvText).toContain("," + choice.key + "," + choice.value + ",");
  const pdf = page.waitForEvent("download");
  await report
    .getByRole("button", { name: "Download PDF", exact: true })
    .click();
  const pdfFile = await pdf;
  const pdfPath = await pdfFile.path();
  if (!pdfPath) throw Error("PDF download missing");
  expect((await readFile(pdfPath)).subarray(0, 5).toString()).toBe("%PDF-");
  await page.reload();
  await expect(card.getByText(/Track only/)).toBeVisible();
  await card.getByRole("button", { name: "Archive goal", exact: true }).click();
  await card.getByRole("button", { name: "Confirm archive goal" }).click();
  await expect(
    goals.getByText("Goal archived.", { exact: true }),
  ).toBeVisible();
  await expect(
    goals
      .getByRole("article", { name: choice.label + " tracking goal" })
      .filter({ hasText: "Archived" })
      .first(),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    goals.getByRole("heading", { name: "Health tracking goals" }),
  ).toBeVisible();
  await expect(
    report.getByRole("region", { name: "Measurement report results" }),
  ).toBeVisible();
  const layout = await page.evaluate(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    const width = document.documentElement.scrollWidth;
    const offenders =
      width > innerWidth + 1
        ? Array.from(document.querySelectorAll("body *"))
            .map((element) => ({
              element,
              rect: element.getBoundingClientRect(),
            }))
            .filter(
              ({ rect }) =>
                rect.width > 0 &&
                (rect.right > innerWidth + 1 || rect.left < -1),
            )
            .sort((a, b) => b.rect.right - a.rect.right)
            .slice(0, 30)
            .map(({ element, rect }) => {
              const parent = element.parentElement;
              const css = getComputedStyle(element);
              return {
                tag: element.tagName,
                className:
                  typeof element.className === "string"
                    ? element.className
                    : "",
                parentClass:
                  parent && typeof parent.className === "string"
                    ? parent.className
                    : "",
                right: Math.round(rect.right),
                left: Math.round(rect.left),
                width: Math.round(rect.width),
                scrollWidth: element.scrollWidth,
                clientWidth: element.clientWidth,
                overflowX: css.overflowX,
                minWidth: css.minWidth,
                gridTemplateColumns: css.gridTemplateColumns,
              };
            })
        : [];
    return { width, viewport: innerWidth, offenders };
  });
  expect(
    layout.width,
    "Health mobile layout offenders: " + JSON.stringify(layout),
  ).toBeLessThanOrEqual(391);
});
test("demo patient reads due adherence, snoozes, logs skipped and tracks refill date", async ({
  page,
}) => {
  await login(page);
  await page.goto(base + "/dashboard/reminders");
  const panel = page.getByRole("region", {
    name: "Reminder adherence",
    exact: true,
  });
  await expect(panel).toBeVisible();
  const name = "Synthetic reminder " + Date.now();
  await page.getByLabel("Medicine name", { exact: true }).fill(name);
  await page
    .getByLabel("Dose as instructed", { exact: true })
    .fill("Fictional test label only");
  await page.getByLabel("Reminder time", { exact: true }).fill("00:00");
  await page.getByLabel("Start date", { exact: true }).fill(today());
  await page.getByLabel("End date", { exact: true }).fill(today());
  await page
    .getByRole("button", { name: "Save reminder", exact: true })
    .click();
  await expect(
    page.getByText("Reminder saved.", { exact: true }),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Refresh adherence" }).click();
  const row = panel.getByRole("row").filter({ hasText: name });
  await expect(row.getByText("Due", { exact: true })).toBeVisible();
  const staysToday =
    new Date(Date.now() + 19800000 + 5 * 60000).toISOString().slice(0, 10) ===
    today();
  if (staysToday) {
    await row.getByLabel("Snooze duration for " + name).selectOption("5");
    await row.getByRole("button", { name: "Snooze", exact: true }).click();
    await expect(row.getByText("Snoozed", { exact: true })).toBeVisible();
    await page.reload();
    await expect(row.getByText("Snoozed", { exact: true })).toBeVisible();
  } else {
    await expect(
      row.getByRole("button", { name: "Snooze", exact: true }),
    ).toBeDisabled();
  }
  await row.getByRole("button", { name: "Log skipped" }).click();
  await expect(row.getByText("Skipped", { exact: true })).toBeVisible();
  const selector = panel.getByLabel("Reminder for refill tracking");
  const label = await selector
    .locator("option")
    .filter({ hasText: name })
    .textContent();
  if (!label) throw Error("New reminder unavailable for refill");
  await selector.selectOption({ label });
  const refill = panel.getByRole("article", {
    name: "Refill tracking for " + name + " at 00:00 IST",
    exact: true,
  });
  await panel
    .getByRole("form", { name: "Manage refill tracking" })
    .getByLabel("Refill tracking date", { exact: true })
    .fill(today(10));
  await panel.getByRole("button", { name: "Save refill date" }).click();
  await expect(
    refill.getByText("Refill tracking date: " + today(10), { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(row.getByText("Skipped", { exact: true })).toBeVisible();
  await expect(
    refill.getByText("Refill tracking date: " + today(10), { exact: true }),
  ).toBeVisible();
  await selector.selectOption({ label });
  await panel.getByRole("button", { name: "Clear refill date" }).click();
  await expect(
    panel.getByText("Refill tracking date cleared.", { exact: true }),
  ).toBeVisible();
  await expect(
    refill.getByText("No refill tracking date", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    refill.getByText("No refill tracking date", { exact: true }),
  ).toBeVisible();
});

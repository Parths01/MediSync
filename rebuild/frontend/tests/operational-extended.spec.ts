import {
  test,
  expect,
  type Page,
  type APIResponse,
  type Response,
} from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const headers = { Origin: new URL(base).origin };
test.setTimeout(60000);
async function login(page: Page, role: string) {
  const password = process.env.DEMO_PASSWORD;
  if (!password)
    throw Error("DEMO_PASSWORD required for synthetic operations tests");
  page.setDefaultTimeout(15000);
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(role + "@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible({ timeout: 15000 });
}
async function nav(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name, exact: true })
    .click();
}
async function payload(response: APIResponse | Response) {
  expect(response.ok()).toBeTruthy();
  return (await response.json()).data;
}
const future = (days: number) =>
  new Date(Date.now() + days * 86400000 + 19800000).toISOString().slice(0, 10);
async function choose(page: Page, name: string) {
  const select = page.getByRole("combobox", { name, exact: true });
  await expect(select.locator("option").nth(1)).toBeAttached();
  await select.selectOption({ index: 1 });
}
test("pharmacist training stock is persisted with scoped movements", async ({
  page,
}) => {
  await login(page, "pharmacist");
  await nav(page, "Pharmacy requests");
  const panel = page.locator(".operational-panel").filter({
    has: page.getByRole("heading", {
      name: "Training inventory",
      exact: true,
    }),
  });
  await choose(page, "Training organization");
  await choose(page, "Training medicine");
  const label = "DEMO-BATCH-" + Date.now();
  await panel.getByLabel("Batch label").fill(label);
  await panel.getByLabel("Opening count").fill("12");
  const created = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/operational-tools/pharmacy/batches") &&
      r.request().method() === "POST",
  );
  await panel
    .getByRole("button", { name: "Record training batch", exact: true })
    .click();
  const batch = await payload(await created);
  const row = panel.getByTestId("training-batch-" + batch.id);
  await expect(row).toContainText("Count: 12");
  await row
    .getByRole("button", { name: "Stock & history", exact: true })
    .click();
  const movement = panel.getByRole("combobox", {
    name: "Movement",
    exact: true,
  });
  await expect(movement).toBeVisible({ timeout: 15000 });
  await movement.selectOption("REMOVE");
  await panel.getByLabel("Movement quantity").fill("3");
  const stockChange = page.waitForResponse(
    (r) =>
      r
        .url()
        .endsWith(
          "/api/v1/operational-tools/pharmacy/batches/" + batch.id + "/stock",
        ) && r.request().method() === "PATCH",
    { timeout: 15000 },
  );
  await panel
    .getByRole("button", { name: "Record stock movement", exact: true })
    .click();
  expect((await payload(await stockChange)).quantity).toBe(9);
  await expect(row).toContainText("Count: 9", { timeout: 15000 });
  await expect(
    panel.getByText("remove 3 · balance 9 · training count", { exact: true }),
  ).toBeVisible();
});
test("reviewed lab request progresses through training specimen chain only", async ({
  page,
  browser,
}) => {
  const patientCtx = await browser.newContext();
  try {
    const patient = await patientCtx.newPage();
    await login(patient, "patient");
    await login(page, "lab_technician");
    const labs = await payload(
      await patient.request.get(base + "/api/v1/laboratories"),
    );
    const lab = labs.find(
      (l: { isDemo: boolean; name: string }) =>
        l.isDemo && l.name === "Demo Testing Laboratory",
    );
    expect(lab).toBeTruthy();
    const tests = await payload(
      await patient.request.get(base + "/api/v1/lab-tests?labId=" + lab.id),
    );
    const item = tests.find((t: { isDemo: boolean }) => t.isDemo);
    expect(item).toBeTruthy();
    const request = await payload(
      await patient.request.post(base + "/api/v1/lab-bookings", {
        headers,
        data: { labId: lab.id, testId: item.id, requestedDate: future(54) },
      }),
    );
    await payload(
      await page.request.patch(
        base + "/api/v1/lab-bookings/" + request.id + "/status",
        { headers, data: { status: "REVIEWED" } },
      ),
    );
    await nav(page, "Lab requests");
    const row = page.getByTestId("training-sample-" + request.id);
    await row
      .getByRole("button", { name: "Register fictional sample", exact: true })
      .click();
    await expect(row.getByTestId("sample-stage")).toContainText(
      " · registered",
    );
    await expect(row).toContainText("DEMO-SAMPLE-");
    for (const stage of ["received", "processing", "completed"]) {
      await row
        .getByRole("button", { name: "Mark " + stage, exact: true })
        .click();
      await expect(row.getByTestId("sample-stage")).toContainText(
        " · " + stage,
      );
    }
    await row
      .getByRole("button", { name: "View sample history", exact: true })
      .click();
    const history = row.locator("ol li");
    await expect(history).toHaveCount(4);
    await expect(history.last()).toContainText("completed");
    expect(
      (
        await patient.request.get(base + "/api/v1/operational-tools/laboratory")
      ).status(),
    ).toBe(403);
  } finally {
    await patientCtx.close().catch(() => {});
  }
});
test("hospital training staff shift, equipment state and bed aggregate", async ({
  page,
}) => {
  await login(page, "hospital_admin");
  await nav(page, "Hospital intake");
  const panel = page.locator(".operational-panel").filter({
    has: page.getByRole("heading", {
      name: "Training hospital operations",
      exact: true,
    }),
  });
  await choose(page, "Shift organization");
  await choose(page, "Training staff");
  await panel.getByLabel("Shift date").fill(future(67));
  const shift = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/operational-tools/hospital/shifts") &&
      r.request().method() === "POST",
  );
  await panel
    .getByRole("button", { name: "Record training shift", exact: true })
    .click();
  const shiftId = (await payload(await shift)).id;
  const shiftRow = panel.getByTestId("training-shift-" + shiftId);
  await expect(shiftRow).toContainText("active");
  await shiftRow
    .getByRole("button", { name: "Cancel training shift", exact: true })
    .click();
  await expect(shiftRow).toContainText("cancelled");
  await choose(page, "Equipment organization");
  const label = "Demo Equipment Desk " + Date.now();
  await panel.getByLabel("Equipment label").fill(label);
  const created = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/operational-tools/hospital/equipment") &&
      r.request().method() === "POST",
  );
  await panel
    .getByRole("button", { name: "Record fictional equipment", exact: true })
    .click();
  const equipmentId = (await payload(await created)).id;
  const row = panel.getByTestId("training-equipment-" + equipmentId);
  await expect(row).toContainText("available");
  await row
    .getByRole("button", { name: "Mark maintenance", exact: true })
    .click();
  await expect(row.locator("p")).toContainText(" · maintenance");
  await row.getByRole("button", { name: "Mark retired", exact: true }).click();
  await expect(row.locator("p")).toContainText(" · retired");
  await expect(row.getByRole("button")).toHaveCount(0);
  await expect(
    panel.getByRole("heading", {
      name: "Synthetic bed activity summary",
      exact: true,
    }),
  ).toBeVisible();
});

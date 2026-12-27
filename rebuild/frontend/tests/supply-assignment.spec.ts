import {
  test,
  expect,
  type Page,
  type APIResponse,
  type Response,
} from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  headers = { Origin: new URL(base).origin };
const future = (days: number) =>
  new Date(Date.now() + (days * 1440 + 330) * 60000).toISOString().slice(0, 10);
async function login(page: Page, role: string) {
  const password = process.env.DEMO_PASSWORD;
  if (!password)
    throw Error("DEMO_PASSWORD required for synthetic training test");
  page.setDefaultTimeout(15000);
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(role + "@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  const loginReceipt = page.waitForResponse(
    r => new URL(r.url()).pathname === "/api/v1/auth/login" && r.request().method() === "POST",
    { timeout: 15_000 },
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const loginResponse = await loginReceipt;
  expect(loginResponse.ok(), "Synthetic fixture sign-in HTTP status: " + loginResponse.status()).toBeTruthy();
  await expect(page.getByRole("navigation", { name: "Workspace navigation" })).toBeVisible({timeout: 15_000});
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
}
async function nav(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name, exact: true })
    .click();
}
async function data(r: APIResponse | Response) {
  expect(r.ok()).toBeTruthy();
  return (await r.json()).data;
}
test("fictional supplier purchase receives exactly one local stock movement and analytics reflect it", async ({
  page,
}) => {
  test.setTimeout(90000);
  await login(page, "pharmacist");
  await nav(page, "Pharmacy requests");
  const inventory = await data(
    await page.request.get(base + "/api/v1/operational-tools/pharmacy"),
  );
  const org = inventory.organizations.find(
    (o: { name: string }) => o.name === "Demo Learning Pharmacy",
  );
  expect(org).toBeTruthy();
  const item = inventory.catalog.find(
    (c: { organizationId: number }) => c.organizationId === org.id,
  );
  expect(item).toBeTruthy();
  const old = page.locator(".operational-panel").filter({
    has: page.getByRole("heading", {
      name: "Training inventory",
      exact: true,
    }),
  });
  await old
    .getByRole("combobox", { name: "Training organization", exact: true })
    .selectOption(String(org.id));
  await old
    .getByRole("combobox", { name: "Training medicine", exact: true })
    .selectOption(String(item.medicineId));
  const label = "DEMO-BATCH-" + Date.now();
  await old.getByLabel("Batch label").fill(label);
  await old.getByLabel("Opening count").fill("12");
  await old.getByLabel("Fictional expiry date").fill(future(60));
  const batchResponse = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname ===
        "/api/v1/operational-tools/pharmacy/batches" &&
      r.request().method() === "POST",
  );
  await old
    .getByRole("button", { name: "Record training batch", exact: true })
    .click();
  const batch = await data(await batchResponse);
  const batchRow = old.getByTestId("training-batch-" + batch.id);
  await expect(batchRow).toContainText("Count: 12");
  const panel = page.locator(".supply-assignment").filter({
    has: page.getByRole("heading", {
      name: "Fictional suppliers and purchase-count exercises",
      exact: true,
    }),
  });
  await panel
    .getByRole("combobox", { name: "Supply organization", exact: true })
    .selectOption(String(org.id));
  const supplyPath = base + "/api/v1/demo-pharmacy-supply";
  let supply = await data(
    await page.request.get(supplyPath + "?organizationId=" + org.id),
  );
  const unused = ["DEMO-SUPPLIER-A", "DEMO-SUPPLIER-B", "DEMO-SUPPLIER-C"].find(
    (label) =>
      !supply.suppliers.some((s: { label: string }) => s.label === label),
  );
  let supplier;
  if (unused) {
    await panel
      .getByRole("combobox", { name: "Unused supplier label", exact: true })
      .selectOption(unused);
    const created = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/demo-pharmacy-supply/suppliers" &&
        r.request().method() === "POST",
    );
    await panel
      .getByRole("button", { name: "Create fictional supplier", exact: true })
      .click();
    supplier = await data(await created);
    expect(supplier.label).toBe(unused);
  } else {
    supplier = supply.suppliers[0];
    expect(supplier).toBeTruthy();
  }
  await panel
    .getByRole("combobox", { name: "Fictional supplier", exact: true })
    .selectOption(String(supplier.id));
  await panel
    .getByRole("combobox", { name: "Eligible training batch", exact: true })
    .selectOption(String(batch.id));
  await panel.getByLabel("Requested training units").fill("7");
  const before = await data(
    await page.request.get(supplyPath + "/analytics?organizationId=" + org.id),
  );
  const request = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/demo-pharmacy-supply/purchases" &&
      r.request().method() === "POST",
  );
  await panel
    .getByRole("button", { name: "Request fictional purchase", exact: true })
    .click();
  const purchase = await data(await request);
  const row = panel.getByTestId("training-purchase-" + purchase.id);
  await expect(row.getByTestId("purchase-training-status")).toHaveText(
    "Status: requested",
  );
  const receipt = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname ===
        "/api/v1/demo-pharmacy-supply/purchases/" + purchase.id &&
      r.request().method() === "PATCH",
  );
  await row
    .getByRole("button", { name: "Receive training count", exact: true })
    .click();
  const received = await data(await receipt);
  expect(received.receivedMovementId).toBeTruthy();
  await expect(row.getByTestId("purchase-training-status")).toHaveText(
    "Status: received",
  );
  await expect(batchRow).toContainText("Count: 19");
  await expect(
    row.getByRole("button", { name: "Receive training count", exact: true }),
  ).toHaveCount(0);
  const after = await data(
    await page.request.get(supplyPath + "/analytics?organizationId=" + org.id),
  );
  expect(after.unitCount).toBe(before.unitCount + 7);
  expect(after.purchases.receivedUnits).toBe(
    before.purchases.receivedUnits + 7,
  );
  expect(after.movements.addedUnits).toBe(before.movements.addedUnits + 7);
  await expect(
    panel
      .locator("dl div")
      .filter({
        has: page.getByText("Received training units", { exact: true }),
      })
      .locator("dd"),
  ).toHaveText(String(after.purchases.receivedUnits));
  const duplicate = await page.request.patch(
    supplyPath + "/purchases/" + purchase.id,
    { headers, data: { action: "receive" } },
  );
  expect(duplicate.status()).toBe(409);
  await expect(batchRow).toContainText("Count: 19");
});
test("registered training sample assignment release blocks advancement until claimed again", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const patientContext = await browser.newContext();
  try {
    const patient = await patientContext.newPage();
    await login(patient, "patient");
    await login(page, "lab_technician");
    const labs = await data(
      await patient.request.get(base + "/api/v1/laboratories"),
    );
    const lab = labs.find(
      (l: { isDemo: boolean; name: string }) =>
        l.isDemo && l.name === "Demo Testing Laboratory",
    );
    expect(lab).toBeTruthy();
    const tests = await data(
      await patient.request.get(base + "/api/v1/lab-tests?labId=" + lab.id),
    );
    const item = tests.find((t: { isDemo: boolean }) => t.isDemo);
    expect(item).toBeTruthy();
    const request = await data(
      await patient.request.post(base + "/api/v1/lab-bookings", {
        headers,
        data: { labId: lab.id, testId: item.id, requestedDate: future(88) },
      }),
    );
    await data(
      await page.request.patch(
        base + "/api/v1/lab-bookings/" + request.id + "/status",
        { headers, data: { status: "REVIEWED" } },
      ),
    );
    await nav(page, "Lab requests");
    const sample = page.getByTestId("training-sample-" + request.id);
    await sample
      .getByRole("button", { name: "Register fictional sample", exact: true })
      .click();
    await expect(sample.getByTestId("sample-stage-assignment")).toHaveText(
      "Assigned to you",
    );
    await expect(
      sample.getByRole("button", { name: "Mark received", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("combobox", { name: "Assignment laboratory", exact: true })
      .selectOption(String(lab.id));
    const assignment = page.getByTestId("lab-assignment-" + request.id);
    await expect(assignment.getByTestId("sample-assignment-status")).toHaveText(
      "Assigned to you",
    );
    await assignment
      .getByRole("button", { name: "Release training assignment", exact: true })
      .click();
    await expect(assignment.getByTestId("sample-assignment-status")).toHaveText(
      "Unassigned",
    );
    await expect(
      sample.getByRole("button", { name: "Mark received", exact: true }),
    ).toHaveCount(0);
    const blocked = await page.request.patch(
      base + "/api/v1/operational-tools/laboratory/" + request.id + "/stage",
      { headers, data: { stage: "RECEIVED", confirmedTraining: true } },
    );
    expect(blocked.status()).toBe(409);
    await assignment
      .getByRole("button", { name: "Claim training sample", exact: true })
      .click();
    await expect(assignment.getByTestId("sample-assignment-status")).toHaveText(
      "Assigned to you",
    );
    await sample
      .getByRole("button", { name: "Mark received", exact: true })
      .click();
    await expect(sample.getByTestId("sample-stage")).toContainText(
      " · received",
    );
    await assignment
      .getByRole("button", { name: "View assignment history", exact: true })
      .click();
    const history = assignment.locator("ol li");
    await expect(history).toHaveCount(3);
    await expect(history.nth(0)).toContainText("register");
    await expect(history.nth(1)).toContainText("release");
    await expect(history.nth(2)).toContainText("claim");
    const denied = await patient.request.get(
      base + "/api/v1/demo-lab-assignment?organizationId=" + lab.id,
    );
    expect(denied.status()).toBe(403);
  } finally {
    await patientContext.close().catch(() => {});
  }
});

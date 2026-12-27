import {
  test,
  expect,
  type Page,
  type APIResponse,
  type Response,
} from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  headers = { Origin: new URL(base).origin };
const shop = base + "/api/v1/demo-pharmacy-shopping",
  lab = base + "/api/v1/demo-lab-packages";
const date = (n = 0) =>
  new Date(Date.now() + (n * 1440 + 330) * 60000).toISOString().slice(0, 10);
async function data(r: APIResponse | Response) {
  expect(r.ok()).toBeTruthy();
  return (await r.json()).data;
}
async function login(page: Page, role: string) {
  const password = process.env.DEMO_PASSWORD;
  if (!password)
    throw Error("DEMO_PASSWORD required synthetic shopping/package test");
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
}
async function nav(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name, exact: true })
    .click();
}
test("training cart checkout creates requests once, retains new cart on replay and never deducts training stock", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const otherCtx = await browser.newContext();
  try {
    await login(page, "patient");
    let initial = await data(await page.request.get(shop));
    expect(initial.cart).toHaveLength(0);
    const item = initial.catalog.find(
      (i: {
        eligible: boolean;
        availability: string;
        trainingAvailableUnits: number | null;
      }) =>
        i.eligible &&
        (i.availability === "UNKNOWN" ||
          (i.availability === "AVAILABLE" &&
            Number(i.trainingAvailableUnits) >= 2)),
    );
    expect(item).toBeTruthy();
    const id = item.pharmacyId + "-" + item.medicineId;
    await nav(page, "Pharmacy requests");
    const panel = page
      .locator(".cart-package-tools")
      .filter({
        has: page.getByRole("heading", {
          name: "Fictional pharmacy wishlist and cart",
          exact: true,
        }),
      });
    const catalog = panel.getByTestId("shopping-catalog-" + id);
    if (
      !initial.wishlist.some(
        (w: { pharmacyId: number; medicineId: number }) =>
          w.pharmacyId === item.pharmacyId && w.medicineId === item.medicineId,
      )
    )
      await catalog
        .getByRole("button", { name: "Save to training wishlist", exact: true })
        .click();
    await expect(panel.getByTestId("wishlist-" + id)).toBeVisible();
    await catalog
      .getByRole("button", { name: "Add to training cart", exact: true })
      .click();
    const cart = panel.getByTestId("cart-line-" + id);
    await expect(cart).toBeVisible();
    await cart.getByLabel("Cart training quantity", { exact: true }).fill("2");
    await cart
      .getByRole("button", { name: "Update training quantity", exact: true })
      .click();
    await expect(cart).toContainText("Quantity: 2");
    await page.reload();
    await expect(cart).toContainText("Quantity: 2");
    const submit = panel.getByRole("button", {
      name: "Record training checkout",
      exact: true,
    });
    await expect(submit).toBeDisabled();
    await panel
      .getByRole("checkbox", {
        name: /I confirm the local training checkout only/,
      })
      .check();
    const posted = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/demo-pharmacy-shopping/checkout" &&
        r.request().method() === "POST",
      { timeout: 15000 },
    );
    await submit.click();
    const response = await posted;
    expect(response.status()).toBe(201);
    const receipt = await data(response);
    expect(receipt.items).toHaveLength(1);
    expect(receipt.items[0].quantity).toBe(2);
    expect(receipt.items[0].status).toBe("REQUESTED");
    expect(receipt.illustrativeTotalPaise).toBe(5000);
    await expect(
      panel.getByTestId("training-receipt-" + receipt.id),
    ).toContainText("no payment");
    await expect(cart).toHaveCount(0);
    const after = await data(await page.request.get(shop));
    const unchanged = after.catalog.find(
      (i: { pharmacyId: number; medicineId: number }) =>
        i.pharmacyId === item.pharmacyId && i.medicineId === item.medicineId,
    );
    expect(unchanged.trainingAvailableUnits).toBe(item.trainingAvailableUnits);
    await catalog
      .getByRole("button", { name: "Add to training cart", exact: true })
      .click();
    await expect(cart).toContainText("Quantity: 1");
    const replay = await page.request.post(shop + "/checkout", {
      headers,
      data: { checkoutKey: receipt.checkoutKey, confirmedTraining: true },
    });
    expect(replay.status()).toBe(200);
    expect((await data(replay)).id).toBe(receipt.id);
    const replayed = await data(await page.request.get(shop));
    expect(replayed.cart).toHaveLength(1);
    expect(replayed.cart[0].quantity).toBe(1);
    await cart
      .getByRole("button", { name: "Remove training cart item", exact: true })
      .click();
    await expect(cart).toHaveCount(0);
    await panel
      .getByTestId("wishlist-" + id)
      .getByRole("button", { name: "Remove wishlist item", exact: true })
      .click();
    await expect(panel.getByTestId("wishlist-" + id)).toHaveCount(0);
    const other = await otherCtx.newPage();
    await login(other, "verification_patient");
    const isolated = await data(await other.request.get(shop));
    expect(
      isolated.orders.some((r: { id: number }) => r.id === receipt.id),
    ).toBe(false);
  } finally {
    await otherCtx.close().catch(() => {});
  }
});
test("scoped lab package creation, explicit date request, private ICS and disabled-package review", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const techCtx = await browser.newContext(),
    otherCtx = await browser.newContext();
  try {
    const tech = await techCtx.newPage();
    await login(tech, "lab_technician");
    await nav(tech, "Lab requests");
    await login(page, "patient");
    await nav(page, "Lab requests");
    const dataSet = await data(await tech.request.get(lab));
    const org = dataSet.organizations.find(
      (o: { name: string }) => o.name === "Demo Testing Laboratory",
    );
    expect(org).toBeTruthy();
    const items = dataSet.catalog.filter(
      (c: { labId: number }) => c.labId === org.id,
    );
    expect(items.length).toBeGreaterThanOrEqual(2);
    const label = ["DEMO-PACKAGE-A", "DEMO-PACKAGE-B", "DEMO-PACKAGE-C"].find(
      (l) =>
        !dataSet.packages.some(
          (p: { label: string; labId: number }) =>
            p.labId === org.id && p.label === l,
        ),
    );
    expect(label).toBeTruthy();
    const panel = tech
      .locator(".cart-package-tools")
      .filter({
        has: tech.getByRole("heading", {
          name: "Fictional package catalog and review",
          exact: true,
        }),
      });
    await panel
      .getByRole("combobox", { name: "Package laboratory", exact: true })
      .selectOption(String(org.id));
    await panel
      .getByRole("combobox", { name: "Fixed package label", exact: true })
      .selectOption(label!);
    for (const i of items.slice(0, 2))
      await panel.getByRole("checkbox", { name: i.name, exact: true }).check();
    const create = panel.getByRole("button", {
      name: "Create fictional lab package",
      exact: true,
    });
    await expect(create).toBeDisabled();
    await panel
      .getByRole("checkbox", {
        name: "I confirm this package is administrative training only.",
        exact: true,
      })
      .check();
    const created = tech.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/demo-lab-packages/packages" &&
        r.request().method() === "POST",
      { timeout: 15000 },
    );
    await create.click();
    const pkg = await data(await created);
    expect(pkg.illustrativePricePaise).toBe(10000);
    const techCard = panel.getByTestId("training-package-" + pkg.id);
    await expect(techCard).toContainText(
      "no clinical preparation instructions",
    );
    await page.reload();
    const patientPanel = page
      .locator(".cart-package-tools")
      .filter({
        has: page.getByRole("heading", {
          name: "Fictional lab package date requests",
          exact: true,
        }),
      });
    await patientPanel
      .getByRole("combobox", {
        name: "Available training package",
        exact: true,
      })
      .selectOption(String(pkg.id));
    await patientPanel
      .getByLabel("Training requested date (IST)", { exact: true })
      .fill(date(29));
    const book = patientPanel.getByRole("button", {
      name: "Request training package date",
      exact: true,
    });
    await expect(book).toBeDisabled();
    await patientPanel
      .getByRole("checkbox", {
        name: /I confirm this date request is fictional training only/,
      })
      .check();
    const booked = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/demo-lab-packages/bookings" &&
        r.request().method() === "POST",
      { timeout: 15000 },
    );
    await book.click();
    const booking = await data(await booked);
    expect(booking.status).toBe("REQUESTED");
    const row = patientPanel.getByTestId(
      "training-package-booking-" + booking.id,
    );
    await expect(row.getByTestId("package-booking-status")).toHaveText(
      "Training status: requested",
    );
    const calendar = page.waitForEvent("download", { timeout: 15000 });
    await row
      .getByRole("button", {
        name: "Download training calendar reminder",
        exact: true,
      })
      .click();
    expect((await calendar).suggestedFilename()).toMatch(/\.ics$/);
    const ics = await page.request.get(
      lab + "/bookings/" + booking.id + "/calendar.ics",
    );
    expect(ics.ok()).toBeTruthy();
    const text = await ics.text();
    expect(text).toContain(
      "DTSTART;VALUE=DATE:" + date(29).replaceAll("-", ""),
    );
    expect(text).toContain("SUMMARY:MediSync demo package date exercise");
    expect(text).not.toContain(pkg.label);
    await panel
      .getByRole("button", {
        name: "Refresh package training records",
        exact: true,
      })
      .click();
    await techCard
      .getByRole("button", { name: "Disable training package", exact: true })
      .click();
    await expect(techCard.getByTestId("package-training-status")).toHaveText(
      "Not available for new training requests",
    );
    const review = panel.getByTestId("training-package-booking-" + booking.id);
    await review
      .getByRole("button", {
        name: "Mark package exercise reviewed",
        exact: true,
      })
      .click();
    await expect(review.getByTestId("package-booking-status")).toHaveText(
      "Training status: reviewed",
    );
    await patientPanel
      .getByRole("button", {
        name: "Refresh package training records",
        exact: true,
      })
      .click();
    await expect(row.getByTestId("package-booking-status")).toHaveText(
      "Training status: reviewed",
    );
    await expect(
      patientPanel
        .getByRole("combobox", {
          name: "Available training package",
          exact: true,
        })
        .locator('option[value="' + pkg.id + '"]'),
    ).toHaveCount(0);
    const other = await otherCtx.newPage();
    await login(other, "verification_patient");
    expect(
      (
        await other.request.get(
          lab + "/bookings/" + booking.id + "/calendar.ics",
        )
      ).status(),
    ).toBe(404);
  } finally {
    await techCtx.close().catch(() => {});
    await otherCtx.close().catch(() => {});
  }
});

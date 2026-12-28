import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  password = process.env.DEMO_PASSWORD,
  headers = { Origin: new URL(base).origin };
test.setTimeout(100_000);
test.use({ trace: "off", screenshot: "off", video: "off" });
async function login(page: Page, email: string) {
  if (!password) throw Error("DEMO_PASSWORD required; synthetic fixture only.");
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(15_000);
  await page.goto(base + "/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const login = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/auth/login" &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const receipt = await login;
  expect(receipt.ok(), "Synthetic login HTTP " + receipt.status()).toBeTruthy();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
}
test("advanced public city filters return actual eligible results and save only explicit public suggestions privately", async ({
  page,
  browser,
}) => {
  const visitor = await browser.newContext();
  try {
    const publicPage = await visitor.newPage();
    await publicPage.goto(base + "/doctors");
    await publicPage
      .getByRole("button", { name: "Advanced search", exact: true })
      .click();
    const publicDialog = publicPage.getByRole("dialog", {
      name: "Advanced search",
      exact: true,
    });
    await expect(publicDialog).toBeVisible();
    await expect(
      publicDialog.getByRole("button", { name: "Own private titles" }),
    ).toHaveCount(0);
    await publicDialog
      .getByLabel("Advanced search category")
      .selectOption("doctor");
    await publicDialog
      .getByRole("button", { name: "Run advanced search" })
      .click();
    await expect(publicDialog.locator("article").first()).toBeVisible();
    await expect(
      publicDialog.getByRole("button", { name: "Save public suggestion" }),
    ).toHaveCount(0);
  } finally {
    await visitor.close().catch(() => {});
  }
  await login(page, "patient@demo.invalid");
  await page.goto(base + "/dashboard");
  const overviewSearch = page
    .locator("main.app-content")
    .getByRole("button", { name: "Advanced search", exact: true });
  await expect(overviewSearch).toHaveCount(1);
  await overviewSearch.click();
  const dialog = page.getByRole("dialog", {
    name: "Advanced search",
    exact: true,
  });
  const form = dialog.getByRole("form", { name: "Advanced search filters" });
  await form.getByLabel("Advanced search category").selectOption("doctor");
  await form.getByLabel("Result sort").selectOption("distance");
  await form.getByLabel("Destination city").selectOption("Pune");
  await form.getByLabel("Illustrative origin city").selectOption("Pune");
  await form.getByLabel("Maximum city distance (km)").fill("1");
  const result = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/demo-advanced-search/public" &&
      r.request().method() === "GET",
  );
  await form.getByRole("button", { name: "Run advanced search" }).click();
  const response = await result;
  expect(response.ok()).toBeTruthy();
  const data = (await response.json()).data;
  expect(data.items.length).toBeGreaterThan(0);
  const entry = data.items[0];
  expect(entry.category).toBe("doctor");
  expect(entry.distanceKm).toBeLessThanOrEqual(1);
  const row = dialog.getByRole("article", {
    name: "Advanced search result " + entry.category + " " + entry.id,
    exact: true,
  });
  await expect(
    row.getByRole("heading", { name: entry.title, exact: true }),
  ).toBeVisible();
  await expect(row.getByText(/City-center distance:/)).toContainText(
    entry.distanceKm + " km",
  );
  const recentPath = "/api/v1/demo-advanced-search/recents",
    recents = await page.request.get(base + recentPath);
  expect(recents.ok()).toBeTruthy();
  // Clear only this synthetic fixture's prior suggestion state; no raw query stored.
  const clear = await page.request.delete(base + recentPath, {
    headers,
    data: {},
  });
  expect(clear.ok()).toBeTruthy();
  await dialog.getByRole("button", { name: "Close advanced search" }).click();
  await overviewSearch.click();
  await form.getByLabel("Advanced search category").selectOption("doctor");
  await form.getByLabel("Destination city").selectOption("Pune");
  await form.getByLabel("Search text").fill(entry.title.slice(0, 100));
  await form.getByRole("button", { name: "Run advanced search" }).click();
  await expect(row).toBeVisible();
  const saved = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === recentPath &&
      r.request().method() === "POST",
  );
  await row.getByRole("button", { name: "Save public suggestion" }).click();
  expect((await saved).ok()).toBeTruthy();
  const recent = dialog.getByRole("article", {
    name: "Saved public suggestion " + entry.category + " " + entry.id,
    exact: true,
  });
  await expect(recent.getByText(entry.title, { exact: true })).toBeVisible();
  const context = await browser.newContext();
  try {
    const other = await context.newPage();
    await login(other, "verification_patient@demo.invalid");
    const isolated = await other.request.get(base + recentPath);
    expect(isolated.ok()).toBeTruthy();
    expect(
      (await isolated.json()).data.items.some(
        (i: { itemId: number; category: string }) =>
          String(i.itemId) === String(entry.id) &&
          i.category === entry.category,
      ),
    ).toBeFalsy();
  } finally {
    await context.close().catch(() => {});
  }
  await dialog.getByRole("button", { name: "Own private titles" }).click();
  await expect(
    dialog.getByRole("region", { name: "Saved public suggestions" }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Public directory" }).click();
  await expect(recent).toBeVisible();
  await dialog
    .getByRole("button", { name: "Clear saved public suggestions" })
    .click();
  await expect(
    dialog.getByText("No saved public suggestions.", { exact: true }),
  ).toBeVisible();
});
test("default-off own realtime inbox metadata opt-in refetches REST on actual new notification and opts out", async ({
  page,
  browser,
}) => {
  await login(page, "patient@demo.invalid");
  const prefPath = "/api/v1/demo-realtime/notification-preference";
  const rs = await page.request.get(base + prefPath);
  expect(rs.ok()).toBeTruthy();
  const initial = (await rs.json()).data;
  expect(initial.available, "isolated CI must enable demo realtime").toBe(true);
  if (initial.enabled) {
    const off = await page.request.patch(base + prefPath, {
      headers,
      data: { enabled: false },
    });
    expect(off.ok()).toBeTruthy();
  }
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name: "Notifications", exact: true })
    .click();
  const panel = page.getByRole("region", {
    name: "Optional live inbox updates",
  });
  const pharmacies = await page.request.get(base + "/api/v1/pharmacies");
  expect(pharmacies.ok()).toBeTruthy();
  const pharmacy = (await pharmacies.json()).data.find(
    (p: { name: string; isDemo: boolean }) =>
      p.name === "Demo Learning Pharmacy" && p.isDemo,
  );
  expect(pharmacy).toBeTruthy();
  const medicines = await page.request.get(
    base + "/api/v1/medicines?pharmacyId=" + pharmacy.id,
  );
  expect(medicines.ok()).toBeTruthy();
  const item = (await medicines.json()).data.find(
    (m: { isDemo: boolean; prescriptionRequired: boolean }) =>
      m.isDemo && !m.prescriptionRequired,
  );
  expect(item).toBeTruthy();
  await expect(
    panel.getByText("Live inbox updates are off.", { exact: true }),
  ).toBeVisible();
  try {
    const receipt = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === prefPath &&
        r.request().method() === "PATCH",
    );
    await panel
      .getByRole("button", { name: "Turn on live inbox updates" })
      .click();
    expect((await receipt).ok()).toBeTruthy();
    await expect(
      panel.getByText("Live notification metadata connected", { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    const metadata = panel
      .locator("p")
      .filter({ hasText: /^Live unread count:/ });
    await expect(metadata).toBeVisible();
    const before = Number((await metadata.locator("strong").textContent())!);
    expect(Number.isSafeInteger(before)).toBeTruthy();
    const priorInbox = await page.request.get(base + "/api/v1/notifications");
    expect(priorInbox.ok()).toBeTruthy();
    const priorMax = Math.max(
      0,
      ...(await priorInbox.json()).data.map((x: { id: number }) =>
        Number(x.id),
      ),
    );
    const rest = page.waitForResponse(
      async (r) => {
        if (
          new URL(r.url()).pathname !== "/api/v1/notifications" ||
          r.request().method() !== "GET" ||
          !r.ok()
        )
          return false;
        const body = await r.json().catch(() => null);
        return (
          Array.isArray(body?.data) &&
          body.data.some(
            (x: { title: string; id: number }) =>
              x.title === "Demo pharmacy request created" &&
              Number(x.id) > priorMax,
          )
        );
      },
      { timeout: 20_000 },
    );
    const made = await page.request.post(base + "/api/v1/orders", {
      headers,
      data: {
        pharmacyId: String(pharmacy.id),
        medicineId: String(item.id),
        quantity: 1,
      },
    });
    expect(made.ok()).toBeTruthy();
    expect((await rest).ok()).toBeTruthy();
    await expect(metadata.locator("strong")).toHaveText(String(before + 1), {
      timeout: 20_000,
    });
    const second = await browser.newContext();
    try {
      const other = await second.newPage();
      await login(other, "verification_patient@demo.invalid");
      const isolated = await other.request.get(base + prefPath);
      expect(isolated.ok()).toBeTruthy();
      expect((await isolated.json()).data.enabled).toBe(false);
    } finally {
      await second.close().catch(() => {});
    }
    const disabled = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === prefPath &&
        r.request().method() === "PATCH",
    );
    await panel
      .getByRole("button", { name: "Turn off live inbox updates" })
      .click();
    expect((await disabled).ok()).toBeTruthy();
    await expect(
      panel.getByText("Live inbox updates are off.", { exact: true }),
    ).toBeVisible();
    await expect(metadata).toHaveCount(0);
    await page.reload();
    await expect(
      panel.getByText("Live inbox updates are off.", { exact: true }),
    ).toBeVisible();
  } finally {
    await page.request
      .patch(base + prefPath, { headers, data: { enabled: false } })
      .catch(() => {});
  }
});

test("public advanced filter taxonomy is reused during a short modal reopen without caching result or account data", async ({
  page,
}) => {
  let optionsRequests = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/v1/demo-advanced-search/options")
      optionsRequests++;
  });
  await page.goto(base + "/doctors");
  const open = page.getByRole("button", {
    name: "Advanced search",
    exact: true,
  });
  await open.click();
  const dialog = page.getByRole("dialog", {
    name: "Advanced search",
    exact: true,
  });
  // The actual option element carries city text rather than an explicit value.
  await expect(
    dialog
      .getByLabel("Destination city")
      .getByRole("option", { name: "Pune", exact: true }),
  ).toHaveCount(1);
  expect(optionsRequests).toBe(1);
  await dialog.getByRole("button", { name: "Close advanced search" }).click();
  await open.click();
  await expect(
    dialog
      .getByLabel("Destination city")
      .getByRole("option", { name: "Pune", exact: true }),
  ).toHaveCount(1);
  expect(optionsRequests).toBe(1);
  await dialog.getByRole("button", { name: "Close advanced search" }).click();
});

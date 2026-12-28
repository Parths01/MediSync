import { test, expect } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  pw = process.env.DEMO_PASSWORD;
test("actual patient metadata list explorer literal filter and server total", async ({
  page,
}) => {
  if (!pw) throw Error("Synthetic fixture only");
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
  const token = "Demo explorer " + Date.now(),
    headers = { Origin: new URL(base).origin };
  for (const suffix of [" %_! A", " %_! B", " ordinary"]) {
    const r = await page.request.post(base + "/api/v1/demo-record-tools", {
      headers,
      data: {
        title: token + suffix,
        content: "Fictional exercise only",
        category: "personal_note",
        confirmedDemo: true,
      },
    });
    expect(r.status()).toBe(201);
  }
  await page.goto(base + "/dashboard");
  const panel = page.getByRole("region", {
    name: "Private fictional list explorer",
  });
  await expect(
    panel.getByRole("button", { name: "Load private list" }),
  ).toBeVisible();
  await panel.getByLabel("Literal title search").fill(token + " %_!");
  await panel.getByLabel("Private list sort").selectOption("title");
  const receipt = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/v1/demo-owner-lists",
  );
  await panel.getByRole("button", { name: "Load private list" }).click();
  const response = await receipt;
  expect(response.ok()).toBeTruthy();
  const data = (await response.json()).data;
  expect(data.meta.total).toBe(2);
  await expect(
    panel.getByText("2 matching metadata records · Page 1", { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByText(token + " %_! A", { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByText(token + " %_! B", { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByText(token + " ordinary", { exact: true }),
  ).toHaveCount(0);
  await expect(
    panel.getByText("Fictional exercise only", { exact: true }),
  ).toHaveCount(0);
  await panel.getByLabel("Private list status").selectOption("patient_note");
  await panel.getByRole("button", { name: "Load private list" }).click();
  await expect(
    panel.getByText("2 matching metadata records · Page 1", { exact: true }),
  ).toBeVisible();
  // Preserve actual server-backed pagination; the selected page size is sent.
  await panel.getByLabel("Private list page size").selectOption("20");
  const largerPage = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/v1/demo-owner-lists",
  );
  await panel.getByRole("button", { name: "Load private list" }).click();
  const larger = (await (await largerPage).json()).data;
  expect(larger.meta.limit).toBe(20);
  expect(larger.meta.total).toBe(2);
  await expect(
    panel.getByText("2 matching metadata records · Page 1", { exact: true }),
  ).toBeVisible();
  // Hold a browser GET at the transport boundary, then cancel it. No fake
  // list response is supplied; the next request uses the real server.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const pattern = "**/api/v1/demo-owner-lists?*";
  await page.route(pattern, async (route) => {
    await gate;
    await route.continue().catch(() => {});
  });
  const started = page.waitForRequest(
    (r) => new URL(r.url()).pathname === "/api/v1/demo-owner-lists",
  );
  await panel.getByRole("button", { name: "Load private list" }).click();
  const req = await started;
  try {
    const aborted = page.waitForEvent("requestfailed", {
      predicate: (r) => r === req,
    });
    await panel.getByRole("button", { name: "Cancel list request" }).click();
    await aborted;
    await expect(panel.getByRole("alert")).toHaveCount(0);
    await expect(
      panel.getByRole("button", { name: "Load private list" }),
    ).toBeEnabled();
  } finally {
    release();
    await page.unroute(pattern);
  }
  await panel.getByRole("button", { name: "Load private list" }).click();
  await expect(
    panel.getByText("2 matching metadata records · Page 1", { exact: true }),
  ).toBeVisible();
  const added = await page.request.post(base + "/api/v1/health-tracking", {
    headers,
    data: {
      metric: "steps",
      value: 313,
      unit: "steps",
      measuredAt: new Date(Date.now() - 1000).toISOString(),
    },
  });
  expect(added.status()).toBe(201);
  const addedId = (await added.json()).data.id;
  await panel
    .getByLabel("Private list", { exact: true })
    .selectOption("measurements");
  await panel.getByLabel("Private list sort").selectOption("recent");
  await panel.getByLabel("Private list page size").selectOption("50");
  const measurementReceipt = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/v1/demo-owner-lists",
  );
  await panel.getByRole("button", { name: "Load private list" }).click();
  const measurement = (await (await measurementReceipt).json()).data;
  expect(measurement.kind).toBe("measurements");
  expect(measurement.meta.total).toBeGreaterThan(0);
  expect(
    measurement.items.some(
      (item: { id: string | number }) => String(item.id) === String(addedId),
    ),
  ).toBeTruthy();
  if (measurement.items.length >= 30)
    await panel
      .getByRole("button", { name: "Show full page", exact: true })
      .click();
  await expect(
    panel
      .getByText("Fictional patient-entered measurement", { exact: true })
      .first(),
  ).toBeVisible();
  expect(
    measurement.items.every(
      (i: Record<string, unknown>) =>
        Object.keys(i).sort().join(",") === "id,observedAt,status,title",
    ),
  ).toBeTruthy();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(391);
});

test("large actual owner page windows measured rows and exposes the entire page through keyboard-accessible fallback", async ({
  page,
}) => {
  if (!pw) throw Error("Synthetic fixture only");
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("load_patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
  await page.goto(base + "/dashboard");
  const panel = page.getByRole("region", {
    name: "Private fictional list explorer",
  });
  await expect(
    panel.getByRole("button", { name: "Load private list" }),
  ).toBeVisible();
  await panel
    .getByLabel("Private list", { exact: true })
    .selectOption("records");
  await panel.getByLabel("Literal title search").fill("Demo load row");
  await panel.getByLabel("Private list sort").selectOption("title");
  await panel.getByLabel("Private list page size").selectOption("50");
  const receipt = page.waitForResponse((r) => {
    const u = new URL(r.url());
    return (
      u.pathname === "/api/v1/demo-owner-lists" &&
      u.searchParams.get("limit") === "50"
    );
  });
  await panel.getByRole("button", { name: "Load private list" }).click();
  const response = await receipt;
  expect(response.ok()).toBeTruthy();
  const data = (await response.json()).data;
  expect(data.meta).toMatchObject({
    page: 1,
    limit: 50,
    total: 240,
    hasMore: true,
  });
  expect(data.items).toHaveLength(50);
  const titles = data.items.map((x: { title: string }) => x.title);
  expect(titles[0]).toBe("Demo load row 001");
  expect(titles[49]).toBe("Demo load row 050");
  await expect(
    panel.getByText("240 matching metadata records · Page 1", { exact: true }),
  ).toBeVisible();

  const viewport = panel.getByRole("region", {
    name: "Scrollable private records",
  });
  await viewport.scrollIntoViewIfNeeded();
  const rendered = viewport.getByRole("listitem");
  await expect.poll(async () => await rendered.count()).toBeGreaterThan(0);
  await expect.poll(async () => await rendered.count()).toBeLessThan(25);
  await expect(viewport.getByText(titles[0], { exact: true })).toBeInViewport();
  await expect(viewport.getByText(titles[49], { exact: true })).toHaveCount(0);
  await expect(viewport.getByRole("button")).toHaveCount(0);
  await expect(rendered.first()).toHaveAttribute("aria-posinset", "1");
  await expect(rendered.first()).toHaveAttribute("aria-setsize", "50");

  // The focusable bounded scroll region must actually mount the final row
  // when the user scrolls it with a standard keyboard action.
  await viewport.focus();
  await viewport.press("End");
  const last = viewport.getByRole("listitem").filter({ hasText: titles[49] });
  await expect(last).toBeInViewport();
  await expect(last).toHaveAttribute("aria-posinset", "50");
  await expect.poll(async () => await rendered.count()).toBeLessThan(25);
  await expect(viewport.getByText(titles[0], { exact: true })).toHaveCount(0);

  // Changing viewport height and width must retain the measured virtual list.
  await page.setViewportSize({ width: 390, height: 844 });
  await viewport.scrollIntoViewIfNeeded();
  await viewport.focus();
  await viewport.press("Home");
  await expect(viewport.getByText(titles[0], { exact: true })).toBeInViewport();
  await expect.poll(async () => await rendered.count()).toBeLessThan(25);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(391);

  const full = panel.getByRole("button", {
    name: "Show full page",
    exact: true,
  });
  await full.focus();
  await full.press("Enter");
  await expect(viewport).toHaveCount(0);
  const allRecords = panel.getByRole("list", {
    name: "Private records on this page",
    exact: true,
  });
  await expect(allRecords.getByRole("listitem")).toHaveCount(50);
  expect(await allRecords.locator("article strong").allTextContents()).toEqual(
    titles,
  );
  const windowed = panel.getByRole("button", {
    name: "Use scrollable list",
    exact: true,
  });
  await expect(windowed).toBeFocused();

  // The manual full-page preference remains active for subsequent actual pages.
  const nextReceipt = page.waitForResponse((r) => {
    const u = new URL(r.url());
    return (
      u.pathname === "/api/v1/demo-owner-lists" &&
      u.searchParams.get("page") === "2"
    );
  });
  await panel
    .getByRole("button", { name: "Next private page", exact: true })
    .click();
  const second = (await (await nextReceipt).json()).data;
  expect(second.meta).toMatchObject({ page: 2, limit: 50, total: 240 });
  await expect(allRecords.getByRole("listitem")).toHaveCount(50);
  expect(await allRecords.locator("article strong").allTextContents()).toEqual(
    second.items.map((x: { title: string }) => x.title),
  );
  await windowed.focus();
  await windowed.press("Enter");
  await expect(viewport).toBeVisible();
  await expect.poll(async () => await rendered.count()).toBeGreaterThan(0);
  await expect.poll(async () => await rendered.count()).toBeLessThan(25);
});

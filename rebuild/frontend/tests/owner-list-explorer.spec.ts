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

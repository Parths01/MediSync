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
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(391);
});

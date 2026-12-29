import { test, expect } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const path = "/api/v1/demo-patient-demographics/identity/portrait";
test.use({ trace: "off", screenshot: "off", video: "off" });
test("portrait studio saves generated artifact, reloads and clears with consent", async ({
  page,
}) => {
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw Error("Synthetic DEMO_PASSWORD required");
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("verification_patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  const login = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/auth/login" &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  expect((await login).ok()).toBeTruthy();
  await page.goto(base + "/dashboard/profile");
  const form = page.getByRole("form", { name: "Customize synthetic portrait" });
  await expect(form).toBeVisible();
  const original = await page.request.get(base + path);
  expect(original.ok()).toBeTruthy();
  const { recipe } = (await original.json()).data;
  try {
    const save = form.getByRole("button", { name: "Save synthetic portrait" });
    const consent = form.getByRole("checkbox");
    await form.getByLabel("Portrait palette").selectOption("forest");
    await form.getByLabel("Portrait shape").selectOption("diamond");
    await form.getByLabel("Portrait accent").selectOption("leaf");
    await consent.check();
    await form.getByLabel("Portrait accent").selectOption("star");
    await expect(save).toBeDisabled();
    await consent.check();
    const response = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === path && r.request().method() === "PATCH",
    );
    await save.click();
    expect((await response).ok()).toBeTruthy();
    await page.reload();
    const image = page.getByRole("img", { name: "Saved synthetic portrait" });
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute("src", /^data:image\/svg\+xml;base64,/);
    await expect(form.getByLabel("Portrait shape")).toHaveValue("diamond");
    await expect(
      page.getByRole("link", { name: "Download synthetic portrait" }),
    ).toHaveAttribute("download", "fictional-portrait.svg");
    await form
      .getByRole("button", { name: "Clear synthetic portrait" })
      .click();
    await expect(save).toBeDisabled();
    await consent.check();
    const clear = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === path && r.request().method() === "PATCH",
    );
    await save.click();
    expect((await clear).ok()).toBeTruthy();
    await expect(image).toHaveCount(0);
  } finally {
    const restore = await page.request.patch(base + path, {
      headers: { Origin: new URL(base).origin },
      data: { recipe, confirmedTraining: true },
    });
    expect(restore.ok()).toBeTruthy();
  }
});

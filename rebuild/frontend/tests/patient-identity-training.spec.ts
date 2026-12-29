import { test, expect } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  path = "/api/v1/demo-patient-demographics/identity";
test.use({ trace: "off", screenshot: "off", video: "off" });
test("fictional identity profile persists after reload and clear requires fresh consent", async ({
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
  const form = page.getByRole("form", { name: "Edit fictional identity" });
  await expect(form).toBeVisible();
  const original = await page.request.get(base + path);
  expect(original.ok()).toBeTruthy();
  const { updatedAt: _updatedAt, ...profile } = (await original.json()).data;
  try {
    const save = form.getByRole("button", { name: "Save fictional identity" });
    const consent = form.getByRole("checkbox", {
      name: "I confirm these are fictional identity details only.",
    });
    await form.getByLabel("Training alias").fill("Demo Patient T40");
    await form.getByLabel("Training birth date").fill("1995-05-01");
    await form
      .getByLabel("Non-dialable training contact")
      .fill("DEMO-000-5678");
    await form
      .getByLabel("Illustrated training portrait")
      .selectOption("forest");
    await form
      .getByLabel("Fictional history event")
      .selectOption("TRAINING_REVIEW");
    await form.getByLabel("Fictional history date").fill("2025-06-01");
    await expect(save).toBeDisabled();
    await consent.check();
    await form.getByLabel("Training alias").fill("Demo Patient T41");
    await expect(save).toBeDisabled();
    await consent.check();
    let response = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === path && r.request().method() === "PATCH",
    );
    await save.click();
    expect((await response).ok()).toBeTruthy();
    await page.reload();
    await expect(form.getByLabel("Training alias")).toHaveValue(
      "Demo Patient T41",
    );
    await expect(form.getByLabel("Non-dialable training contact")).toHaveValue(
      "DEMO-000-5678",
    );
    await expect(form.getByLabel("Fictional history event")).toHaveValue(
      "TRAINING_REVIEW",
    );
    const selector = page.locator("#medisync-ui-language");
    for (const [language, formLabel, aliasLabel, eventLabel] of [
      [
        "hi",
        "काल्पनिक पहचान संपादित करें",
        "प्रशिक्षण उपनाम",
        "काल्पनिक इतिहास की घटना",
      ],
      [
        "mr",
        "काल्पनिक ओळख संपादित करा",
        "प्रशिक्षण टोपणनाव",
        "काल्पनिक इतिहासातील घटना",
      ],
      ["gu", "કાલ્પનિક ઓળખ સુધારો", "તાલીમ ઉપનામ", "કાલ્પનિક ઇતિહાસની ઘટના"],
    ]) {
      await expect(selector).toBeEnabled();
      await selector.selectOption(language);
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      const translated = page.getByRole("form", { name: formLabel });
      await expect(translated.getByLabel(aliasLabel)).toHaveValue(
        "Demo Patient T41",
      );
      await expect(translated.getByLabel(eventLabel)).toHaveValue(
        "TRAINING_REVIEW",
      );
    }
    await expect(selector).toBeEnabled();
    await selector.selectOption("en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(save).toBeDisabled();
    await form
      .getByRole("button", { name: "Clear fictional identity" })
      .click();
    await consent.check();
    response = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === path && r.request().method() === "PATCH",
    );
    await save.click();
    expect((await response).ok()).toBeTruthy();
    await page.reload();
    await expect(form.getByLabel("Training alias")).toHaveValue("");
  } finally {
    await page.request.patch(base + "/api/v1/ui-preferences", {
      headers: { Origin: new URL(base).origin },
      data: { language: "en" },
    });
    const restored = await page.request.patch(base + path, {
      headers: { Origin: new URL(base).origin },
      data: { ...profile, confirmedTraining: true },
    });
    expect(restored.ok()).toBeTruthy();
  }
});

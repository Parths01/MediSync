import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  password = process.env.DEMO_PASSWORD,
  headers = { Origin: new URL(base).origin },
  root = "/api/v1/demo-patient-demographics";
test.setTimeout(120000);
test.use({ trace: "off", screenshot: "off", video: "off" });
async function login(page: Page, email: string) {
  if (!password) throw Error("Synthetic DEMO_PASSWORD required.");
  page.setDefaultTimeout(15000);
  await page.goto(base + "/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const pending = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/auth/login" &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const response = await pending;
  expect(
    response.ok(),
    "Synthetic login HTTP " + response.status(),
  ).toBeTruthy();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
}
async function read(page: Page) {
  const result = await page.request.get(base + root);
  expect(result.ok()).toBeTruthy();
  return (await result.json()).data;
}
test("fictional demographic presets require confirmation, persist, clear and leave linked settings and other account unchanged", async ({
  page,
  browser,
}) => {
  await login(page, "verification_patient@demo.invalid");
  const original = await read(page);
  const { updatedAt, ...originalChoices } = original.profile;
  await page.goto(base + "/dashboard/profile");
  const panel = page.getByRole("region", {
      name: "Fictional demographic training presets",
      exact: true,
    }),
    form = panel.getByRole("form", {
      name: "Edit fictional demographic training presets",
      exact: true,
    });
  const save = form.getByRole("button", {
      name: "Save fictional demographic presets",
      exact: true,
    }),
    confirm = form.getByRole("checkbox", {
      name: "I confirm these are fictional training choices only.",
    });
  const options = [
    ["Illustrative avatar", "leaf"],
    ["Fictional birth date", "2000-06-15"],
    ["Fictional gender preset", "prefer_not_to_say"],
    ["Simulated blood group", "AB+"],
    ["Simulated height (cm)", "175"],
    ["Simulated weight (kg)", "70"],
    ["Fictional allergy marker", "TRAINING_ALLERGY_A"],
    ["Fictional condition marker", "TRAINING_CONDITION_B"],
    ["Fictional history marker", "TRAINING_HISTORY_A"],
  ] as const;
  const expected = {
    avatar: "leaf",
    trainingDob: "2000-06-15",
    gender: "prefer_not_to_say",
    bloodGroup: "AB+",
    heightCm: 175,
    weightKg: 70,
    allergyLabel: "TRAINING_ALLERGY_A",
    conditionLabel: "TRAINING_CONDITION_B",
    historyLabel: "TRAINING_HISTORY_A",
  };
  const otherContext = await browser.newContext();
  try {
    const other = await otherContext.newPage();
    await login(other, "patient@demo.invalid");
    const otherOriginal = await read(other);
    await expect(save).toBeDisabled();
    for (const [label, value] of options)
      await form
        .getByRole("combobox", { name: label, exact: true })
        .selectOption(value);
    await expect(
      form.getByText("Leaf avatar preview", { exact: true }),
    ).toBeVisible();
    await expect(save).toBeDisabled();
    await confirm.check();
    const saved = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root && r.request().method() === "PATCH",
    );
    await save.click();
    const response = await saved;
    expect(
      response.ok(),
      "Fictional preset save HTTP " + response.status(),
    ).toBeTruthy();
    expect(response.request().postDataJSON()).toEqual({
      ...expected,
      confirmedTraining: true,
    });
    const actual = (await response.json()).data;
    expect(actual.profile).toMatchObject(expected);
    expect(actual.linked).toEqual(original.linked);
    await expect(
      panel.getByText("Fictional demographic presets saved.", { exact: true }),
    ).toBeVisible();
    await page.reload();
    for (const [label, value] of options)
      await expect(
        form.getByRole("combobox", { name: label, exact: true }),
      ).toHaveValue(value);
    expect((await read(other)).profile).toEqual(otherOriginal.profile);
    expect((await read(other)).linked).toEqual(otherOriginal.linked);
    const invalid = await page.request.patch(base + root, {
      headers,
      data: { ...expected, trainingDob: "1999-01-01", confirmedTraining: true },
    });
    expect(invalid.status()).toBe(400);
    expect((await read(page)).profile).toMatchObject(expected);
    await form
      .getByRole("button", { name: "Clear all preset selections", exact: true })
      .click();
    await expect(save).toBeDisabled();
    await confirm.check();
    const cleared = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root && r.request().method() === "PATCH",
    );
    await save.click();
    const clearResponse = await cleared;
    expect(clearResponse.ok()).toBeTruthy();
    const clearedData = (await clearResponse.json()).data;
    for (const k of Object.keys(expected))
      expect(clearedData.profile[k]).toBeNull();
    expect(clearedData.linked).toEqual(original.linked);
    await page.reload();
    for (const [label] of options)
      await expect(
        form.getByRole("combobox", { name: label, exact: true }),
      ).toHaveValue("");
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(
        () =>
          new Promise<void>((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r())),
          ),
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        "Demographic page width " + width,
      ).toBeLessThanOrEqual(width);
    }
  } finally {
    const restored = await page.request.patch(base + root, {
      headers,
      data: { ...originalChoices, confirmedTraining: true },
    });
    expect(restored.ok()).toBeTruthy();
    await otherContext.close().catch(() => {});
  }
});

import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  password = process.env.DEMO_PASSWORD,
  headers = { Origin: new URL(base).origin },
  root = "/api/v1/demo-event-delivery",
  due = root + "/due-preferences";
test.setTimeout(120000);
test.use({ trace: "off", screenshot: "off", video: "off" });
type Due = {
  appointmentReminders: boolean;
  savedProviders: { doctorId: number; enabled: boolean }[];
  hasMore: boolean;
};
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
async function read(page: Page): Promise<Due> {
  const r = await page.request.get(base + due);
  expect(r.ok()).toBeTruthy();
  return (await r.json()).data;
}
test("appointment and saved provider local alert preferences are explicit, persistent, scoped and revocable", async ({
  page,
  browser,
}) => {
  await login(page, "verification_patient@demo.invalid");
  const before = await read(page);
  const doctors = await page.request.get(base + "/api/v1/doctors");
  expect(doctors.ok()).toBeTruthy();
  const doctor = (await doctors.json()).data.find(
    (d: { displayName: string; isDemo: boolean }) =>
      d.displayName === "Demo doctor" && d.isDemo,
  );
  expect(doctor).toBeTruthy();
  const id = Number(doctor.id),
    sub = root + "/provider-subscriptions/" + id;
  const oldFavorite = before.savedProviders.find((x) => x.doctorId === id);
  const context = await browser.newContext();
  try {
    const other = await context.newPage();
    await login(other, "patient@demo.invalid");
    const otherBefore = await read(other);
    if (!oldFavorite) {
      const reject = await page.request.patch(base + sub, {
        headers,
        data: { enabled: true },
      });
      expect(reject.status()).toBe(404);
      const saved = await page.request.post(base + "/api/v1/favorites", {
        headers,
        data: { entityType: "doctor", entityId: id },
      });
      expect(saved.ok()).toBeTruthy();
    }
    await page.goto(base + "/dashboard/notifications");
    const panel = page.getByRole("region", {
        name: "Appointment and saved provider alerts",
        exact: true,
      }),
      row = panel.getByRole("article", {
        name: "Saved provider " + id,
        exact: true,
      }),
      provider = row.getByRole("checkbox", {
        name: "Opt in to saved provider alert " + id,
        exact: true,
      }),
      appointment = panel.getByRole("checkbox", {
        name: "Opt in to fictional appointment reminders",
        exact: true,
      });
    await expect(provider).toHaveJSProperty(
      "checked",
      Boolean(oldFavorite?.enabled),
    );
    async function set(
      box: ReturnType<typeof provider.getByRole> | typeof provider,
      endpoint: string,
      enabled: boolean,
    ) {
      const current = await box.isChecked();
      if (current === enabled) return;
      const pending = page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === endpoint &&
          r.request().method() === "PATCH",
      );
      // This checkbox is controlled by the persisted server response. A click dispatches the
      // consent request; it must not be reported checked optimistically before that receipt.
      await box.click();
      const receipt = await pending;
      expect(
        receipt.ok(),
        "Local preference HTTP " + receipt.status(),
      ).toBeTruthy();
      expect(receipt.request().postDataJSON()).toEqual(
        endpoint === due ? { appointmentReminders: enabled } : { enabled },
      );
      const persisted = (await receipt.json()).data;
      if (endpoint === due)
        expect(persisted.appointmentReminders).toBe(enabled);
      else expect(persisted).toMatchObject({ doctorId: id, enabled });
      if (enabled) await expect(box).toBeChecked();
      else await expect(box).not.toBeChecked();
    }
    await set(appointment, due, true);
    await set(provider, sub, true);
    await expect(provider).toBeChecked();
    expect((await read(page)).appointmentReminders).toBe(true);
    expect(
      (await read(page)).savedProviders.find((x) => x.doctorId === id)?.enabled,
    ).toBe(true);
    expect(await read(other)).toEqual(otherBefore);
    await page.reload();
    await expect(appointment).toBeChecked();
    await expect(provider).toBeChecked();
    await set(provider, sub, false);
    await set(appointment, due, false);
    await page.reload();
    await expect(provider).not.toBeChecked();
    await expect(appointment).not.toBeChecked();
    expect(
      (await read(page)).savedProviders.find((x) => x.doctorId === id)?.enabled,
    ).toBe(false);
    expect((await read(page)).appointmentReminders).toBe(false);
    if (!oldFavorite) {
      const removed = await page.request.delete(
        base + "/api/v1/favorites/doctor/" + id,
        { headers },
      );
      expect(removed.ok()).toBeTruthy();
      await panel
        .getByRole("button", { name: "Refresh due-event preferences" })
        .click();
      await expect(row).toHaveCount(0);
      expect(
        (await read(page)).savedProviders.some((x) => x.doctorId === id),
      ).toBe(false);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(
      () =>
        new Promise<void>((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  } finally {
    await page.request
      .patch(base + due, {
        headers,
        data: { appointmentReminders: before.appointmentReminders },
      })
      .catch(() => {});
    if (oldFavorite) {
      await page.request
        .patch(base + sub, { headers, data: { enabled: oldFavorite.enabled } })
        .catch(() => {});
    } else {
      await page.request
        .patch(base + sub, { headers, data: { enabled: false } })
        .catch(() => {});
      await page.request
        .delete(base + "/api/v1/favorites/doctor/" + id, { headers })
        .catch(() => {});
    }
    await context.close().catch(() => {});
  }
});

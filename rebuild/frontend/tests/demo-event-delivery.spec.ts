import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  password = process.env.DEMO_PASSWORD,
  headers = { Origin: new URL(base).origin };
const root = "/api/v1/demo-event-delivery";
type EventItem = {
  id: number;
  event: string;
  status: string;
  attempts: number;
};
type Notification = { id: number; title: string };
async function login(page: Page, email: string) {
  if (!password)
    throw Error("DEMO_PASSWORD required for synthetic event delivery.");
  page.setDefaultTimeout(15000);
  await page.goto(base + "/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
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
async function read(page: Page, path: string) {
  const response = await page.request.get(base + path);
  expect(response.ok(), path).toBeTruthy();
  return (await response.json()).data;
}
async function invoice(page: Page) {
  const response = await page.request.post(
    base + "/api/v1/demo-training-invoices",
    { headers, data: { confirmedTraining: true } },
  );
  expect(response.ok()).toBeTruthy();
  expect((await response.json()).data.status).toBe("PENDING");
}
const inbox =
  "/api/v1/notifications/inbox?category=general&page=1&limit=100&unreadOnly=false";
const delivery = "/api/v1/notifications/delivery-preferences";
test("opted-in fictional invoice events are delivered once by explicit owner check and remain private", async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  await login(page, "patient@demo.invalid");
  const before = await read(page, root);
  const quiet = await read(page, delivery);
  const context = await browser.newContext();
  try {
    // Clear quiet hours only on this dedicated disposable synthetic exercise; restore exactly afterwards.
    const q = await page.request.patch(base + delivery, {
      headers,
      data: {
        reminderDelivery: quiet.reminderDelivery,
        quietStart: null,
        quietEnd: null,
      },
    });
    expect(q.ok()).toBeTruthy();
    await nav(page, "Notifications");
    const panel = page.getByRole("region", {
      name: "Local fictional event delivery",
      exact: true,
    });
    const enable = panel.getByRole("button", {
      name: "Turn on local event delivery",
      exact: true,
    });
    const disable = panel.getByRole("button", {
      name: "Turn off local event delivery",
      exact: true,
    });
    if (!before.enabled) {
      await enable.click();
      await expect(
        panel.getByText("Local delivery enabled", { exact: true }),
      ).toBeVisible();
    }
    await expect(disable).toBeVisible();
    const auto = panel.getByRole("checkbox", {
      name: "Opt in to automatic local fictional event delivery",
      exact: true,
    });
    expect((await read(page, root)).automaticAvailable).toBe(false);
    await expect(auto).not.toBeChecked();
    await expect(auto).toBeDisabled();
    await expect(
      panel.getByText(
        /Automatic local delivery is unavailable because the local queue is not configured/,
      ),
    ).toBeVisible();
    // Create actual invoice through its existing owner API; no payment attempt or external message.
    const priorIds = new Set((before.items as EventItem[]).map((x) => x.id));
    await invoice(page);
    const pending = (await read(page, root)).items.filter(
      (x: EventItem) => !priorIds.has(x.id) && x.event === "INVOICE_CREATED",
    );
    expect(pending).toHaveLength(1);
    const event: EventItem = pending[0];
    expect(event).toMatchObject({ status: "PENDING", attempts: 0 });
    await panel
      .getByRole("button", { name: "Refresh local delivery history" })
      .click();
    const row = panel.getByRole("article", {
      name: "Local fictional event " + event.id,
      exact: true,
    });
    await expect(row.getByText("Pending", { exact: true })).toBeVisible();
    const initialInbox = (await read(page, inbox)).items as Notification[];
    const initialIds = new Set(initialInbox.map((n) => n.id));
    const form = panel.getByRole("form", {
      name: "Run local fictional event check",
    });
    const confirmation = form.getByRole("checkbox");
    const check = form.getByRole("button", {
      name: "Check local fictional events",
      exact: true,
    });
    await expect(check).toBeDisabled();
    await confirmation.check();
    const checked = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root + "/check" &&
        r.request().method() === "POST",
    );
    await check.click();
    const response = await checked;
    expect(response.ok()).toBeTruthy();
    expect(response.request().postDataJSON()).toEqual({
      confirmedLocalDemo: true,
    });
    expect((await response.json()).data.delivered).toBeGreaterThanOrEqual(1);
    await expect(row.getByText("Delivered", { exact: true })).toBeVisible();
    const after = await read(page, root);
    expect(after.items.find((r: EventItem) => r.id === event.id)).toMatchObject(
      { status: "DELIVERED", attempts: 1 },
    );
    const messages = (await read(page, inbox)).items as Notification[];
    const newNotice = messages.filter(
      (n) =>
        !initialIds.has(n.id) &&
        n.title === "Fictional invoice exercise created",
    );
    expect(newNotice.length).toBeGreaterThanOrEqual(1);
    await confirmation.check();
    const repeated = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root + "/check" &&
        r.request().method() === "POST",
    );
    await check.click();
    expect((await repeated).ok()).toBeTruthy();
    // The same event's delivery/attempt count never advances on repeated checks.
    expect(
      (await read(page, root)).items.find((r: EventItem) => r.id === event.id),
    ).toMatchObject({ status: "DELIVERED", attempts: 1 });
    const allAfter = (await read(page, inbox)).items as Notification[];
    expect(
      allAfter
        .filter((n) => n.title === "Fictional invoice exercise created")
        .map((n) => n.id),
    ).toEqual(
      messages
        .filter((n) => n.title === "Fictional invoice exercise created")
        .map((n) => n.id),
    );
    // Owner opt-out stops new event recording, and cancels an actual pending event.
    const newBaseline = new Set(
      (await read(page, root)).items.map((x: EventItem) => x.id),
    );
    await invoice(page);
    const newEvent = (await read(page, root)).items.find(
      (r: EventItem) => !newBaseline.has(r.id) && r.event === "INVOICE_CREATED",
    );
    expect(newEvent).toMatchObject({ status: "PENDING" });
    await disable.click();
    await expect(
      panel.getByText("Local delivery disabled", { exact: true }),
    ).toBeVisible();
    const disabled = await read(page, root);
    expect(
      disabled.items.find((r: EventItem) => r.id === newEvent.id),
    ).toMatchObject({ status: "CANCELLED" });
    await expect(form).toHaveCount(0);
    await invoice(page);
    expect((await read(page, root)).items.map((r: EventItem) => r.id)).toEqual(
      disabled.items.map((r: EventItem) => r.id),
    );
    const other = await context.newPage();
    await login(other, "verification_patient@demo.invalid");
    const otherData = await read(other, root);
    expect(otherData.items.some((x: EventItem) => x.id === event.id)).toBe(
      false,
    );
    expect(
      ((await read(other, inbox)).items as Notification[]).some((x) =>
        newNotice.some((n) => n.id === x.id),
      ),
    ).toBe(false);
    expect(
      (
        await other.request.get(base + "/api/v1/admin/demo-event-status")
      ).status(),
    ).toBe(403);
    await other.getByRole("button", { name: "Sign out", exact: true }).click();
    await login(other, "super_admin@demo.invalid");
    await nav(other, "Audit summary");
    const aggregate = other.getByRole("region", {
      name: "Local event delivery status",
      exact: true,
    });
    await expect(
      aggregate.getByText(
        "Local queue availability only; automatic delivery requires explicit owner opt-in and running worker, no external transport or live service",
        { exact: true },
      ),
    ).toBeVisible();
    const status = await read(other, "/api/v1/admin/demo-event-status");
    expect(status.automatic).toBe(false);
    for (const item of status.statuses) {
      expect(Object.keys(item).sort()).toEqual(["count", "status"]);
      await expect(
        aggregate.getByText(
          item.status.slice(0, 1) + item.status.slice(1).toLowerCase(),
          { exact: true },
        ),
      ).toBeVisible();
    }
  } finally {
    await page.request
      .patch(base + root + "/preference", {
        headers,
        data: { enabled: before.enabled, automatic: before.automatic },
      })
      .catch(() => {});
    await page.request
      .patch(base + delivery, {
        headers,
        data: {
          reminderDelivery: quiet.reminderDelivery,
          quietStart: quiet.quietStart,
          quietEnd: quiet.quietEnd,
        },
      })
      .catch(() => {});
    await context.close().catch(() => {});
  }
});

import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;
test.setTimeout(100_000);
async function login(page: Page, role: "patient" | "support_executive") {
  if (!password) throw Error("DEMO_PASSWORD required; synthetic fixture only.");
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(15_000);
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(role + "@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByText("Demo workspace. Do not enter real patient information."),
  ).toBeVisible();
}
test("two authorized demo support participants receive REST updates, typing/read signals and revoke disconnect", async ({
  page: owner,
  browser,
}) => {
  await login(owner, "patient");
  const realtime = await owner.request.get(
    base + "/api/v1/demo-realtime/status",
  );
  expect(realtime.ok()).toBeTruthy();
  expect(
    (await realtime.json()).data.enabled,
    "CI must explicitly enable isolated demo realtime",
  ).toBe(true);
  await owner.goto(base + "/dashboard/support");
  const subject = "Synthetic realtime support " + Date.now();
  await owner.getByLabel("Subject", { exact: true }).fill(subject);
  await owner
    .getByLabel("Message", { exact: true })
    .fill("Synthetic admin support exercise only.");
  await owner
    .getByRole("checkbox", { name: /share this synthetic inquiry/i })
    .check();
  const created = owner.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/support") && r.request().method() === "POST",
    { timeout: 15_000 },
  );
  await owner
    .getByRole("button", { name: "Create support request", exact: true })
    .click();
  const createdResponse = await created;
  expect(createdResponse.ok()).toBeTruthy();
  const id = String((await createdResponse.json()).data.id);
  const ownerTicket = owner.locator(".record-row").filter({ hasText: subject });
  await ownerTicket
    .getByRole("link", { name: "Open conversation", exact: true })
    .click();
  const ownerLive = owner.getByRole("group", { name: "Live thread updates" });
  await expect(
    ownerLive.getByText("Live updates connected", { exact: true }),
  ).toBeVisible({ timeout: 20_000 });

  const workerContext = await browser.newContext();
  try {
    const worker = await workerContext.newPage();
    await login(worker, "support_executive");
    await worker.goto(base + "/dashboard/support-queue");
    const workerTicket = worker
      .locator(".record-row")
      .filter({ hasText: subject });
    const controls = worker.getByRole("group", {
      name: "Support workflow for ticket " + id,
      exact: true,
    });
    const claimed = worker.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/support-workflow/" + id &&
        r.request().method() === "PATCH",
      { timeout: 15_000 },
    );
    await controls
      .getByRole("button", { name: "Claim ticket", exact: true })
      .click();
    expect((await claimed).ok()).toBeTruthy();
    await workerTicket
      .getByRole("link", { name: "Review conversation", exact: true })
      .click();
    const workerLive = worker.getByRole("group", {
      name: "Live thread updates",
    });
    await expect(
      workerLive.getByText("Live updates connected", { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    await test.step("Both scoped participants receive generic presence, with no identity exposed", async () => {
      const online = "Other participant is online in this thread.";
      await expect(ownerLive.getByText(online, { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await expect(workerLive.getByText(online, { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await worker.goto(base + "/dashboard/support-queue");
      await expect(
        ownerLive.getByText(
          "Other participant is not currently connected to this thread.",
          { exact: true },
        ),
      ).toBeVisible({ timeout: 15_000 });
      await workerTicket
        .getByRole("link", { name: "Review conversation", exact: true })
        .click();
      await expect(workerLive.getByText(online, { exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect(ownerLive.getByText(online, { exact: true })).toBeVisible({
        timeout: 15_000,
      });
    });
    const ownerMessage = "Synthetic live owner message " + Date.now();
    await test.step("Typing signal arrives with no message sent", async () => {
      await expect
        .poll(() => owner.evaluate(() => document.visibilityState))
        .toBe("visible");
      await expect
        .poll(() => worker.evaluate(() => document.visibilityState))
        .toBe("visible");
      await owner.getByLabel("New message").fill(ownerMessage);
      await expect(
        workerLive.getByText("Other participant is typing…", { exact: true }),
      ).toBeVisible({ timeout: 5000 });
      // The unsent content must not have appeared in the counterpart's REST message list.
      await expect(worker.getByText(ownerMessage, { exact: true })).toHaveCount(
        0,
      );
    });
    await test.step("Saved message arrives by automatic REST reload, and read receipt appears", async () => {
      const fetched = worker.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === "/api/v1/support/" + id + "/messages" &&
          r.request().method() === "GET" &&
          r.ok(),
        { timeout: 15_000 },
      );
      await owner
        .getByRole("button", { name: "Send message", exact: true })
        .click();
      await worker.bringToFront();
      await fetched;
      await expect(worker.getByText(ownerMessage, { exact: true })).toBeVisible(
        { timeout: 15_000 },
      );
      await expect(
        ownerLive.getByText(
          "Other participant read your latest sent message.",
          { exact: true },
        ),
      ).toBeVisible({ timeout: 15_000 });
    });
    await test.step("Counterpart reply arrives via actual REST without Refresh", async () => {
      const reply = "Synthetic live worker reply " + Date.now();
      await worker.getByLabel("New message").fill(reply);
      await worker
        .getByRole("button", { name: "Send message", exact: true })
        .click();
      await owner.bringToFront();
      await expect(owner.getByText(reply, { exact: true })).toBeVisible({
        timeout: 15_000,
      });
    });
    await test.step("Owner revokes consent; worker disconnects and loses thread data", async () => {
      await owner
        .getByRole("link", { name: "Back to support", exact: true })
        .click();
      await ownerTicket
        .getByRole("button", {
          name: "Revoke demo support access",
          exact: true,
        })
        .click();
      await expect(
        ownerTicket.getByText("Owner only", { exact: false }),
      ).toBeVisible();
      await expect(
        workerLive.getByText("Live updates unavailable; use Refresh.", {
          exact: true,
        }),
      ).toBeVisible({ timeout: 15_000 });
      await expect(worker.getByText(ownerMessage, { exact: true })).toHaveCount(
        0,
        { timeout: 15_000 },
      );
      expect(
        (
          await worker.request.get(base + "/api/v1/support/" + id + "/messages")
        ).status(),
      ).toBe(404);
    });
  } finally {
    await workerContext.close().catch(() => {});
  }
});

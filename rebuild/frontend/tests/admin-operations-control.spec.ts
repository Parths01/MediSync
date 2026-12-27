import { test, expect } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;
const headers = { Origin: new URL(base).origin };
const root = "/api/v1/admin/operations-control";
test.setTimeout(100_000);
test.use({ trace: "off", screenshot: "off", video: "off" });
test("admin local operation controls use optimistic revision and actual blocked and completed job receipts", async ({
  page,
}) => {
  if (!password) throw Error("DEMO_PASSWORD required; synthetic fixture only.");
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(15_000);
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("super_admin@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name: "Audit summary", exact: true })
    .click();
  const panel = page.getByRole("region", {
    name: "Local demo operations control",
  });
  const form = panel.getByRole("form", {
    name: "Edit local demo job controls",
  });
  const get = async () => {
    const response = await page.request.get(base + root);
    expect(response.ok()).toBeTruthy();
    return (await response.json()).data;
  };
  const initial = await get();
  const original = initial.controls;
  try {
    await form
      .getByRole("checkbox", {
        name: "Pause all local demo jobs (maintenance)",
      })
      .check();
    await form
      .getByRole("checkbox", { name: "Enable local reminder checks" })
      .check();
    await form
      .getByRole("checkbox", { name: "Enable local article publication" })
      .check();
    const saved = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root + "/controls" &&
        r.request().method() === "PATCH",
    );
    await form
      .getByRole("button", { name: "Save local demo controls" })
      .click();
    expect((await saved).ok()).toBeTruthy();
    await expect(
      panel.getByText("Local demo jobs are paused.", { exact: true }),
    ).toBeVisible();
    const paused = await get();
    expect(paused.jobs.map((job: { job: string }) => job.job).sort()).toEqual([
      "article_publication",
      "event_delivery",
      "reminder_delivery",
    ]);
    expect(
      paused.jobs.every(
        (job: { manualEnabled: boolean; automaticEnabled: boolean }) =>
          !job.manualEnabled && !job.automaticEnabled,
      ),
    ).toBe(true);
    const current = paused.controls;
    expect(current.revision).toBe(original.revision + 1);
    const stale = await page.request.patch(base + root + "/controls", {
      headers,
      data: {
        expectedRevision: original.revision,
        maintenancePaused: false,
        reminderChecksEnabled: true,
        articlePublicationEnabled: true,
      },
    });
    expect(stale.status()).toBe(409);
    const job = panel.getByRole("article", {
      name: "Demo maintenance job reminder_delivery",
      exact: true,
    });
    await expect(
      job.getByRole("button", { name: "Run local demo job" }),
    ).toBeDisabled();
    const blocked = await page.request.post(
      base + root + "/jobs/reminder_delivery/run",
      { headers, data: { confirmedLocalDemo: true } },
    );
    expect(blocked.ok()).toBeTruthy();
    const receipt = (await blocked.json()).data;
    expect(receipt.status).toBe("BLOCKED");
    expect(receipt.processedCount).toBe(0);
    await panel
      .getByRole("button", { name: "Refresh operations control" })
      .click();
    const blockedRow = panel.getByRole("article", {
      name: "Local job receipt " + receipt.id,
      exact: true,
    });
    await expect(blockedRow).toContainText("Blocked");
    await form
      .getByRole("checkbox", {
        name: "Pause all local demo jobs (maintenance)",
      })
      .uncheck();
    const restored = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root + "/controls" &&
        r.request().method() === "PATCH",
    );
    await form
      .getByRole("button", { name: "Save local demo controls" })
      .click();
    expect((await restored).ok()).toBeTruthy();
    await expect(
      panel.getByText("Local maintenance pause is off.", { exact: true }),
    ).toBeVisible();
    await job.getByRole("checkbox").check();
    const executed = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root + "/jobs/reminder_delivery/run" &&
        r.request().method() === "POST",
    );
    await job.getByRole("button", { name: "Run local demo job" }).click();
    const response = await executed;
    expect(response.ok()).toBeTruthy();
    const result = (await response.json()).data;
    expect(result.status).toBe("SUCCEEDED");
    expect(typeof result.processedCount).toBe("number");
    const actualRow = panel.getByRole("article", {
      name: "Local job receipt " + result.id,
      exact: true,
    });
    await expect(actualRow).toContainText("Succeeded");
    const data = await get();
    expect(
      data.recentRuns.find((r: { id: number }) => r.id === result.id)
        .processedCount,
    ).toBe(result.processedCount);
    await page.reload();
    await expect(actualRow).toContainText("Succeeded");
    await expect(blockedRow).toContainText("Blocked");
    await expect(
      panel.getByRole("region", { name: "Local backup rehearsal evidence" }),
    ).toBeVisible();
    await expect(
      panel.getByRole("region", { name: "Actual synthetic import receipts" }),
    ).toBeVisible();
  } finally {
    const latest = (await get()).controls;
    if (
      latest.maintenancePaused !== original.maintenancePaused ||
      latest.reminderChecksEnabled !== original.reminderChecksEnabled ||
      latest.articlePublicationEnabled !== original.articlePublicationEnabled
    ) {
      const restored = await page.request.patch(base + root + "/controls", {
        headers,
        data: {
          expectedRevision: latest.revision,
          maintenancePaused: original.maintenancePaused,
          reminderChecksEnabled: original.reminderChecksEnabled,
          articlePublicationEnabled: original.articlePublicationEnabled,
        },
      });
      expect(restored.ok()).toBeTruthy();
    }
  }
});

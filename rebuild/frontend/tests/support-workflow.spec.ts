import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;
test.setTimeout(150_000);
const actionTimeout = 15_000;
async function login(
  page: Page,
  role: "patient" | "support_executive" | "super_admin",
) {
  if (!password)
    throw Error("DEMO_PASSWORD required; isolated synthetic fixture only.");
  page.setDefaultTimeout(actionTimeout);
  page.setDefaultNavigationTimeout(actionTimeout);
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(role + "@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  const loginReceipt = page.waitForResponse(
    r => new URL(r.url()).pathname === "/api/v1/auth/login" && r.request().method() === "POST",
    { timeout: 15_000 },
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const loginResponse = await loginReceipt;
  expect(loginResponse.ok(), "Synthetic fixture sign-in HTTP status: " + loginResponse.status()).toBeTruthy();
  await expect(page.getByRole("navigation", { name: "Workspace navigation" })).toBeVisible({timeout: 15_000});
  await expect(
    page.getByText("Demo workspace. Do not enter real patient information."),
  ).toBeVisible();
}
async function mutate(page: Page, path: string, action: () => Promise<void>) {
  const refreshPath = path.startsWith("/support-workflow/")
    ? "/support-workflow/queue"
    : path.startsWith("/admin/operations/support/")
      ? "/admin/operations/support"
      : "/support";
  const response = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1" + path &&
      r.request().method() === "PATCH",
    { timeout: actionTimeout },
  );
  const refresh = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1" + refreshPath &&
      r.request().method() === "GET",
    { timeout: actionTimeout },
  );
  const [result, queue] = await Promise.all([response, refresh, action()]);
  expect(result.ok(), "Workflow mutation failed at " + path).toBeTruthy();
  expect(queue.ok(), "Workflow refresh failed at " + refreshPath).toBeTruthy();
  return result;
}
async function createTicket(page: Page, subject: string, shared: boolean) {
  await page.getByLabel("Subject", { exact: true }).fill(subject);
  await page
    .getByLabel("Message", { exact: true })
    .fill("Fictional platform/account support fixture only.");
  await page
    .getByRole("checkbox", { name: /share this synthetic inquiry/i })
    .setChecked(shared);
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/support") && r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Create support request", exact: true })
    .click();
  const result = await response;
  expect(result.ok()).toBeTruthy();
  await expect(
    page.locator(".record-row").filter({ hasText: subject }),
  ).toBeVisible();
  return String((await result.json()).data.id);
}
test("synthetic shared support workflow, redacted admin assignment and consent revocation", async ({
  page,
  browser,
}) => {
  await test.step("Sign in as synthetic patient and open own support", async () => {
    await login(page, "patient");
    await page.goto(base + "/dashboard/support");
  });
  const stamp = Date.now(),
    subject = "Demo D support " + stamp,
    ownerOnly = "Demo private D support " + stamp;
  const ticketId =
    await test.step("Create explicitly shared synthetic ticket", () =>
      createTicket(page, subject, true));
  const privateId = await test.step("Create private synthetic ticket", () =>
    createTicket(page, ownerOnly, false));
  const ticket = page.locator(".record-row").filter({ hasText: subject });
  await expect(ticket.getByText("Unassigned", { exact: true })).toBeVisible();
  const privateTicket = page
    .locator(".record-row")
    .filter({ hasText: ownerOnly });
  await expect(
    privateTicket.getByText("Owner only", { exact: false }),
  ).toBeVisible();
  await expect(
    privateTicket.getByRole("group", {
      name: "Shared ticket workflow details",
      exact: true,
    }),
  ).toHaveCount(0);
  const noOwnerMetadata = await page.request.get(
    base + "/api/v1/support-workflow/" + privateId,
  );
  expect(noOwnerMetadata.status()).toBe(404);
  const workerContext = await browser.newContext();
  const adminContext = await browser.newContext();
  try {
    const worker = await workerContext.newPage();
    await test.step("Sign in as demo worker and load consented queue", async () => {
      await login(worker, "support_executive");
      await worker.goto(base + "/dashboard/support-queue");
      await expect(
        worker.getByRole("heading", {
          name: "Opted-in inquiries",
          exact: true,
        }),
      ).toBeVisible();
    });
    const controls = worker.getByRole("group", {
      name: "Support workflow for ticket " + ticketId,
      exact: true,
    });
    const shared = worker.locator(".record-row").filter({ hasText: subject });
    await expect(
      controls.getByText("Unassigned", { exact: true }),
    ).toBeVisible();
    await expect(
      worker.getByRole("group", {
        name: "Support workflow for ticket " + privateId,
        exact: true,
      }),
    ).toHaveCount(0);
    await expect(
      shared.getByRole("button", { name: "Mark in progress", exact: true }),
    ).toHaveCount(0);
    await expect(
      shared.getByRole("link", { name: "Review conversation", exact: true }),
    ).toHaveCount(0);
    await test.step("Worker claims the exact shared ticket", async () => {
      await mutate(worker, "/support-workflow/" + ticketId, () =>
        controls
          .getByRole("button", { name: "Claim ticket", exact: true })
          .click(),
      );
    });
    await expect(
      controls.getByText("Assigned to you", { exact: true }),
    ).toBeVisible();
    await expect(
      shared.getByRole("button", { name: "Mark in progress", exact: true }),
    ).toBeVisible();
    await expect(
      shared.getByRole("link", { name: "Review conversation", exact: true }),
    ).toBeVisible();
    await controls
      .getByLabel("Support priority", { exact: true })
      .selectOption("HIGH");
    await test.step("Worker persists administrative priority", async () => {
      await mutate(worker, "/support-workflow/" + ticketId, () =>
        controls
          .getByRole("button", { name: "Save priority", exact: true })
          .click(),
      );
    });
    await expect(
      controls.getByText("Priority: High", { exact: true }),
    ).toBeVisible();
    await controls
      .getByLabel("Escalation reason", { exact: true })
      .selectOption("account_access");
    await test.step("Worker persists fixed escalation", async () => {
      await mutate(worker, "/support-workflow/" + ticketId, () =>
        controls
          .getByRole("button", { name: "Escalate ticket", exact: true })
          .click(),
      );
    });
    await expect(
      controls.getByText("Escalation: Account access", { exact: true }),
    ).toBeVisible();
    await test.step("Reload worker view and verify prior priority", async () => {
      await worker.reload();
      await expect(
        controls.getByText("Priority: High", { exact: true }),
      ).toBeVisible();
    });
    await expect(
      controls.getByText("Escalation: Account access", { exact: true }),
    ).toBeVisible();
    await test.step("Reload owner view and verify generic assigned metadata", async () => {
      await page.reload();
      await expect(
        ticket.getByText("Assigned to demo support", { exact: true }),
      ).toBeVisible();
    });
    await expect(
      ticket.getByText("Priority: High", { exact: true }),
    ).toBeVisible();
    await expect(
      ticket.getByText("Escalation: Account access", { exact: true }),
    ).toBeVisible();
    await expect(
      ticket.getByRole("button", { name: "Escalate ticket" }),
    ).toHaveCount(0);
    const workerMe = await worker.request.get(base + "/api/v1/auth/me");
    expect(workerMe.ok()).toBeTruthy();
    const workerId = String((await workerMe.json()).data.id);
    const ownerMeta = await page.request.get(
      base + "/api/v1/support-workflow/" + ticketId,
    );
    const ownerData = (await ownerMeta.json()).data;
    expect(ownerData.assignment).toBe("OTHER");
    expect(ownerData).not.toHaveProperty("assignedWorkerId");
    expect(ownerData).not.toHaveProperty("ownerId");

    const admin = await adminContext.newPage();
    await test.step("Sign in as demo administrator and load redacted audit tools", async () => {
      await login(admin, "super_admin");
      await admin.goto(base + "/dashboard/audit");
    });
    const overview = admin.getByRole("region", {
      name: "Synthetic workflow overview",
    });
    const assignmentQueue = admin.getByRole("region", {
      name: "Support assignment administration",
    });
    await expect(
      overview.getByText("Consented shared tickets", { exact: true }),
    ).toBeVisible();
    await expect(
      overview.getByRole("heading", { name: "Dataset import receipts" }),
    ).toBeVisible();
    await assignmentQueue
      .getByLabel("Filter ticket reference", { exact: true })
      .fill(ticketId);
    const adminTicket = assignmentQueue.getByRole("article", {
      name: "Admin assignment ticket " + ticketId,
      exact: true,
    });
    await expect(adminTicket).toBeVisible();
    await expect(
      adminTicket.getByLabel("Assign to synthetic worker", { exact: true }),
    ).toHaveValue(workerId);
    await expect(
      assignmentQueue.getByText(subject, { exact: true }),
    ).toHaveCount(0);
    const supportResponse = await admin.request.get(
      base + "/api/v1/admin/operations/support",
    );
    expect(supportResponse.ok()).toBeTruthy();
    const adminData = (await supportResponse.json()).data;
    const redacted = adminData.tickets.find(
      (t: { ticketId: number }) => String(t.ticketId) === ticketId,
    );
    expect(redacted).toBeTruthy();
    expect(redacted).not.toHaveProperty("subject");
    expect(redacted).not.toHaveProperty("message");
    expect(redacted).not.toHaveProperty("ownerId");
    const summaryResponse = await admin.request.get(
      base + "/api/v1/admin/operations/summary",
    );
    expect(summaryResponse.ok()).toBeTruthy();
    const counts = (await summaryResponse.json()).data.counts;
    expect(counts.sharedTickets).toBeGreaterThan(0);
    expect(counts.assignedTickets).toBeGreaterThan(0);
    expect(counts.escalatedTickets).toBeGreaterThan(0);

    await adminTicket
      .getByLabel("Assign to synthetic worker", { exact: true })
      .selectOption("");
    await test.step("Administrator releases assigned ticket and verifies queue", async () => {
      await mutate(
        admin,
        "/admin/operations/support/" + ticketId + "/assignment",
        () =>
          adminTicket
            .getByRole("button", { name: "Save assignment", exact: true })
            .click(),
      );
      await expect(
        adminTicket.getByText("Assigned worker: Unassigned", { exact: true }),
      ).toBeVisible();
    });
    await worker.reload();
    await expect(
      controls.getByText("Unassigned", { exact: true }),
    ).toBeVisible();
    await expect(
      shared.getByRole("link", { name: "Review conversation", exact: true }),
    ).toHaveCount(0);
    await adminTicket
      .getByLabel("Assign to synthetic worker", { exact: true })
      .selectOption(workerId);
    const assignmentResult =
      await test.step("Administrator reassigns the exact synthetic worker", () =>
        mutate(
          admin,
          "/admin/operations/support/" + ticketId + "/assignment",
          () =>
            adminTicket
              .getByRole("button", { name: "Save assignment", exact: true })
              .click(),
        ));

    expect(assignmentResult.ok()).toBeTruthy();
    expect(String((await assignmentResult.json()).data.assignedWorkerId)).toBe(
      workerId,
    );
    await expect(
      adminTicket.getByLabel("Assign to synthetic worker", { exact: true }),
    ).toHaveValue(workerId);
    await worker.reload();
    await expect(
      controls.getByText("Assigned to you", { exact: true }),
    ).toBeVisible();
    await test.step("Worker clears the escalation", async () => {
      await mutate(worker, "/support-workflow/" + ticketId, () =>
        controls
          .getByRole("button", { name: "Clear escalation", exact: true })
          .click(),
      );
    });
    await expect(
      controls.getByText("No escalation", { exact: true }),
    ).toBeVisible();
    await controls
      .getByRole("button", { name: "Release ticket", exact: true })
      .click();
    await test.step("Worker confirms release", async () => {
      await mutate(worker, "/support-workflow/" + ticketId, () =>
        controls
          .getByRole("button", { name: "Confirm release", exact: true })
          .click(),
      );
    });
    await expect(
      controls.getByText("Unassigned", { exact: true }),
    ).toBeVisible();
    await test.step("Worker claims released ticket again", () =>
      mutate(worker, "/support-workflow/" + ticketId, () =>
        controls
          .getByRole("button", { name: "Claim ticket", exact: true })
          .click(),
      ));
    await expect(
      controls.getByText("Assigned to you", { exact: true }),
    ).toBeVisible();

    await test.step("Owner revokes support consent", () =>
      mutate(page, "/support/" + ticketId + "/revoke-share", () =>
        ticket
          .getByRole("button", {
            name: "Revoke demo support access",
            exact: true,
          })
          .click(),
      ));
    await expect(
      ticket.getByText("Owner only", { exact: false }),
    ).toBeVisible();
    await expect(
      ticket.getByRole("group", {
        name: "Shared ticket workflow details",
        exact: true,
      }),
    ).toHaveCount(0);
    await worker.reload();
    await expect(controls).toHaveCount(0);
    await expect(shared).toHaveCount(0);
    expect(
      (
        await worker.request.get(base + "/api/v1/support-workflow/" + ticketId)
      ).status(),
    ).toBe(404);
    const refreshedWorkerQueue = await worker.request.get(
      base + "/api/v1/support-workflow/queue",
    );
    expect(refreshedWorkerQueue.ok()).toBeTruthy();
    expect(
      (await refreshedWorkerQueue.json()).data.some(
        (t: { ticketId: number }) => String(t.ticketId) === ticketId,
      ),
    ).toBeFalsy();
    await admin.reload();
    await assignmentQueue
      .getByLabel("Filter ticket reference", { exact: true })
      .fill(ticketId);
    await expect(adminTicket).toHaveCount(0);
    const refreshedAdminQueue = await admin.request.get(
      base + "/api/v1/admin/operations/support",
    );
    expect(refreshedAdminQueue.ok()).toBeTruthy();
    expect(
      (await refreshedAdminQueue.json()).data.tickets.some(
        (t: { ticketId: number }) => String(t.ticketId) === ticketId,
      ),
    ).toBeFalsy();
  } finally {
    // Cleanup must never mask the actual failing action or selector.
    await Promise.allSettled([workerContext.close(), adminContext.close()]);
  }
});

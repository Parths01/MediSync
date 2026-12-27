import {
  test,
  expect,
  type Page,
  type APIResponse,
  type Response,
} from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  headers = { Origin: new URL(base).origin };
async function login(page: Page, role: string) {
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw Error("DEMO_PASSWORD required synthetic CMS test");
  page.setDefaultTimeout(15000);
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(role + "@demo.invalid");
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
async function data(r: APIResponse | Response) {
  expect(r.ok()).toBeTruthy();
  return (await r.json()).data;
}
test("structured help blocks and internal references render as safe text and exact draft hash prevents stale approval", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const readerCtx = await browser.newContext();
  try {
    await login(page, "super_admin");
    await nav(page, "Help article editor");
    const title = "Demo structured platform help " + Date.now(),
      summary = "Synthetic platform navigation help.";
    await page.getByLabel("Article title", { exact: true }).fill(title);
    await page.getByLabel("Summary", { exact: true }).fill(summary);
    await page
      .getByLabel("Plain text article", { exact: true })
      .fill("Open the account workspace.");
    await page
      .getByRole("button", { name: "Use structured block editor", exact: true })
      .click();
    const editor = page.locator(".structured-editor");
    await expect(editor.getByLabel("Paragraph 1", { exact: true })).toHaveValue(
      "Open the account workspace.",
    );
    await editor
      .getByRole("combobox", { name: "New block type", exact: true })
      .selectOption("heading");
    await editor
      .getByRole("button", { name: "Add structured block", exact: true })
      .click();
    await editor
      .getByLabel("Heading 2", { exact: true })
      .fill("Platform navigation");
    await editor
      .getByRole("button", { name: "Move block 2 up", exact: true })
      .click();
    await expect(editor.getByLabel("Heading 1", { exact: true })).toHaveValue(
      "Platform navigation",
    );
    await editor
      .getByRole("combobox", { name: "New block type", exact: true })
      .selectOption("list");
    await editor
      .getByRole("button", { name: "Add structured block", exact: true })
      .click();
    await editor
      .getByLabel("List 3 item 1", { exact: true })
      .fill("Select an available workspace link.");
    await editor
      .getByRole("button", { name: "Add list item", exact: true })
      .click();
    await editor
      .getByLabel("List 3 item 2", { exact: true })
      .fill("Use <b>your account</b> as plain text.");
    await editor
      .getByRole("checkbox", { name: "Doctor directory", exact: true })
      .check();
    await editor
      .getByRole("checkbox", { name: "Help center", exact: true })
      .check();
    const created = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/admin/articles" &&
        r.request().method() === "POST",
      { timeout: 15000 },
    );
    await page
      .getByRole("button", { name: "Save article draft", exact: true })
      .click();
    const article = await data(await created);
    const id = article.id;
    const list = await data(
      await page.request.get(base + "/api/v1/admin/articles"),
    );
    const saved = list.find((r: { id: number }) => r.id === id);
    expect(saved.body.startsWith("MEDISYNC_HELP_V1\n")).toBe(true);
    const doc = JSON.parse(saved.body.slice("MEDISYNC_HELP_V1\n".length));
    expect(doc.blocks.map((b: { kind: string }) => b.kind)).toEqual([
      "heading",
      "paragraph",
      "list",
    ]);
    expect(doc.references).toEqual(["/doctors", "/help"]);
    const row = page.locator(".record-row").filter({ hasText: title });
    await row
      .getByRole("checkbox", {
        name: "I reviewed this exact platform-help draft",
        exact: true,
      })
      .check();
    const modified = {
      ...doc,
      blocks: doc.blocks.map((b: Record<string, unknown>, i: number) =>
        i === 1 ? { ...b, text: "Updated synthetic account navigation." } : b,
      ),
    };
    const updated = await page.request.patch(
      base + "/api/v1/admin/articles/" + id,
      {
        headers,
        data: {
          title,
          summary,
          body: "MEDISYNC_HELP_V1\n" + JSON.stringify(modified),
          category: "platform_help",
        },
      },
    );
    expect(updated.ok()).toBeTruthy();
    const stale = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/admin/articles/" + id + "/status" &&
        r.request().method() === "PATCH",
      { timeout: 15000 },
    );
    await row
      .getByRole("button", { name: "Publish demo article", exact: true })
      .click();
    expect((await stale).status()).toBe(409);
    await page.reload();
    await expect(row).toContainText("Draft");
    const current = (
      await data(await page.request.get(base + "/api/v1/admin/articles"))
    ).find((r: { id: number }) => r.id === id);
    expect(current.contentHash).not.toBe(saved.contentHash);
    await expect(
      row.getByRole("button", { name: "Publish demo article", exact: true }),
    ).toBeDisabled();
    await row
      .getByRole("checkbox", {
        name: "I reviewed this exact platform-help draft",
        exact: true,
      })
      .check();
    const published = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/admin/articles/" + id + "/status" &&
        r.request().method() === "PATCH",
      { timeout: 15000 },
    );
    await row
      .getByRole("button", { name: "Publish demo article", exact: true })
      .click();
    expect((await published).ok()).toBeTruthy();
    await expect(row).toContainText("Published");
    const approved = (
      await data(await page.request.get(base + "/api/v1/admin/articles"))
    ).find((r: { id: number }) => r.id === id);
    expect(approved.reviewedContentHash).toBe(current.contentHash);
    expect(approved.reviewMethod).toBe("MANUAL");
    expect(approved.reviewedAt).toBeTruthy();
    const reader = await readerCtx.newPage();
    await reader.goto(base + "/help/" + id);
    const rendered = reader.locator(".structured-article-body");
    await expect(
      rendered.getByRole("heading", {
        name: "Platform navigation",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      rendered.getByText("Updated synthetic account navigation.", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      rendered.getByText("Use <b>your account</b> as plain text.", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(rendered.locator("b")).toHaveCount(0);
    await expect(
      rendered
        .getByRole("navigation", { name: "Platform-help references" })
        .getByRole("link", { name: "Doctor directory", exact: true }),
    ).toHaveAttribute("href", "/doctors");
    await expect(
      rendered
        .getByRole("navigation", { name: "Platform-help references" })
        .getByRole("link", { name: "Help center", exact: true }),
    ).toHaveAttribute("href", "/help");
  } finally {
    await readerCtx.close().catch(() => {});
  }
});
test("fictional newsletter consent persists privately, unsubscribe and account isolation", async ({
  page,
  browser,
}) => {
  test.setTimeout(60000);
  const otherCtx = await browser.newContext();
  try {
    await login(page, "verification_patient");
    await nav(page, "Profile");
    const panel = page.getByRole("region", {
      name: "Fictional newsletter preference",
      exact: true,
    });
    const state = panel.getByTestId("newsletter-status");
    await expect(state).toHaveText("Preference: Not subscribed");
    const optIn = panel.getByRole("button", {
      name: "Opt in to fictional newsletter",
      exact: true,
    });
    await expect(optIn).toBeDisabled();
    await panel
      .getByRole("checkbox", {
        name: "I confirm this is only a fictional newsletter preference change.",
        exact: true,
      })
      .check();
    await optIn.click();
    await expect(state).toHaveText("Preference: Subscribed to demo preference");
    const preference = await data(
      await page.request.get(base + "/api/v1/demo-newsletter"),
    );
    expect(preference.subscribed).toBe(true);
    expect(preference.consentedAt).toBeTruthy();
    await page.reload();
    await expect(state).toHaveText("Preference: Subscribed to demo preference");
    const other = await otherCtx.newPage();
    await login(other, "patient");
    const isolated = await data(
      await other.request.get(base + "/api/v1/demo-newsletter"),
    );
    expect(isolated.subscribed).toBe(false);
    const leave = panel.getByRole("button", {
      name: "Unsubscribe from fictional newsletter",
      exact: true,
    });
    await expect(leave).toBeDisabled();
    await panel
      .getByRole("checkbox", {
        name: "I confirm this is only a fictional newsletter preference change.",
        exact: true,
      })
      .check();
    await leave.click();
    await expect(state).toHaveText("Preference: Not subscribed");
    const revoked = await data(
      await page.request.get(base + "/api/v1/demo-newsletter"),
    );
    expect(revoked.subscribed).toBe(false);
    expect(revoked.unsubscribedAt).toBeTruthy();
    await expect(panel.getByText(/No newsletter is sent/)).toBeVisible();
  } finally {
    await otherCtx.close().catch(() => {});
  }
});

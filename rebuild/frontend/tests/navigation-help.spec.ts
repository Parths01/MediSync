import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  password = process.env.DEMO_PASSWORD,
  headers = { Origin: new URL(base).origin },
  root = "/api/v1/demo-navigation-help";
test.setTimeout(120_000);
test.use({ trace: "off", screenshot: "off", video: "off" });
async function login(page: Page, email: string) {
  if (!password) throw Error("DEMO_PASSWORD required; synthetic fixture only.");
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(15_000);
  await page.goto(base + "/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const receipt = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/auth/login" &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const response = await receipt;
  expect(
    response.ok(),
    "Synthetic login HTTP " + response.status(),
  ).toBeTruthy();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
}
test("fixed private navigation response, exact reviewed source revocation and owner-only deletion", async ({
  page,
  browser,
}) => {
  const adminContext = await browser.newContext(),
    otherContext = await browser.newContext();
  let sourceId: number | null = null;
  try {
    const admin = await adminContext.newPage();
    await login(admin, "super_admin@demo.invalid");
    const title = "Demo account navigation review " + Date.now(),
      articlePath = "/api/v1/admin/articles";
    const article = await admin.request.post(base + articlePath, {
      headers,
      data: {
        title,
        summary: "Fictional account navigation exercise.",
        body: "Open the account workspace to review synthetic platform settings only.",
        category: "account",
      },
    });
    expect(article.ok()).toBeTruthy();
    sourceId = (await article.json()).data.id;
    const drafts = await admin.request.get(base + articlePath);
    expect(drafts.ok()).toBeTruthy();
    const saved = (await drafts.json()).data.find(
      (d: { id: number }) => String(d.id) === String(sourceId),
    );
    expect(saved.contentHash).toBeTruthy();
    const publication = await admin.request.patch(
      base + articlePath + "/" + sourceId + "/status",
      {
        headers,
        data: { status: "PUBLISHED", expectedContentHash: saved.contentHash },
      },
    );
    expect(publication.ok()).toBeTruthy();
    await login(page, "verification_patient@demo.invalid");
    await page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "Integration status", exact: true })
      .click();
    const panel = page.getByRole("region", { name: "Private navigation help" }),
      form = panel.getByRole("form", { name: "Request fixed navigation help" });
    await expect(
      form.getByRole("button", { name: "Get fixed navigation help" }),
    ).toBeDisabled();
    const typed=form.getByLabel("Optional fixed platform question",{exact:true});
    let navigationPosts=0;
    page.on("request", req => {
      if(new URL(req.url()).pathname===root&&req.method()==="POST")navigationPosts++;
    });
    await typed.fill("What dose should I take?");
    await form.getByRole("checkbox").check();
    await form.getByRole("button",{name:"Get fixed navigation help"}).click();
    await expect(panel.getByRole("alert")).toContainText("not in the fixed platform navigation allowlist");
    await expect(typed).toHaveValue("");
    expect(navigationPosts).toBe(0);
    await typed.fill("  How do I manage my account?  ");
    await expect(form.getByLabel("Platform navigation topic")).toHaveValue("account");
    await expect(form.getByText("Recognized fixed topic: Account and profile navigation",{exact:true})).toBeVisible();
    await form.getByRole("checkbox").check();
    const created = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root && r.request().method() === "POST",
    );
    await form
      .getByRole("button", { name: "Get fixed navigation help" })
      .click();
    const response = await created;
    expect(response.ok()).toBeTruthy();
    expect(response.request().postDataJSON()).toEqual({topic:"account",confirmedTraining:true});
    await expect(typed).toHaveValue("");
    expect(navigationPosts).toBe(1);
    const item = (await response.json()).data;
    expect(item.version).toBe(1);
    expect(
      item.sources.some(
        (s: { id: number }) => String(s.id) === String(sourceId),
      ),
    ).toBeTruthy();
    const row = panel.getByRole("article", {
      name: "Saved navigation help " + item.id,
      exact: true,
    });
    await expect(row.getByText(item.response, { exact: true })).toBeVisible();
    const link = row.getByRole("link", { name: title, exact: true });
    await expect(link).toHaveAttribute("href", "/help/" + sourceId);
    await page.reload();
    await expect(row.getByText(item.response, { exact: true })).toBeVisible();
    await expect(link).toBeVisible();
    const other = await otherContext.newPage();
    await login(other, "patient@demo.invalid");
    const list = await other.request.get(base + root);
    expect(list.ok()).toBeTruthy();
    expect(
      (await list.json()).data.items.some(
        (x: { id: number }) => x.id === item.id,
      ),
    ).toBeFalsy();
    const denied = await other.request.delete(base + root + "/" + item.id, {
      headers,
      data: { confirmedTraining: true },
    });
    expect(denied.status()).toBe(404);
    const archived = await admin.request.patch(
      base + articlePath + "/" + sourceId + "/status",
      { headers, data: { status: "ARCHIVED" } },
    );
    expect(archived.ok()).toBeTruthy();
    sourceId = null;
    await panel
      .getByRole("button", { name: "Refresh private navigation history" })
      .click();
    await expect(row.getByText(item.response, { exact: true })).toBeVisible();
    await expect(link).toHaveCount(0);
    await row.getByRole("button", { name: "Delete saved response" }).click();
    const remove = row.getByRole("form", {
      name: "Confirm navigation history deletion",
    });
    const deleted = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root + "/" + item.id &&
        r.request().method() === "DELETE",
    );
    await remove
      .getByRole("button", { name: "Confirm delete saved response" })
      .click();
    expect((await deleted).ok()).toBeTruthy();
    await expect(row).toHaveCount(0);
    await form.getByLabel("Platform navigation topic").selectOption("security");
    await form.getByRole("checkbox").check();
    const second = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root && r.request().method() === "POST",
    );
    await form
      .getByRole("button", { name: "Get fixed navigation help" })
      .click();
    expect((await second).ok()).toBeTruthy();
    await panel
      .getByRole("button", { name: "Clear saved navigation history" })
      .click();
    const clear = panel.getByRole("form", {
      name: "Confirm clear navigation history",
    });
    await expect(
      clear.getByRole("button", {
        name: "Confirm clear all navigation history",
      }),
    ).toBeDisabled();
    await clear.getByRole("checkbox").check();
    await clear
      .getByRole("button", { name: "Confirm clear all navigation history" })
      .click();
    await expect(
      panel.getByText("No saved navigation responses.", { exact: true }),
    ).toBeVisible();
  } finally {
    if (sourceId) {
      const admin = adminContext.pages()[0];
      await admin?.request
        .patch(base + "/api/v1/admin/articles/" + sourceId + "/status", {
          headers,
          data: { status: "ARCHIVED" },
        })
        .catch(() => {});
    }
    await Promise.allSettled([adminContext.close(), otherContext.close()]);
  }
});

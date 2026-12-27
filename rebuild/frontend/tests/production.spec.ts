import { test, expect } from "@playwright/test";
const base = process.env.PROD_TEST_URL;
const email = process.env.PROD_TEST_EMAIL;
const password = process.env.PROD_TEST_PASSWORD;
const nextPassword = process.env.PROD_TEST_SECOND_PASSWORD;
test.skip(
  !base || !email || !password || !nextPassword,
  "Requires isolated locally provisioned production account test fixture.",
);
test.setTimeout(100_000);

test("restricted HTTPS account portal only exposes and performs authorized account operations", async ({
  browser,
}) => {
  if (!base || !email || !password || !nextPassword)
    throw Error("Missing isolated production test fixture configuration.");
  const target = new URL(base);
  expect(target.protocol).toBe("https:");
  // Trust only explicitly identified loopback CI's local certificate. Never disable TLS verification for remote services.
  const isolatedLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(
    target.hostname,
  );
  const ignoreHTTPSErrors =
    isolatedLoopback && process.env.PROD_TEST_IGNORE_TLS === "1";
  const first = await browser.newContext({
    ignoreHTTPSErrors,
    acceptDownloads: true,
  });
  const second = await browser.newContext({ ignoreHTTPSErrors });
  const p = await first.newPage(),
    q = await second.newPage();
  const forbiddenRequests: string[] = [];
  p.on("request", (r) => {
    if (
      /\/api\/v1\/(doctors|hospitals|appointments|health-tracking|integrations|auth\/register)(?:\/|\?|$)/.test(
        r.url(),
      )
    )
      forbiddenRequests.push(new URL(r.url()).pathname);
  });
  async function signIn(page: typeof p, secret: string) {
    await page.goto(base! + "/login");
    await expect(
      page.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible();
    await page.getByLabel("Email address", { exact: true }).fill(email!);
    await page
      .getByLabel("Password", { exact: true })
      .evaluate((element, value) => {
        (element as HTMLInputElement).value = value;
      }, secret);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Account security", exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByText("Verified account", { exact: true }),
    ).toBeVisible();
  }
  async function changePassword(page: typeof p, current: string, next: string) {
    await page.getByRole("button", { name: "Review password change" }).click();
    await page
      .getByLabel("Current password", { exact: true })
      .evaluate((el, value) => {
        (el as HTMLInputElement).value = value;
      }, current);
    await page
      .getByLabel("New password", { exact: true })
      .evaluate((el, value) => {
        (el as HTMLInputElement).value = value;
      }, next);
    await page
      .getByLabel("Repeat new password", { exact: true })
      .evaluate((el, value) => {
        (el as HTMLInputElement).value = value;
      }, next);
    await page
      .getByLabel(/I understand every session will be signed out/)
      .check();
    await page
      .getByRole("button", { name: "Change password and sign out" })
      .click();
    await expect(
      page.getByText("Password changed. Sign in with your new password.", {
        exact: true,
      }),
    ).toBeVisible({ timeout: 15_000 });
  }
  try {
    // Even a deep link to an educational route must render only the account portal and never invoke clinical routes.
    await p.goto(base + "/doctors");
    await expect(
      p.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      p.getByText("Restricted production", { exact: true }),
    ).toBeVisible();
    await expect(
      p.getByText(
        /Account creation, clinical services, AI and payments are unavailable/,
      ),
    ).toBeVisible();
    await expect(
      p.getByRole("link", {
        name: /Find doctors|Appointments|Create an account|Pharmacy|AI help|Payment simulation/i,
      }),
    ).toHaveCount(0);
    await signIn(p, password);
    await signIn(q, password);
    await p.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(p.getByText("Current session", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    const revoke = p.getByRole("button", { name: /^Revoke session \d+$/ });
    await expect(revoke).toHaveCount(1, { timeout: 15_000 });
    await revoke.click();
    await p.getByRole("button", { name: "Confirm revoke session" }).click();
    await expect(
      p.getByText("Selected session revoked.", { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await q.reload();
    await expect(
      q.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    const exportResponse = p.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/users/me/account-export") &&
        r.request().method() === "GET",
    );
    const download = p.waitForEvent("download");
    await p.getByRole("button", { name: "Download my account data" }).click();
    const response = await exportResponse;
    expect(response.ok()).toBeTruthy();
    expect((await download).suggestedFilename()).toBe(
      "medisync-account-export.json",
    );
    const exported = (await response.json()).data;
    expect(exported.scope).toBe("account-only");
    expect(
      Boolean(
        exported.account?.isDemo === false &&
        exported.account?.emailVerified === true,
      ),
    ).toBeTruthy();
    expect(Array.isArray(exported.sessionMetadata)).toBeTruthy();
    expect(Array.isArray(exported.loginHistory)).toBeTruthy();
    expect(Object.keys(exported).sort()).toEqual(
      [
        "account",
        "exportedAt",
        "loginHistory",
        "scope",
        "sessionMetadata",
      ].sort(),
    );
    // Verify private metadata schema without serializing actual values into assertion errors.
    expect(
      exported.sessionMetadata.every((s: Record<string, unknown>) =>
        Object.keys(s).every((k) =>
          [
            "deviceLabel",
            "createdAt",
            "lastSeenAt",
            "expiresAt",
            "revokedAt",
          ].includes(k),
        ),
      ),
    ).toBeTruthy();
    expect(
      exported.loginHistory.every((s: Record<string, unknown>) =>
        Object.keys(s).every((k) =>
          ["event", "deviceLabel", "createdAt"].includes(k),
        ),
      ),
    ).toBeTruthy();
    await expect(
      p.getByText("Account export downloaded locally. Keep it private.", {
        exact: true,
      }),
    ).toBeVisible();
    await changePassword(p, password, nextPassword);
    await signIn(p, nextPassword);
    await changePassword(p, nextPassword, password);
    await signIn(p, password);
    await signIn(q, password);
    await p
      .getByRole("button", { name: "Review all-session sign-out" })
      .click();
    await p
      .getByLabel("Current password", { exact: true })
      .evaluate((el, value) => {
        (el as HTMLInputElement).value = value;
      }, password);
    await p.getByLabel(/I understand every session will be signed out/).check();
    await p.getByRole("button", { name: "Sign out everywhere" }).click();
    await expect(
      p.getByText("All sessions signed out.", { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await q.reload();
    await expect(
      q.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await signIn(p, password);
    const logoutResult = p.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/auth/logout") &&
        r.request().method() === "POST",
    );
    await p.getByRole("button", { name: "Sign out", exact: true }).click();
    expect((await logoutResult).status()).toBe(200);
    await expect(p.getByText("Signed out.", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await p.reload();
    await expect(
      p.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    expect(forbiddenRequests).toEqual([]);
  } finally {
    await first.close().catch(() => {});
    await second.close().catch(() => {});
  }
});

test("capability bootstrap fails closed on unknown mode", async ({
  browser,
}) => {
  if (!base) throw Error("Missing isolated production test URL.");
  const target = new URL(base);
  const context = await browser.newContext({
    ignoreHTTPSErrors:
      ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) &&
      process.env.PROD_TEST_IGNORE_TLS === "1",
  });
  try {
    const p = await context.newPage(),
      requests: string[] = [];
    p.on("request", (r) => {
      if (
        r.url().includes("/api/v1/") &&
        !r.url().endsWith("/system/capabilities")
      )
        requests.push(new URL(r.url()).pathname);
    });
    await p.route("**/api/v1/system/capabilities", (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          success: false,
          message: "Fixture unavailable",
          data: null,
        }),
      }),
    );
    await p.goto(base + "/dashboard/appointments");
    await expect(
      p.getByRole("heading", { name: "Service unavailable" }),
    ).toBeVisible();
    await expect(
      p.getByRole("button", { name: "Retry service status" }),
    ).toBeVisible();
    await expect(
      p.getByRole("heading", { name: "Sign in", exact: true }),
    ).toHaveCount(0);
    expect(requests).toEqual([]);
  } finally {
    await context.close().catch(() => {});
  }
});

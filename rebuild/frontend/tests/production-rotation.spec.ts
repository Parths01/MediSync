import { test, expect } from "@playwright/test";
const base = process.env.PROD_TEST_URL;
const email = process.env.PROD_BOOTSTRAP_EMAIL;
const initialPassword = process.env.PROD_BOOTSTRAP_PASSWORD;
const newPassword = process.env.PROD_BOOTSTRAP_NEW_PASSWORD;
test.skip(
  !base || !email || !initialPassword || !newPassword,
  "Requires isolated first-login fixture.",
);
test.setTimeout(75_000);

test("provisioned first login forces password replacement before loading account or scheduling", async ({
  browser,
}) => {
  if (!base || !email || !initialPassword || !newPassword)
    throw Error("Missing isolated first-login fixture.");
  const url = new URL(base);
  expect(url.protocol).toBe("https:");
  const ignoreHTTPSErrors =
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    process.env.PROD_TEST_IGNORE_TLS === "1";
  const context = await browser.newContext({ ignoreHTTPSErrors });
  const page = await context.newPage();
  let locked = true;
  const forbidden: string[] = [];
  page.on("request", (request) => {
    if (!locked) return;
    const path = new URL(request.url()).pathname;
    if (
      path.startsWith("/api/v1/") &&
      ![
        "/api/v1/system/capabilities",
        "/api/v1/auth/me",
        "/api/v1/auth/login",
        "/api/v1/auth/password/change",
        "/api/v1/auth/logout",
        "/api/v1/auth/refresh",
      ].includes(path)
    )
      forbidden.push(path);
  });
  async function fillSecret(label: string, value: string) {
    const input = page.getByLabel(label, { exact: true });
    await expect(input).toBeVisible({ timeout: 15_000 });
    await input.evaluate((el, v) => {
      (el as HTMLInputElement).value = v;
    }, value);
  }
  async function signIn(password: string) {
    await page.getByLabel("Email address", { exact: true }).fill(email!);
    await fillSecret("Password", password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  }
  try {
    // Deep links cannot bypass forced first-password rotation.
    await page.goto(base + "/dashboard/appointments");
    await expect(
      page.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    // A public scheduling directory may appear for anonymous visitors before login; reset the request capture for the locked authenticated view.
    forbidden.length = 0;
    const me = page.waitForResponse(
      (r) => r.url().endsWith("/api/v1/auth/me") && r.ok(),
    );
    await signIn(initialPassword);
    expect(
      (await (await me).json()).data.mustRotatePassword === true,
    ).toBeTruthy();
    await expect(
      page.getByRole("heading", {
        name: "Password change required",
        exact: true,
      }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByRole("heading", { name: "Account security", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", {
        name: "Download my account data",
        exact: true,
      }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "Account portal navigation" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", {
        name: "Change initial password and sign out",
      }),
    ).toBeDisabled();
    await fillSecret("Current password", initialPassword);
    await fillSecret("New password", newPassword);
    await fillSecret("Repeat new password", newPassword);
    await page.getByLabel(/I understand this revokes every session/).check();
    const rotated = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/auth/password/change") &&
        r.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Change initial password and sign out" })
      .click();
    const response = await rotated;
    expect(response.ok()).toBeTruthy();
    locked = false;
    expect(forbidden).toEqual([]);
    await expect(
      page.getByText(
        "Initial password changed. All sessions were revoked. Sign in with your new password.",
        { exact: true },
      ),
    ).toBeVisible({ timeout: 15_000 });
    const nextMe = page.waitForResponse(
      (r) => r.url().endsWith("/api/v1/auth/me") && r.ok(),
    );
    await signIn(newPassword);
    expect(
      (await (await nextMe).json()).data.mustRotatePassword === false,
    ).toBeTruthy();
    await expect(
      page.getByRole("heading", { name: "Account security", exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByRole("button", {
        name: "Download my account data",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "Password change required",
        exact: true,
      }),
    ).toHaveCount(0);
  } finally {
    await context.close().catch(() => {});
  }
});

import {
  test,
  expect,
  type Page,
  type APIResponse,
  type Response,
} from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const date = (offset = 0) =>
  new Date(Date.now() + (offset * 1440 + 330) * 60000)
    .toISOString()
    .slice(0, 10);
async function login(page: Page, role: string) {
  const password = process.env.DEMO_PASSWORD;
  if (!password)
    throw Error("DEMO_PASSWORD required for isolated fictional insurance test");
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
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name: "Insurance requests", exact: true })
    .click();
}
async function payload(response: APIResponse | Response) {
  expect(response.ok()).toBeTruthy();
  return (await response.json()).data;
}
test("fictional policy tracking dates, scoped claim exercise status and archive without real insurance", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const reviewerCtx = await browser.newContext(),
    otherCtx = await browser.newContext();
  try {
    await login(page, "patient");
    const panel = page.locator(".insurance-policy-tools");
    await expect(
      panel.getByRole("heading", {
        name: "Fictional policy tracking",
        exact: true,
      }),
    ).toBeVisible();
    const insurer = panel.getByRole("combobox", {
      name: "Tracking insurer",
      exact: true,
    });
    await insurer.selectOption({ label: "Demo Assurance" });
    await panel
      .getByLabel("Policy valid from (IST)", { exact: true })
      .fill(date(-2));
    await panel
      .getByLabel("Policy valid through (IST)", { exact: true })
      .fill(date(90));
    await panel
      .getByLabel("Policy renewal reminder date (IST)", { exact: true })
      .fill(date(70));
    const created = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/insurance-policies" &&
        r.request().method() === "POST",
      { timeout: 15000 },
    );
    await panel
      .getByRole("button", {
        name: "Create fictional tracking record",
        exact: true,
      })
      .click();
    const policy = await payload(await created);
    expect(policy.reference).toMatch(/^DEMO-POLICY-/);
    expect(policy.validity).toBe("ACTIVE");
    const row = panel.getByTestId("fictional-policy-" + policy.id);
    await expect(row).toContainText("Renewal reminder: " + date(70));
    await row
      .getByRole("button", { name: "Edit tracking dates", exact: true })
      .click();
    await row
      .getByLabel("Edited policy renewal reminder date (IST)", { exact: true })
      .fill(date(75));
    await row
      .getByRole("button", { name: "Save tracking dates", exact: true })
      .click();
    await expect(row).toContainText("Renewal reminder: " + date(75));
    await page.reload();
    await expect(row).toContainText("Renewal reminder: " + date(75));
    const select = panel.getByRole("combobox", {
      name: "Current fictional policy",
      exact: true,
    });
    await select.selectOption(String(policy.id));
    await panel
      .getByRole("combobox", { name: "Training scenario", exact: true })
      .selectOption("document_check");
    const submit = panel.getByRole("button", {
      name: "Request training scenario",
      exact: true,
    });
    await expect(submit).toBeDisabled();
    await panel
      .getByRole("checkbox", {
        name: /I confirm this is a fictional administrative exercise/,
      })
      .check();
    const submitted = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/insurance-claims" &&
        r.request().method() === "POST",
      { timeout: 15000 },
    );
    await submit.click();
    const claim = await payload(await submitted);
    expect(claim.status).toBe("REQUESTED");
    const ownClaim = panel.getByTestId("fictional-claim-" + claim.id);
    await expect(ownClaim.getByTestId("claim-training-status")).toHaveText(
      "Training status: requested",
    );
    await expect(
      row.getByRole("button", { name: "Archive tracking", exact: true }),
    ).toHaveCount(0);
    const reviewer = await reviewerCtx.newPage();
    await login(reviewer, "insurance_manager");
    expect(
      (
        await reviewer.request.get(base + "/api/v1/insurance-policies")
      ).status(),
    ).toBe(403);
    const review = reviewer.getByTestId("fictional-claim-" + claim.id);
    await expect(review).toContainText(claim.reference);
    const scoped = await payload(
      await reviewer.request.get(base + "/api/v1/insurance-claims"),
    );
    const item = scoped.find((x: { id: number }) => x.id === claim.id);
    expect(item).toBeTruthy();
    expect(Object.keys(item).sort()).toEqual(
      [
        "id",
        "policyId",
        "insurerName",
        "reference",
        "scenario",
        "status",
        "createdAt",
      ].sort(),
    );
    await review
      .getByRole("button", {
        name: "Mark training information needed",
        exact: true,
      })
      .click();
    await expect(review.getByTestId("claim-training-status")).toHaveText(
      "Training status: needs information",
    );
    await review
      .getByRole("button", { name: "Mark exercise reviewed", exact: true })
      .click();
    await expect(review.getByTestId("claim-training-status")).toHaveText(
      "Training status: reviewed",
    );
    const other = await otherCtx.newPage();
    await login(other, "verification_patient");
    const otherPolicies = await payload(
      await other.request.get(base + "/api/v1/insurance-policies"),
    );
    expect(otherPolicies.some((x: { id: number }) => x.id === policy.id)).toBe(
      false,
    );
    const otherClaims = await payload(
      await other.request.get(base + "/api/v1/insurance-claims"),
    );
    expect(otherClaims.some((x: { id: number }) => x.id === claim.id)).toBe(
      false,
    );
    await page.reload();
    await expect(ownClaim.getByTestId("claim-training-status")).toHaveText(
      "Training status: reviewed",
    );
    await row
      .getByRole("button", { name: "Archive tracking", exact: true })
      .click();
    await expect(row).toContainText("Tracking status: archived");
    const policies = await payload(
      await page.request.get(base + "/api/v1/insurance-policies"),
    );
    expect(
      policies.find((x: { id: number }) => x.id === policy.id).status,
    ).toBe("ARCHIVED");
    await expect(
      select.locator('option[value="' + policy.id + '"]'),
    ).toHaveCount(0);
  } finally {
    await reviewerCtx.close().catch(() => {});
    await otherCtx.close().catch(() => {});
  }
});

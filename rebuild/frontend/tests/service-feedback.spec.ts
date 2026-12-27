import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;
const headers = { Origin: new URL(base).origin };
test.setTimeout(150_000);
test.use({ trace: "off", screenshot: "off", video: "off" });
async function login(page: Page, email: string) {
  if (!password) throw Error("DEMO_PASSWORD required; synthetic fixture only.");
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(15_000);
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
test("eligible pharmacy training feedback, independent reply moderation, revision and non-owner reporting", async ({
  page,
  browser,
}) => {
  await login(page, "patient@demo.invalid");
  const pharmacies = await page.request.get(base + "/api/v1/pharmacies");
  expect(pharmacies.ok()).toBeTruthy();
  const org = (await pharmacies.json()).data.find(
    (o: { name: string; isDemo: boolean }) =>
      o.name === "Demo Learning Pharmacy" && o.isDemo,
  );
  expect(org).toBeTruthy();
  const meds = await page.request.get(
    base + "/api/v1/medicines?pharmacyId=" + org.id,
  );
  expect(meds.ok()).toBeTruthy();
  const item = (await meds.json()).data.find(
    (m: { isDemo: boolean; prescriptionRequired: boolean }) =>
      m.isDemo && !m.prescriptionRequired,
  );
  expect(item).toBeTruthy();
  const created = await page.request.post(base + "/api/v1/orders", {
    headers,
    data: {
      pharmacyId: String(org.id),
      medicineId: String(item.id),
      quantity: 1,
    },
  });
  expect(created.ok()).toBeTruthy();
  const requestId = (await created.json()).data.id;
  const providerCtx = await browser.newContext(),
    adminCtx = await browser.newContext(),
    reporterCtx = await browser.newContext();
  try {
    const provider = await providerCtx.newPage(),
      admin = await adminCtx.newPage(),
      reporter = await reporterCtx.newPage();
    await login(provider, "pharmacist@demo.invalid");
    const reviewed = await provider.request.patch(
      base + "/api/v1/orders/" + requestId + "/status",
      { headers, data: { status: "REVIEWED" } },
    );
    expect(reviewed.ok()).toBeTruthy();
    await nav(page, "My demo reviews");
    const owner = page.getByRole("region", {
      name: "Your administrative training feedback",
    });
    const eligible = owner.getByRole("article", {
      name: "Eligible fictional workflow pharmacy:" + requestId,
      exact: true,
    });
    await expect(eligible).toBeVisible();
    await eligible
      .getByRole("button", { name: "Write fictional feedback" })
      .click();
    const form = eligible.getByRole("form", {
      name: "Create fictional feedback",
    });
    await form.getByLabel("Administrative workflow rating").selectOption("4");
    await expect(
      form.getByRole("button", { name: "Submit fictional feedback" }),
    ).toBeDisabled();
    await form.getByRole("checkbox").check();
    const submitted = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/demo-service-feedback" &&
        r.request().method() === "POST",
    );
    await form
      .getByRole("button", { name: "Submit fictional feedback" })
      .click();
    const response = await submitted;
    expect(response.ok()).toBeTruthy();
    const id = (await response.json()).data.id;
    const own = owner.getByRole("article", {
      name: "Own fictional service feedback " + id,
      exact: true,
    });
    await expect(own.getByText("Pending", { exact: true })).toBeVisible();
    const publicEntry = page.getByRole("article", {
      name: "Published fictional service feedback " + id,
      exact: true,
    });
    await expect(publicEntry).toHaveCount(0);
    await login(admin, "super_admin@demo.invalid");
    await nav(admin, "Review moderation");
    const mod = admin
      .getByRole("region", { name: "Training service feedback moderation" })
      .getByRole("article", {
        name: "Moderate fictional service feedback " + id,
        exact: true,
      });
    await mod
      .getByRole("button", { name: "Publish fictional feedback" })
      .click();
    await expect(mod.getByText("Published", { exact: true })).toBeVisible();
    await page
      .getByRole("button", { name: "Refresh published feedback" })
      .click();
    await expect(publicEntry).toBeVisible();
    await expect(
      publicEntry.getByRole("button", { name: "Report fictional feedback" }),
    ).toHaveCount(0);
    await nav(provider, "Pharmacy requests");
    const scope = provider.getByRole("region", {
      name: "Training feedback responses",
    });
    const prov = scope.getByRole("article", {
      name: "Scoped fictional service feedback " + id,
      exact: true,
    });
    await expect(prov).toBeVisible();
    const reply = prov.getByRole("form", {
      name: "Fictional provider response",
    });
    await reply
      .getByLabel("Fixed training response")
      .selectOption("WORKFLOW_NOTED");
    await reply.getByRole("checkbox").check();
    await reply
      .getByRole("button", { name: "Submit fictional provider response" })
      .click();
    await expect(
      prov.getByText("Response status: Pending", { exact: true }),
    ).toBeVisible();
    await admin
      .getByRole("button", { name: "Refresh service feedback moderation" })
      .click();
    const publishReply = admin.waitForResponse(
      r => new URL(r.url()).pathname === "/api/v1/demo-service-feedback/admin/reviews/" + id + "/reply" && r.request().method() === "PATCH",
      {timeout:15_000},
    );
    await mod
      .getByRole("button", { name: "Publish fictional response" })
      .click();
    expect((await publishReply).ok()).toBeTruthy();
    const publishedReply = /^Published training response:\s*The training workflow feedback is noted\.$/;
    await expect(mod.locator("p").filter({hasText:publishedReply})).toBeVisible();
    const publicResponse=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/demo-service-feedback/public"&&r.request().method()==="GET",{timeout:15_000});
    await page
      .getByRole("button", { name: "Refresh published feedback" })
      .click();
    expect((await publicResponse).ok()).toBeTruthy();
    await expect(publicEntry.locator("p").filter({hasText:publishedReply})).toBeVisible();
    await owner
      .getByRole("button", { name: "Refresh your fictional feedback" })
      .click();
    await own.getByRole("button", { name: "Edit fictional feedback" }).click();
    const edited = own.getByRole("form", { name: "Edit fictional feedback" });
    await edited
      .getByLabel("Fictional feedback statement")
      .selectOption("STATUS_CLEAR");
    await edited.getByRole("checkbox").check();
    await edited
      .getByRole("button", { name: "Submit edited fictional feedback" })
      .click();
    await expect(own.getByText("Pending", { exact: true })).toBeVisible();
    await expect(publicEntry).toHaveCount(0);
    const stale = await page.request.patch(
      base + "/api/v1/demo-service-feedback/reviews/" + id,
      {
        headers,
        data: {
          rating: 3,
          comment: "REQUEST_CLEAR",
          expectedRevision: 1,
          confirmedTraining: true,
        },
      },
    );
    expect(stale.status()).toBe(409);
    await admin
      .getByRole("button", { name: "Refresh service feedback moderation" })
      .click();
    await mod
      .getByRole("button", { name: "Publish fictional feedback" })
      .click();
    await expect(mod.getByText("Published", { exact: true })).toBeVisible();
    await login(reporter, "verification_patient@demo.invalid");
    await nav(reporter, "My demo reviews");
    const other = reporter.getByRole("article", {
      name: "Published fictional service feedback " + id,
      exact: true,
    });
    await expect(other).toBeVisible();
    await expect(other.getByText(/Published training response:/)).toHaveCount(
      0,
    );
    await other
      .getByRole("button", { name: "Report fictional feedback" })
      .click();
    const report = other.getByRole("form", {
      name: "Report fictional feedback",
    });
    const reported = reporter.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/demo-service-feedback/reviews/" + id + "/report" &&
        r.request().method() === "POST",
    );
    await report
      .getByRole("button", { name: "Submit fictional report" })
      .click();
    const reportResponse = await reported;
    expect(reportResponse.ok()).toBeTruthy();
    const reportId = (await reportResponse.json()).data.id;
    await admin
      .getByRole("button", { name: "Refresh service feedback moderation" })
      .click();
    const reportRow = admin.getByRole("article", {
      name: "Fictional service feedback report " + reportId,
      exact: true,
    });
    await reportRow
      .getByRole("button", { name: "Hide flagged current revision" })
      .click();
    await expect(reportRow.getByText("Hidden", { exact: true })).toBeVisible();
    await reporter
      .getByRole("button", { name: "Refresh published feedback" })
      .click();
    await expect(other).toHaveCount(0);
    await owner
      .getByRole("button", { name: "Refresh your fictional feedback" })
      .click();
    await expect(own.getByText("Rejected", { exact: true })).toBeVisible();
    await own
      .getByRole("button", { name: "Withdraw fictional feedback" })
      .click();
    await own.getByRole("button", { name: "Confirm withdrawal" }).click();
    await expect(own.getByText("Withdrawn", { exact: true })).toBeVisible();
    const pub = await page.request.get(
      base + "/api/v1/demo-service-feedback/public",
    );
    expect(pub.ok()).toBeTruthy();
    const rows = (await pub.json()).data;
    expect(
      rows.some((r: { id: number }) => String(r.id) === String(id)),
    ).toBeFalsy();
    for (const r of rows) {
      expect(r).not.toHaveProperty("patientId");
      expect(r).not.toHaveProperty("serviceId");
    }
  } finally {
    await Promise.allSettled([
      providerCtx.close(),
      adminCtx.close(),
      reporterCtx.close(),
    ]);
  }
});

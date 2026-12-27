import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  password = process.env.DEMO_PASSWORD,
  headers = { Origin: new URL(base).origin };
const root = "/api/v1/demo-booking-review";
const date = (n: number) =>
  new Date(Date.now() + 19800000 + n * 86400000).toISOString().slice(0, 10);
async function login(page: Page, email: string) {
  if (!password) throw Error("DEMO_PASSWORD required.");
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
async function slotFixture(page: Page, count: number) {
  const from = date(50),
    to = date(64),
    r = await page.request.get(
      base + "/api/v1/provider-calendar?from=" + from + "&to=" + to,
    );
  expect(r.ok()).toBeTruthy();
  const existing = (await r.json()).data;
  const ids: number[] = [];
  for (let day = 50; day <= 64 && ids.length < count; day++) {
    const d = date(day);
    if (existing.leaveDates.includes(d)) continue;
    const from = Date.parse(d + "T10:13:00+05:30"),
      to = from + 20 * 60000;
    if (
      existing.slots.some(
        (s: { enabled: boolean; startsAt: string; endsAt: string }) =>
          s.enabled &&
          Date.parse(s.startsAt) < to &&
          Date.parse(s.endsAt) > from,
      )
    )
      continue;
    const made = await page.request.post(base + "/api/v1/availability", {
      headers,
      data: {
        startsAt: new Date(from).toISOString(),
        endsAt: new Date(to).toISOString(),
      },
    });
    expect(made.ok()).toBeTruthy();
    ids.push(Number((await made.json()).data.id));
  }
  expect(ids).toHaveLength(count);
  return ids;
}
async function reviewed(page: Page, panel: ReturnType<Page["getByRole"]>) {
  const wait = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === root + "/preview" &&
      r.request().method() === "POST",
  );
  await panel
    .getByRole("button", { name: "Review fictional booking", exact: true })
    .click();
  const r = await wait;
  expect(r.status()).toBe(201);
  return (await r.json()).data;
}
async function confirm(
  page: Page,
  panel: ReturnType<Page["getByRole"]>,
  reviewId: string,
) {
  const commit = panel.getByRole("button", {
    name: "Confirm reviewed fictional booking",
    exact: true,
  });
  await expect(commit).toBeDisabled();
  await panel
    .getByRole("checkbox", {
      name: /I confirm the exact reviewed fictional reservation/,
    })
    .check();
  const wait = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === root + "/" + reviewId + "/confirm" &&
      r.request().method() === "POST",
  );
  await commit.click();
  const response = await wait;
  expect(response.status()).toBe(201);
  return (await response.json()).data;
}
test("exact self review invalidates on attachment edit, confirms once, and exports scoped receipt and calendar", async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  await login(page, "patient@demo.invalid");
  const ctx = await browser.newContext();
  try {
    const doctor = await ctx.newPage();
    await login(doctor, "doctor@demo.invalid");
    const [slot] = await slotFixture(doctor, 1);
    await nav(page, "Find doctors");
    const card = page.locator(".doctor-card").filter({
      has: page.getByRole("heading", { name: "Demo doctor", exact: true }),
    });
    await card
      .getByRole("button", { name: "View available times", exact: true })
      .click();
    await page.locator('input[name="slot"][value="' + slot + '"]').check();
    const panel = page.getByRole("region", {
      name: "Fictional booking review",
      exact: true,
    });
    const first = await reviewed(page, panel);
    expect(first).toMatchObject({
      slotId: slot,
      scope: "self",
      family: null,
      attachmentKind: "none",
      feePaise: 0,
      providerName: "Demo doctor",
    });
    await expect(panel.getByText("Self only", { exact: true })).toBeVisible();
    await panel
      .getByLabel("Fictional attachment template", { exact: true })
      .selectOption("training_checklist");
    await expect(
      panel.getByRole("button", {
        name: "Confirm reviewed fictional booking",
        exact: true,
      }),
    ).toHaveCount(0);
    const review = await reviewed(page, panel);
    expect(review.reviewId).not.toBe(first.reviewId);
    expect(review).toMatchObject({
      slotId: slot,
      attachmentKind: "training_checklist",
      scope: "self",
    });
    await expect(
      panel
        .locator("dl")
        .getByText("Fixed fictional training checklist", { exact: true }),
    ).toBeVisible();
    const result = await confirm(page, panel, review.reviewId);
    expect(result).toMatchObject({
      status: "PENDING",
      attachmentKind: "training_checklist",
    });
    const aid = Number(result.appointmentId);
    const repeated = await page.request.post(
      base + root + "/" + review.reviewId + "/confirm",
      { headers, data: { confirmedTraining: true } },
    );
    expect(repeated.status()).toBe(409);
    const receiptResponse = await page.request.get(
      base + root + "/appointments/" + aid,
    );
    expect(receiptResponse.ok()).toBeTruthy();
    expect((await receiptResponse.json()).data).toMatchObject({
      appointmentId: aid,
      slotId: slot,
      providerName: review.providerName,
      startsAt: review.startsAt,
      endsAt: review.endsAt,
      scope: "self",
      attachmentKind: "training_checklist",
    });
    const attachment = await page.request.get(
      base + root + "/appointments/" + aid + "/attachment.txt",
    );
    expect(attachment.ok()).toBeTruthy();
    expect(attachment.headers()["content-type"]).toContain("text/plain");
    expect(attachment.headers()["cache-control"]).toContain("no-store");
    expect(await attachment.text()).toContain(
      "No clinical document, patient information or advice.",
    );
    await nav(page, "Appointments");
    const row = page.getByTestId("appointment-record-" + aid);
    await expect(row.getByText("Pending", { exact: true })).toBeVisible();
    await row
      .getByRole("button", { name: "View booking review receipt", exact: true })
      .click();
    const saved = row.getByRole("region", {
      name: "Saved fictional booking review receipt",
    });
    await expect(
      saved.getByText("Fixed fictional training checklist", { exact: true }),
    ).toBeVisible();
    const savedDownload = page.waitForEvent("download");
    await saved
      .getByRole("button", {
        name: "Download fixed fictional attachment",
        exact: true,
      })
      .click();
    expect((await savedDownload).suggestedFilename()).toBe(
      "medisync-fictional-booking-note.txt",
    );

    const calendar = page.waitForEvent("download");
    await row
      .getByRole("button", { name: "Download calendar file", exact: true })
      .click();
    expect((await calendar).suggestedFilename()).toBe(
      "medisync-appointment.ics",
    );
  } finally {
    await ctx.close().catch(() => {});
  }
});
test("delegated fictional family review rechecks revoked consent and never reveals revoked family reference", async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  await login(page, "patient@demo.invalid");
  const ctx = await browser.newContext(),
    doc = await browser.newContext();
  let familyId: number | undefined, grantId: number | undefined;
  try {
    const doctor = await doc.newPage();
    await login(doctor, "doctor@demo.invalid");
    const [slotA, slotB] = await slotFixture(doctor, 2);
    const name = "Demo review family " + Date.now();
    const made = await page.request.post(base + "/api/v1/family", {
      headers,
      data: { name, relationship: "partner", ageBand: "adult" },
    });
    expect(made.ok()).toBeTruthy();
    familyId = Number((await made.json()).data.id);
    const grantPath =
      "/api/v1/demo-family-schedule/members/" + familyId + "/delegates";
    const grant = await page.request.post(base + grantPath, {
      headers,
      data: {
        delegateEmail: "verification_patient@demo.invalid",
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        confirmedTraining: true,
      },
    });
    expect(grant.ok()).toBeTruthy();
    grantId = Number((await grant.json()).data.id);
    const delegate = await ctx.newPage();
    await login(delegate, "verification_patient@demo.invalid");
    await nav(delegate, "Family profiles");
    const member = delegate.getByRole("article", {
      name: "Fictional family schedule " + familyId,
      exact: true,
    });
    await expect(
      member.getByText("Delegate (temporary)", { exact: true }),
    ).toBeVisible();
    await member
      .getByRole("button", {
        name: "Request fictional family slot",
        exact: true,
      })
      .click();
    const form = member.getByRole("form", {
      name: "Request fictional family slot",
    });
    const providers = form.getByRole("combobox", {
      name: "Training provider",
      exact: true,
    });
    const doctorOption = providers.getByRole("option", {
      name: /^Demo doctor ·/,
    });
    await expect(doctorOption).toHaveCount(1);
    await providers.selectOption((await doctorOption.getAttribute("value"))!);
    const select = form.getByRole("combobox", {
      name: "Available fictional slot",
      exact: true,
    });
    await select.selectOption(String(slotA));
    const panel = form.getByRole("region", {
      name: "Fictional booking review",
      exact: true,
    });
    await panel
      .getByLabel("Fictional attachment template", { exact: true })
      .selectOption("schedule_context");
    const first = await reviewed(delegate, panel);
    expect(first).toMatchObject({
      scope: "family",
      slotId: slotA,
      family: { id: familyId, name, access: "DELEGATE" },
      attachmentKind: "schedule_context",
    });
    await expect(
      panel.getByText(name + " · Temporary delegate", { exact: false }),
    ).toBeVisible();
    const booked = await confirm(delegate, panel, first.reviewId);
    expect(booked.status).toBe("PENDING");
    await expect(
      member.getByText("Requested by your demo account", { exact: false }),
    ).toBeVisible();
    const aid = Number(booked.appointmentId);
    // A review can be prepared but cannot create a reservation after the grant is revoked.
    await member
      .getByRole("button", {
        name: "Request fictional family slot",
        exact: true,
      })
      .click();
    const provider2 = form.getByRole("combobox", {
      name: "Training provider",
      exact: true,
    });
    const option = provider2.getByRole("option", { name: /^Demo doctor ·/ });
    await expect(option).toHaveCount(1);
    await provider2.selectOption((await option.getAttribute("value"))!);
    await select.selectOption(String(slotB));
    const second = await reviewed(delegate, panel);
    expect(second.slotId).toBe(slotB);
    const revoked = await page.request.patch(
      base + grantPath + "/" + grantId + "/revoke",
      { headers, data: {} },
    );
    expect(revoked.ok()).toBeTruthy();
    await panel
      .getByRole("checkbox", {
        name: /I confirm the exact reviewed fictional reservation/,
      })
      .check();
    const denied = delegate.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          root + "/" + second.reviewId + "/confirm" &&
        r.request().method() === "POST",
    );
    await panel
      .getByRole("button", {
        name: "Confirm reviewed fictional booking",
        exact: true,
      })
      .click();
    expect([404, 409]).toContain((await denied).status());
    await expect(panel.getByRole("alert")).toBeVisible();
    expect(
      (await page.request.get(base + root + "/appointments/" + aid)).status(),
    ).toBe(404);
    const redacted = await delegate.request.get(
      base + root + "/appointments/" + aid,
    );
    expect(redacted.ok()).toBeTruthy();
    expect((await redacted.json()).data).toMatchObject({
      scope: "family",
      family: null,
      familyAccessRevoked: true,
    });
    await nav(delegate, "Appointments");
    const row = delegate.getByTestId("appointment-record-" + aid);
    await row
      .getByRole("button", { name: "View booking review receipt", exact: true })
      .click();
    const saved = row.getByRole("region", {
      name: "Saved fictional booking review receipt",
    });
    await expect(
      saved.getByText("Family reference no longer available", { exact: true }),
    ).toBeVisible();
    await expect(saved.getByText(name, { exact: false })).toHaveCount(0);
  } finally {
    if (familyId && grantId)
      await page.request
        .patch(
          base +
            "/api/v1/demo-family-schedule/members/" +
            familyId +
            "/delegates/" +
            grantId +
            "/revoke",
          { headers, data: {} },
        )
        .catch(() => {});
    await ctx.close().catch(() => {});
    await doc.close().catch(() => {});
  }
});

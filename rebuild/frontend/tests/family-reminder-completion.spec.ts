import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;
const headers = { Origin: new URL(base).origin };
const date = (offset = 0) =>
  new Date(Date.now() + 19800000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
test.setTimeout(120_000);
test.use({ trace: "off", screenshot: "off", video: "off" });
async function login(page: Page, email: string) {
  if (!password)
    throw Error("DEMO_PASSWORD required; synthetic fixtures only.");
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
test("fictional family scheduling consent authorizes limited delegate markers then revocation removes access", async ({
  page,
  browser,
}) => {
  await login(page, "patient@demo.invalid");
  const familyName = "Demo Family schedule " + Date.now();
  const created = await page.request.post(base + "/api/v1/family", {
    headers,
    data: { name: familyName, relationship: "partner", ageBand: "adult" },
  });
  expect(created.ok()).toBeTruthy();
  const id = (await created.json()).data.id;
  const context = await browser.newContext();
  let grantId: number | null = null;
  try {
    await page.goto(base + "/dashboard/family");
    const panel = page.getByRole("region", {
      name: "Family schedule and temporary access",
    });
    const member = panel.getByRole("article", {
      name: "Fictional family schedule " + id,
      exact: true,
    });
    await expect(
      member.getByRole("heading", { name: familyName, exact: true }),
    ).toBeVisible();
    await member
      .getByRole("button", { name: "Grant fictional schedule access" })
      .click();
    const grant = member.getByRole("form", {
      name: "Grant fictional schedule access",
    });
    await grant
      .getByLabel("Delegate synthetic email")
      .fill("verification_patient@demo.invalid");
    await grant.getByRole("checkbox").check();
    const granted = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/demo-family-schedule/members/" + id + "/delegates" &&
        r.request().method() === "POST",
    );
    await grant
      .getByRole("button", { name: "Confirm temporary access" })
      .click();
    const response = await granted;
    expect(response.ok()).toBeTruthy();
    grantId = (await response.json()).data.id;
    const delegate = await context.newPage();
    await login(delegate, "verification_patient@demo.invalid");
    await delegate.goto(base + "/dashboard/family");
    const delegated = delegate.getByRole("article", {
      name: "Fictional family schedule " + id,
      exact: true,
    });
    await expect(
      delegated.getByText("Delegate (temporary)", { exact: true }),
    ).toBeVisible();
    await expect(
      delegated.getByRole("button", {
        name: "Grant fictional schedule access",
      }),
    ).toHaveCount(0);
    await delegated
      .getByRole("button", { name: "Add fictional schedule marker" })
      .click();
    const form = delegated.getByRole("form", {
      name: "Create fictional family marker",
    });
    await form.getByLabel("Fictional marker type").selectOption("medicine");
    await form.getByLabel("Marker date (IST)").fill(date());
    await form.getByRole("checkbox").check();
    const markerCreated = delegate.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/demo-family-schedule/members/" + id + "/markers" &&
        r.request().method() === "POST",
    );
    await form.getByRole("button", { name: "Save fictional marker" }).click();
    const markerResponse = await markerCreated;
    expect(markerResponse.ok()).toBeTruthy();
    const markerId = (await markerResponse.json()).data.id;
    const marker = delegated.getByRole("group", {
      name: "Fictional family marker " + markerId,
      exact: true,
    });
    await marker
      .getByRole("button", { name: "Record fictional marker" })
      .click();
    await expect(marker.getByText("Recorded", { exact: true })).toBeVisible();
    await panel
      .getByRole("button", { name: "Refresh family schedules" })
      .click();
    const owned = member.getByRole("group", {
      name: "Fictional family marker " + markerId,
      exact: true,
    });
    await expect(owned.getByText("Recorded", { exact: true })).toBeVisible();
    const entry = member.getByRole("group", {
      name: "Fictional schedule grant " + grantId,
      exact: true,
    });
    await entry.getByRole("button", { name: "Revoke schedule access" }).click();
    await entry
      .getByRole("button", { name: "Confirm access revocation" })
      .click();
    await expect(entry).toContainText("Revoked");
    await delegate
      .getByRole("button", { name: "Refresh family schedules" })
      .click();
    await expect(delegated).toHaveCount(0);
    const denied = await delegate.request.post(
      base + "/api/v1/demo-family-schedule/members/" + id + "/markers",
      {
        headers,
        data: {
          kind: "medicine",
          plannedDate: date(),
          confirmedTraining: true,
        },
      },
    );
    expect(denied.ok()).toBeFalsy();
  } finally {
    if (grantId)
      await page.request
        .patch(
          base +
            "/api/v1/demo-family-schedule/members/" +
            id +
            "/delegates/" +
            grantId +
            "/revoke",
          { headers, data: {} },
        )
        .catch(() => {});
    await context.close().catch(() => {});
  }
});
test("owner reminder expiry metadata and disabled import from actual shared fictional draft", async ({
  page,
  browser,
}) => {
  await login(page, "patient@demo.invalid");
  const context = await browser.newContext();
  try {
    const doctor = await context.newPage();
    await login(doctor, "doctor@demo.invalid");
    const from = date(34),
      to = date(40),
      available = await doctor.request.get(
        base + `/api/v1/provider-calendar?from=${from}&to=${to}`,
      );
    expect(available.ok()).toBeTruthy();
    const existing = (await available.json()).data;
    let window: { startsAt: string; endsAt: string } | null = null;
    for (let n = 34; n <= 40 && !window; n++)
      for (let h = 8; h < 18 && !window; h++) {
        const d = date(n);
        if (existing.leaveDates.includes(d)) continue;
        const begin = Date.parse(
            d + "T" + String(h).padStart(2, "0") + ":15:00+05:30",
          ),
          end = begin + 20 * 60000;
        if (
          !existing.slots.some(
            (s: { enabled: boolean; startsAt: string; endsAt: string }) =>
              s.enabled &&
              Date.parse(s.startsAt) < end &&
              Date.parse(s.endsAt) > begin,
          )
        )
          window = {
            startsAt: new Date(begin).toISOString(),
            endsAt: new Date(end).toISOString(),
          };
      }
    if (!window) throw Error("No unreserved synthetic demo slot.");
    const slot = await doctor.request.post(base + "/api/v1/availability", {
      headers,
      data: window,
    });
    expect(slot.ok()).toBeTruthy();
    const booked = await page.request.post(base + "/api/v1/appointments", {
      headers,
      data: {
        slotId: String((await slot.json()).data.id),
        consultationType: "in_person",
        reason: "Fictional reminder import fixture " + Date.now(),
      },
    });
    expect(booked.ok()).toBeTruthy();
    const aid = (await booked.json()).data.id;
    for (const status of ["CONFIRMED", "CHECKED_IN", "IN_PROGRESS"]) {
      const r = await doctor.request.patch(
        base + "/api/v1/appointments/" + aid + "/status",
        { headers, data: { status } },
      );
      expect(r.ok()).toBeTruthy();
    }
    const label = "Demo reminder draft " + Date.now(),
      draftPath = "/api/v1/prescription-drafts/" + aid;
    const made = await doctor.request.post(base + draftPath, {
      headers,
      data: {
        label,
        demoItem: "Demo fictional item",
        instructions:
          "Demo educational workflow only; no actual medication or dosage.",
      },
    });
    expect(made.ok()).toBeTruthy();
    const draftId = (await made.json()).data.id;
    const shared = await doctor.request.patch(
      base + draftPath + "/" + draftId + "/share",
      { headers, data: { expectedRevision: 1 } },
    );
    expect(shared.ok()).toBeTruthy();
    await page.goto(base + "/dashboard/reminders");
    const panel = page.getByRole("region", {
      name: "Reminder history, expiry and fictional import",
    });
    const draft = panel.getByRole("article", {
      name: "Shared educational draft " + draftId,
      exact: true,
    });
    await expect(
      draft.getByRole("heading", { name: label, exact: true }),
    ).toBeVisible();
    const importForm = draft.getByRole("form", {
      name: "Import disabled fictional reminder",
    });
    await expect(
      importForm.getByRole("button", {
        name: "Import disabled training reminder",
      }),
    ).toBeDisabled();
    await importForm.getByRole("checkbox").check();
    const imported = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/demo-reminder-completion/import" &&
        r.request().method() === "POST",
    );
    await importForm
      .getByRole("button", { name: "Import disabled training reminder" })
      .click();
    const result = await imported;
    expect(result.ok()).toBeTruthy();
    const item = (await result.json()).data;
    expect(item.enabled).toBe(false);
    const row = panel.getByRole("article", {
      name: "Reminder expiry " + item.reminderId,
      exact: true,
    });
    await expect(row.getByText("Disabled", { exact: true })).toBeVisible();
    await row.getByLabel("Recorded expiry date").fill(date(-1));
    await row.getByRole("button", { name: "Save expiry metadata" }).click();
    await expect(
      row.getByText("Expiry metadata: Expired · " + date(-1), { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      row.getByText("Expiry metadata: Expired · " + date(-1), { exact: true }),
    ).toBeVisible();
    await expect(draft.getByText(/Already imported/)).toBeVisible();
    const completion = panel.getByRole("region", {
      name: "Recorded reminder adherence ratio",
    });
    await expect(
      completion.getByText("Eligible due events", { exact: true }),
    ).toBeVisible();
    const actual = await page.request.get(
      base + `/api/v1/reminders/adherence?from=${date(-6)}&to=${date()}`,
    );
    expect(actual.ok()).toBeTruthy();
    const summary = (await actual.json()).data.summary;
    await expect(
      completion.getByText(
        summary.adherencePercentage === null
          ? "Not available"
          : summary.adherencePercentage + "%",
        { exact: true },
      ),
    ).toBeVisible();
  } finally {
    await context.close().catch(() => {});
  }
});

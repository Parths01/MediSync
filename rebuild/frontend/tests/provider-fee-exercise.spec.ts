import { test, expect, type Page, type Request } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  headers = { Origin: new URL(base).origin },
  root = "/api/v1/demo-provider-fee-exercises";
const day = (n = 0) =>
  new Date(Date.now() + 19800000 + n * 86400000).toISOString().slice(0, 10);
const money = (paise: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
async function login(page: Page, email: string) {
  const password = process.env.DEMO_PASSWORD;
  if (!password)
    throw Error("DEMO_PASSWORD required for synthetic fee fixture");
  page.setDefaultTimeout(15000);
  await page.goto(base + "/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
}
async function read(page: Page, path: string) {
  const response = await page.request.get(base + path);
  expect(response.ok(), path).toBeTruthy();
  return (await response.json()).data;
}
test("actual reviewed provider amount records immutable fictional exercise and matches scoped calendar without payment claims", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  await login(page, "fee_browser_doctor@demo.invalid");
  const ctx = await browser.newContext();
  try {
    const range = "?from=" + day(-6) + "&to=" + day() + "&page=1&limit=25";
    const initial = await read(page, root + range);
    expect(initial.profile).toMatchObject({ revision: 1, feePaise: 12345 });
    const item = initial.items.find(
      (x: { canRecord: boolean; exercise: unknown }) =>
        x.canRecord && x.exercise === null,
    );
    expect(item).toBeTruthy();
    const aid = Number(item.appointmentId),
      amount = initial.profile.feePaise,
      revision = initial.profile.revision;
    expect(initial.summary.unattributedCompletedCount).toBeGreaterThan(0);
    await page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "Availability", exact: true })
      .click();
    const panel = page.getByRole("region", {
      name: "Provider fictional fee exercises",
      exact: true,
    });
    const row = panel.getByRole("article", {
      name: "Fictional fee exercise appointment " + aid,
      exact: true,
    });
    await expect(
      row.getByText("Unattributed (no estimate)", { exact: true }),
    ).toBeVisible();
    // Invalid client ranges must not issue a scoped API query or expose stale consent.
    const dates = panel.getByRole("form", {
      name: "Fictional fee exercise dates",
    });
    const from = dates.getByLabel("Fee exercise from (IST)", { exact: true });
    const to = dates.getByLabel("Fee exercise to (IST)", { exact: true });
    const show = dates.getByRole("button", {
      name: "Show fictional fee exercises",
      exact: true,
    });
    let invalidRequests = 0;
    const observeRange = (request: Request) => {
      if (
        request.method() === "GET" &&
        new URL(request.url()).pathname === root
      )
        invalidRequests++;
    };
    page.on("request", observeRange);
    for (const [a, b] of [
      [day(), day(-1)],
      [day(-31), day()],
      [day(-6), day(1)],
      ["", day()],
    ]) {
      await from.fill(a);
      await to.fill(b);
      await show.click();
      await expect(
        panel.getByRole("alert").filter({
          hasText:
            "Choose an inclusive date range of 1–31 days through today (IST).",
        }),
      ).toBeVisible();
    }
    await expect(from).toHaveAttribute("aria-invalid", "true");
    expect(invalidRequests).toBe(0);
    page.off("request", observeRange);
    await from.fill(day(-6));
    await to.fill(day());
    const validRange = page.waitForResponse((r) => {
      const url = new URL(r.url());
      return (
        url.pathname === root &&
        url.searchParams.get("from") === day(-6) &&
        url.searchParams.get("to") === day() &&
        r.request().method() === "GET"
      );
    });
    await show.click();
    expect((await validRange).ok()).toBeTruthy();
    await expect(panel.locator("#pfe-range-error")).toHaveCount(0);
    await expect(
      row.getByText("Unattributed (no estimate)", { exact: true }),
    ).toBeVisible();
    await row
      .getByRole("button", {
        name: "Review fictional fee attribution",
        exact: true,
      })
      .click();
    const review = row.getByRole("form", {
      name: "Confirm exact fictional fee attribution",
    });
    await expect(
      review.getByText(money(amount), { exact: true }),
    ).toBeVisible();
    await expect(
      review.getByText(String(revision), { exact: true }),
    ).toBeVisible();
    const save = review.getByRole("button", {
      name: "Record exact fictional fee",
      exact: true,
    });
    await expect(save).toBeDisabled();
    await review.getByRole("checkbox").check();
    await review
      .getByRole("button", { name: "Cancel review", exact: true })
      .click();
    await row
      .getByRole("button", {
        name: "Review fictional fee attribution",
        exact: true,
      })
      .click();
    await expect(save).toBeDisabled();
    await expect(review.getByRole("checkbox")).not.toBeChecked();
    await review.getByRole("checkbox").check();
    const pending = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === root + "/" + aid &&
        r.request().method() === "POST",
    );
    await save.click();
    const response = await pending;
    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON()).toEqual({
      expectedProfileRevision: revision,
      expectedFeePaise: amount,
      confirmedTraining: true,
    });
    const receipt = (await response.json()).data;
    expect(receipt).toMatchObject({
      appointmentId: aid,
      profileRevision: revision,
      feePaise: amount,
    });
    await expect(row.getByText("Recorded", { exact: true })).toBeVisible();
    await expect(
      row.getByRole("button", {
        name: "Review fictional fee attribution",
        exact: true,
      }),
    ).toHaveCount(0);
    const replay = await page.request.post(base + root + "/" + aid, {
      headers,
      data: {
        expectedProfileRevision: revision,
        expectedFeePaise: amount,
        confirmedTraining: true,
      },
    });
    expect(replay.status()).toBe(200);
    expect((await replay.json()).data).toEqual(receipt);
    const changed = await page.request.post(base + root + "/" + aid, {
      headers,
      data: {
        expectedProfileRevision: revision,
        expectedFeePaise: amount + 1,
        confirmedTraining: true,
      },
    });
    expect(changed.status()).toBe(409);
    await page.reload();
    await expect(row.getByText("Recorded", { exact: true })).toBeVisible();
    const fetched = await read(page, root + range);
    expect(fetched.summary).toEqual({
      trainingFeeTotalPaise: initial.summary.trainingFeeTotalPaise + amount,
      recordedCount: initial.summary.recordedCount + 1,
      unattributedCompletedCount:
        initial.summary.unattributedCompletedCount - 1,
    });
    expect(
      fetched.items.find(
        (x: { appointmentId: number }) => x.appointmentId === aid,
      ).exercise,
    ).toEqual({
      profileRevision: revision,
      feePaise: amount,
      recordedAt: receipt.recordedAt,
    });
    expect(JSON.stringify(fetched.items)).not.toContain("patientId");
    const appointmentDay = new Date(Date.parse(item.startsAt) + 19800000)
      .toISOString()
      .slice(0, 10);
    const calendar = page.locator("section.provider-training").filter({
      has: page.getByRole("heading", {
        name: "Provider training calendar and statistics",
        exact: true,
      }),
    });
    await calendar
      .getByLabel("Training calendar view", { exact: true })
      .selectOption("day");
    await calendar
      .getByLabel("Training calendar anchor date (IST)", { exact: true })
      .fill(appointmentDay);
    const query = page.waitForResponse((r) => {
      const u = new URL(r.url());
      return (
        u.pathname === "/api/v1/demo-provider-tools/calendar" &&
        u.searchParams.get("view") === "day" &&
        u.searchParams.get("date") === appointmentDay &&
        r.ok()
      );
    });
    await calendar
      .getByRole("button", { name: "Show training calendar", exact: true })
      .click();
    const actual = (await (await query).json()).data;
    const selected = await read(
      page,
      root + "?from=" + appointmentDay + "&to=" + appointmentDay,
    );
    expect(actual.stats).toMatchObject({
      illustrativeCompletedFeePaise: null,
      trainingFeeTotalPaise: selected.summary.trainingFeeTotalPaise,
      trainingFeeRecordedCount: selected.summary.recordedCount,
      unattributedCompletedCount: selected.summary.unattributedCompletedCount,
    });
    for (const [label, value] of [
      [
        "Recorded fictional fee exercise total",
        money(selected.summary.trainingFeeTotalPaise),
      ],
      [
        "Recorded fictional fee exercises",
        String(selected.summary.recordedCount),
      ],
      [
        "Unattributed completed exercises",
        String(selected.summary.unattributedCompletedCount),
      ],
      ["Actual payment attribution", "Unavailable (no real payment)"],
    ]) {
      await expect(
        calendar.getByText(label, { exact: true }).locator("..").locator("dd"),
      ).toHaveText(value);
    }
    const other = await ctx.newPage();
    await login(other, "doctor@demo.invalid");
    expect(
      (await read(other, root + range)).items.some(
        (x: { appointmentId: number }) => x.appointmentId === aid,
      ),
    ).toBe(false);
    expect(
      (
        await other.request.post(base + root + "/" + aid, {
          headers,
          data: {
            expectedProfileRevision: revision,
            expectedFeePaise: amount,
            confirmedTraining: true,
          },
        })
      ).status(),
    ).toBe(404);
    await other.getByRole("button", { name: "Sign out", exact: true }).click();
    await login(other, "patient@demo.invalid");
    expect((await other.request.get(base + root + range)).status()).toBe(403);
  } finally {
    await ctx.close().catch(() => {});
  }
});

test("provider fee and calendar labels switch across local languages without changing canonical date input", async ({
  page,
}) => {
  await login(page, "fee_browser_doctor@demo.invalid");
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name: "Availability", exact: true })
    .click();
  const selector = page.locator("#medisync-ui-language");
  const panel = page.locator(".pfe-panel");
  const from = panel.locator('input[name="from"]');
  await expect(from).toHaveValue(day(-6));
  try {
    for (const [language, heading, datesLabel, calendar] of [
      [
        "hi",
        "प्रदाता के काल्पनिक शुल्क अभ्यास",
        "काल्पनिक शुल्क अभ्यास तिथियाँ",
        "प्रदाता प्रशिक्षण कैलेंडर और आँकड़े",
      ],
      [
        "mr",
        "प्रदात्याचे काल्पनिक शुल्क सराव",
        "काल्पनिक शुल्क सराव तारखा",
        "प्रदाता प्रशिक्षण दिनदर्शिका आणि आकडेवारी",
      ],
      [
        "gu",
        "પ્રદાતાનાં કાલ્પનિક ફી અભ્યાસ",
        "કાલ્પનિક ફી અભ્યાસની તારીખો",
        "પ્રદાતા તાલીમ કૅલેન્ડર અને આંકડા",
      ],
    ]) {
      await expect(selector).toBeEnabled();
      await selector.selectOption(language);
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(
        panel.getByRole("heading", { name: heading, exact: true }),
      ).toBeVisible();
      await expect(panel.getByRole("form", { name: datesLabel })).toBeVisible();
      await expect(from).toHaveValue(day(-6));
      await expect(
        page.getByRole("heading", { name: calendar, exact: true }),
      ).toBeVisible();
    }
  } finally {
    await page.request.patch(base + "/api/v1/ui-preferences", {
      headers,
      data: { language: "en" },
    });
  }
});

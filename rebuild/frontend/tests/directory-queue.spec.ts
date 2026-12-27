import { test, expect, type Page, type APIResponse } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const headers = { Origin: new URL(base).origin };
async function data(response: APIResponse) {
  expect(response.ok()).toBeTruthy();
  return (await response.json()).data;
}
async function login(page: Page, role: string) {
  const password = process.env.DEMO_PASSWORD;
  if (!password)
    throw Error("DEMO_PASSWORD required for isolated synthetic fixture");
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
test("demo directory explanations reflect selected city and specialty rather than clinical recommendation", async ({
  page,
}) => {
  await page.goto(base + "/doctors");
  const provider = (
    await data(await page.request.get(base + "/api/v1/doctors"))
  ).find(
    (x: { isDemo: boolean; displayName: string }) =>
      x.isDemo && x.displayName === "Demo doctor",
  );
  expect(provider).toBeTruthy();
  await page
    .getByRole("combobox", { name: "Match specialty", exact: true })
    .selectOption(provider.specialty);
  await page
    .getByRole("combobox", { name: "Match city", exact: true })
    .selectOption(provider.city);
  const request = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/demo-directory-match" &&
      r.request().method() === "GET",
  );
  await page
    .getByRole("button", { name: "Show filter matches", exact: true })
    .click();
  const response = await request;
  expect(response.ok()).toBeTruthy();
  const result = (await response.json()).data;
  expect(result.criteria.specialty).toBe(provider.specialty);
  expect(result.criteria.city).toBe(provider.city);
  expect(
    result.matches.every(
      (m: { specialty: string; city: string }) =>
        m.specialty === provider.specialty && m.city === provider.city,
    ),
  ).toBeTruthy();
  const selected = result.matches.find(
    (m: { id: number }) => m.id === provider.id,
  );
  expect(selected).toBeTruthy();
  expect(selected.reasons.length).toBeGreaterThanOrEqual(2);
  const card = page.getByTestId("directory-match-" + provider.id);
  await expect(card).toContainText(provider.displayName);
  for (const reason of selected.reasons)
    await expect(card.getByText(reason, { exact: true })).toBeVisible();
  await expect(
    page.getByText(
      /No clinical recommendation, diagnosis or care suitability assessment/,
    ),
  ).toBeVisible();
});
test("own demo queue estimate uses actual earlier eligible entries and exposes no other patient identity", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const leadCtx = await browser.newContext(),
    doctorCtx = await browser.newContext();
  try {
    const lead = await leadCtx.newPage(),
      doctor = await doctorCtx.newPage();
    await login(lead, "verification_patient");
    await login(page, "patient");
    await login(doctor, "doctor");
    const provider = (
      await data(await page.request.get(base + "/api/v1/doctors"))
    ).find(
      (p: { displayName: string; isDemo: boolean }) =>
        p.isDemo && p.displayName === "Demo doctor",
    );
    expect(provider).toBeTruthy();
    // Create two isolated future slots on the exact same IST day using the
    // synthetic doctor's normal availability API. Avoid exhausting seeded slots.
    const day = new Date(Date.now() + 84 * 86400000 + 330 * 60000)
      .toISOString()
      .slice(0, 10);
    const slots = [];
    for (const hour of ["04:30", "05:30"]) {
      const startsAt = new Date(day + "T" + hour + ":00.000Z");
      const endsAt = new Date(startsAt.getTime() + 30 * 60000);
      slots.push(
        await data(
          await doctor.request.post(base + "/api/v1/availability", {
            headers,
            data: {
              startsAt: startsAt.toISOString(),
              endsAt: endsAt.toISOString(),
            },
          }),
        ),
      );
    }
    async function book(owner: Page, slotId: number) {
      const appointment = await data(
        await owner.request.post(base + "/api/v1/appointments", {
          headers,
          data: {
            slotId,
            consultationType: "in_person",
            reason: "Synthetic estimate exercise",
          },
        }),
      );
      await data(
        await doctor.request.patch(
          base + "/api/v1/appointments/" + appointment.id + "/status",
          { headers, data: { status: "CONFIRMED" } },
        ),
      );
      const queue = await data(
        await owner.request.post(base + "/api/v1/appointment-queue", {
          headers,
          data: { appointmentId: appointment.id },
        }),
      );
      return { appointment, queue };
    }
    const first = await book(lead, slots[0].id),
      second = await book(page, slots[1].id);
    await page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "Appointment queue", exact: true })
      .click();
    const row = page.getByTestId("training-estimate-" + second.queue.id);
    const own = await data(
      await page.request.get(base + "/api/v1/demo-queue-estimates"),
    );
    expect(
      own.some((item: { queueId: number }) => item.queueId === first.queue.id),
    ).toBe(false);
    const estimate = own.find(
      (item: { queueId: number }) => item.queueId === second.queue.id,
    );
    expect(estimate).toBeTruthy();
    expect(estimate.ahead).toBeGreaterThanOrEqual(1);
    expect(estimate.estimateMinutes).toBe(estimate.ahead * 10);
    expect(estimate.baselineMinutes).toBe(10);
    await expect(row).toContainText(
      estimate.estimateMinutes + " min estimated administrative wait",
    );
    expect(
      (
        await doctor.request.get(base + "/api/v1/demo-queue-estimates")
      ).status(),
    ).toBe(403);
    await data(
      await lead.request.patch(
        base + "/api/v1/appointment-queue/" + first.queue.id + "/status",
        { headers, data: { status: "CANCELLED" } },
      ),
    );
    await page
      .getByRole("button", { name: "Refresh training estimates", exact: true })
      .click();
    await expect(row).toContainText(
      estimate.estimateMinutes - 10 + " min estimated administrative wait",
    );
    await data(
      await page.request.patch(
        base + "/api/v1/appointment-queue/" + second.queue.id + "/status",
        { headers, data: { status: "CANCELLED" } },
      ),
    );
    await data(
      await lead.request.patch(
        base + "/api/v1/appointments/" + first.appointment.id + "/cancel",
        { headers },
      ),
    );
    await data(
      await page.request.patch(
        base + "/api/v1/appointments/" + second.appointment.id + "/cancel",
        { headers },
      ),
    );
    await page
      .getByRole("button", { name: "Refresh training estimates", exact: true })
      .click();
    await expect(row).toHaveCount(0);
  } finally {
    await leadCtx.close().catch(() => {});
    await doctorCtx.close().catch(() => {});
  }
});

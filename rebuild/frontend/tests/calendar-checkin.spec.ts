import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;
test.setTimeout(100_000);
test.use({
  trace: "off",
  screenshot: "off",
  video: "off",
  timezoneId: "Asia/Kolkata",
});
const dateIST = (offset: number) =>
  new Date(Date.now() + 19800000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
async function login(page: Page, role: "patient" | "doctor" | "receptionist") {
  if (!password) throw Error("DEMO_PASSWORD required; synthetic fixture only.");
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(role + "@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByText("Demo workspace. Do not enter real patient information."),
  ).toBeVisible();
}
test("synthetic slot calendar toggles real availability, and check-in controls respect timing and explicit confirmation", async ({
  page: doctor,
  browser,
}) => {
  await login(doctor, "doctor");
  const from = dateIST(15),
    to = dateIST(25);
  const existingResponse = await doctor.request.get(
    base + "/api/v1/provider-calendar?from=" + from + "&to=" + to,
  );
  expect(existingResponse.ok()).toBeTruthy();
  const existing = (await existingResponse.json()).data as {
    leaveDates: string[];
    slots: { startsAt: string; endsAt: string; enabled: boolean }[];
  };
  let selected: { date: string; startsAt: string; endsAt: string } | null =
    null;
  for (let offset = 15; offset <= 25 && !selected; offset++) {
    const date = dateIST(offset);
    if (existing.leaveDates.includes(date)) continue;
    for (let h = 8; h < 18 && !selected; h++) {
      const begin = new Date(
        date + "T" + String(h).padStart(2, "0") + ":15:00+05:30",
      ).getTime();
      const finish = begin + 20 * 60000;
      if (
        !existing.slots.some(
          (s) =>
            s.enabled &&
            Date.parse(s.startsAt) < finish &&
            Date.parse(s.endsAt) > begin,
        )
      )
        selected = {
          date,
          startsAt: new Date(begin).toISOString(),
          endsAt: new Date(finish).toISOString(),
        };
    }
  }
  if (!selected)
    throw Error(
      "Isolated synthetic provider has no unreserved slot fixture window.",
    );
  const slotResponse = await doctor.request.post(
    base + "/api/v1/availability",
    { data: { startsAt: selected.startsAt, endsAt: selected.endsAt } },
  );
  expect(slotResponse.ok()).toBeTruthy();
  const slotId = String((await slotResponse.json()).data.id);
  const patientContext = await browser.newContext();
  let patient: Page | null = null;
  let appointmentId: string | null = null;
  try {
    await doctor.goto(base + "/dashboard/availability");
    const calendar = doctor.getByRole("region", {
      name: "Availability calendar (IST)",
    });
    await expect(calendar).toBeVisible();
    await calendar
      .getByLabel("Calendar from", { exact: true })
      .fill(selected.date);
    await calendar
      .getByLabel("Calendar to", { exact: true })
      .fill(selected.date);
    await calendar
      .getByRole("button", { name: "View calendar", exact: true })
      .click();
    const slot = calendar.getByRole("article", {
      name: "Calendar slot " + slotId,
      exact: true,
    });
    await expect(slot.getByText("Enabled", { exact: true })).toBeVisible();
    await slot
      .getByRole("button", { name: "Disable slot", exact: true })
      .click();
    await expect(slot.getByText("Disabled", { exact: true })).toBeVisible();
    const check = await doctor.request.get(
      base +
        "/api/v1/provider-calendar?from=" +
        selected.date +
        "&to=" +
        selected.date,
    );
    expect(check.ok()).toBeTruthy();
    expect(
      (await check.json()).data.slots.find(
        (row: { id: number }) => String(row.id) === slotId,
      ).enabled,
    ).toBe(false);
    await slot
      .getByRole("button", { name: "Enable slot", exact: true })
      .click();
    await expect(slot.getByText("Enabled", { exact: true })).toBeVisible();

    patient = await patientContext.newPage();
    await login(patient, "patient");
    const reason = "Synthetic future check-in gate " + Date.now();
    const booked = await patient.request.post(base + "/api/v1/appointments", {
      data: { slotId, consultationType: "in_person", reason },
    });
    expect(booked.ok()).toBeTruthy();
    appointmentId = String((await booked.json()).data.id);
    const confirmation = await doctor.request.patch(
      base + "/api/v1/appointments/" + appointmentId + "/status",
      { data: { status: "CONFIRMED" } },
    );
    expect(confirmation.ok()).toBeTruthy();
    await doctor.goto(base + "/dashboard/appointments");
    const staff = doctor.getByRole("region", {
      name: "Redeem demo check-in code",
    });
    await expect(staff).toBeVisible();
    const redeem = staff.getByRole("button", {
      name: "Redeem check-in code",
      exact: true,
    });
    const code = staff.getByLabel("Opaque check-in code", { exact: true });
    await expect(redeem).toBeDisabled();
    // Deliberately malformed, non-secret synthetic string; no real token is exposed in browser artifacts.
    await code.fill("Z".repeat(43));
    await expect(redeem).toBeDisabled();
    await staff
      .getByRole("checkbox", {
        name: /I confirm this is a synthetic demo check-in/,
      })
      .check();
    const rejected = doctor.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/demo-checkin/consume") &&
        r.request().method() === "POST",
    );
    await redeem.click();
    expect((await rejected).ok()).toBeFalsy();
    await expect(staff.getByRole("alert")).toContainText(
      "Check-in code was not accepted",
    );
    await expect(code).toHaveValue("");

    await patient.goto(base + "/dashboard/appointments");
    const owner = patient.getByRole("group", {
      name: "Demo check-in appointment " + appointmentId,
      exact: true,
    });
    await expect(
      owner.getByText("Check-in is outside the eligible time window.", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      owner.getByRole("button", {
        name: "Generate private check-in code",
        exact: true,
      }),
    ).toBeDisabled();
    await expect(owner.getByRole("checkbox")).toBeDisabled();
    const appointmentStatus = await patient.request.get(
      base + "/api/v1/appointments",
    );
    expect(appointmentStatus.ok()).toBeTruthy();
    expect(
      (await appointmentStatus.json()).data.find(
        (row: { id: number }) => String(row.id) === appointmentId,
      ).status,
    ).toBe("CONFIRMED");
    // Live same-day issuance, replay, revocation and cross-actor authorization are covered by isolated backend integration tests;
    // this browser test intentionally generates no valid token (no traces, screenshots, or secret logs).
    await doctor.goto(base + "/dashboard/availability");
    const reservedCalendar = doctor.getByRole("region", {
      name: "Availability calendar (IST)",
    });
    await reservedCalendar
      .getByLabel("Calendar from", { exact: true })
      .fill(selected.date);
    await reservedCalendar
      .getByLabel("Calendar to", { exact: true })
      .fill(selected.date);
    await reservedCalendar
      .getByRole("button", { name: "View calendar", exact: true })
      .click();
    const reserved = reservedCalendar.getByRole("article", {
      name: "Calendar slot " + slotId,
      exact: true,
    });
    await expect(
      reserved.getByText("Confirmed appointment", { exact: true }),
    ).toBeVisible();
    await expect(
      reserved.getByRole("button", { name: "Disable slot", exact: true }),
    ).toHaveCount(0);
    await doctor.setViewportSize({ width: 390, height: 844 });
    await doctor.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    expect(
      await doctor.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(391);
  } finally {
    if (patient && appointmentId) {
      await patient.request
        .patch(base + "/api/v1/appointments/" + appointmentId + "/cancel")
        .catch(() => {});
    }
    await doctor.request
      .patch(base + "/api/v1/provider-calendar/slots/" + slotId, {
        data: { enabled: false },
      })
      .catch(() => {});
    await patientContext.close();
  }
});

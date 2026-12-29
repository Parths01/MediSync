import { test, expect } from "@playwright/test";
const base = process.env.SCHED_TEST_URL;
const doctorEmail = process.env.SCHED_TEST_DOCTOR_EMAIL;
const patientEmail = process.env.SCHED_TEST_PATIENT_EMAIL;
const adminEmail = process.env.SCHED_TEST_ADMIN_EMAIL;
const password = process.env.SCHED_TEST_PASSWORD;
test.skip(
  !base || !doctorEmail || !patientEmail || !adminEmail || !password,
  "Requires isolated verified scheduling fixtures.",
);
test.setTimeout(150_000);

test("restricted HTTPS scheduling coordinates approved listing, slots, booking, reschedule and cancellation", async ({
  browser,
}) => {
  if (!base || !doctorEmail || !patientEmail || !adminEmail || !password)
    throw Error("Missing isolated scheduling test configuration.");
  const target = new URL(base);
  expect(target.protocol).toBe("https:");
  const ignoreHTTPSErrors =
    ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) &&
    process.env.SCHED_TEST_IGNORE_TLS === "1";
  const contexts = await Promise.all([
    browser.newContext({ ignoreHTTPSErrors, timezoneId: "UTC" }),
    browser.newContext({ ignoreHTTPSErrors, timezoneId: "UTC" }),
    browser.newContext({ ignoreHTTPSErrors, timezoneId: "UTC" }),
    browser.newContext({ ignoreHTTPSErrors, timezoneId: "UTC" }),
  ]);
  try {
    const [doctor, patient, admin, guest] = await Promise.all(
      contexts.map((ctx) => ctx.newPage()),
    );
    async function login(page: typeof doctor, email: string) {
      await page.goto(base! + "/login");
      await expect(
        page.getByRole("heading", { name: "Sign in", exact: true }),
      ).toBeVisible({ timeout: 15_000 });
      await page.getByLabel("Email address", { exact: true }).fill(email);
      await page
        .getByLabel("Password", { exact: true })
        .evaluate((el, value) => {
          (el as HTMLInputElement).value = value;
        }, password!);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      if (email === patientEmail || email === adminEmail) {
        await expect(
          page.getByTestId(
            email === patientEmail ? "patient-overview" : "admin-overview",
          ),
        ).toBeVisible({ timeout: 15_000 });
        await page
          .getByRole("navigation", { name: "Account portal navigation" })
          .getByRole("button", { name: "Account security", exact: true })
          .click();
      }
      await expect(
        page.getByRole("heading", { name: "Account security", exact: true }),
      ).toBeVisible({ timeout: 15_000 });
      await page
        .getByRole("navigation", { name: "Account portal navigation" })
        .getByRole("button", {
          name: email === patientEmail ? "Find providers" : "Scheduling",
          exact: true,
        })
        .click();
      await expect(
        page.getByRole("heading", {
          name: "Appointment scheduling",
          exact: true,
        }),
      ).toBeVisible();
    }
    async function nav(page: typeof doctor, name: string) {
      await page
        .getByRole("navigation", { name: "Scheduling navigation" })
        .getByRole("button", { name, exact: true })
        .click();
    }
    await login(doctor, doctorEmail);
    await nav(doctor, "My listing and slots");
    const listingName = "Scheduling Fixture " + Date.now();
    await doctor
      .getByLabel("Public listing name", { exact: true })
      .fill(listingName);
    await doctor.getByLabel("City", { exact: true }).fill("Pune");
    const createProvider = doctor.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/scheduling/me/provider") &&
        r.request().method() === "POST",
    );
    await doctor
      .getByRole("button", { name: "Submit listing for review" })
      .click();
    const create = await createProvider;
    expect(create.status()).toBe(201);
    const listingId = (await create.json()).data.id;
    await expect(doctor.getByText("Pending", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await guest.goto(base + "/login");
    await expect(
      guest.getByRole("heading", { name: "Approved public listings" }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      guest.getByRole("heading", { name: listingName, exact: true }),
    ).toHaveCount(0);
    await login(admin, adminEmail);
    await nav(admin, "Listing review and audit");
    const listing = admin.getByTestId("listing-" + listingId);
    await expect(
      listing.getByRole("heading", { name: listingName, exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await listing
      .getByRole("combobox", { name: "Review decision", exact: true })
      .selectOption("APPROVE");
    await listing
      .getByLabel("Opaque evidence reference", { exact: true })
      .fill("FIXTURE-REVIEW-001");
    await listing.getByLabel(/I performed the operator review/).check();
    await listing
      .getByRole("button", { name: "Record operator decision" })
      .click();
    await expect(
      listing.getByText("Pune · Approved", { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await doctor
      .getByRole("button", { name: "Refresh listing status" })
      .click();
    await expect(doctor.getByText("Approved", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    const start = Math.ceil((Date.now() + 5 * 86400000) / 1800000) * 1800000;
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const iso = new Date(start + i * 1800000).toISOString();
      await doctor
        .getByLabel("Start time (local)", { exact: true })
        .fill(iso.slice(0, 16));
      const request = doctor.waitForResponse(
        (r) =>
          r.url().endsWith("/api/v1/scheduling/me/slots") &&
          r.request().method() === "POST",
      );
      await doctor
        .getByRole("button", { name: "Add appointment slot" })
        .click();
      const response = await request;
      expect(response.status()).toBe(201);
      const id = (await response.json()).data.id;
      ids.push(id);
      await expect(
        doctor.getByTestId("slot-" + id).getByText("Enabled", { exact: true }),
      ).toBeVisible({ timeout: 15_000 });
    }
    await guest.reload();
    const publicListing = guest.locator(".scheduling-provider").filter({
      has: guest.getByRole("heading", { name: listingName, exact: true }),
    });
    await expect(publicListing).toBeVisible({ timeout: 15_000 });
    await publicListing
      .getByRole("button", { name: "View appointment times" })
      .click();
    await expect(
      publicListing.locator(".scheduling-times-list").getByRole("listitem"),
    ).toHaveCount(2, { timeout: 15_000 });
    await expect(
      publicListing.getByRole("button", {
        name: "Book selected appointment time",
      }),
    ).toHaveCount(0);
    await login(patient, patientEmail);
    await expect(
      patient.getByRole("button", { name: "My listing and slots" }),
    ).toHaveCount(0);
    await expect(
      patient.getByRole("button", { name: "Listing review and audit" }),
    ).toHaveCount(0);
    const patientListing = patient.locator(".scheduling-provider").filter({
      has: patient.getByRole("heading", { name: listingName, exact: true }),
    });
    await patientListing
      .getByRole("button", { name: "View appointment times" })
      .click();
    await expect(patientListing.getByRole("radio")).toHaveCount(2, {
      timeout: 15_000,
    });
    await patientListing.getByRole("radio").first().check();
    const book = patient.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/scheduling/me/bookings") &&
        r.request().method() === "POST",
    );
    await patientListing
      .getByRole("button", { name: "Book selected appointment time" })
      .click();
    const booked = await book;
    expect(booked.status()).toBe(201);
    const bookingId = (await booked.json()).data.id;
    await nav(patient, "My bookings");
    const booking = patient.getByTestId("booking-" + bookingId);
    await expect(booking.getByText("Booked", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await booking.getByRole("button", { name: "Reschedule booking" }).click();
    await expect(booking.getByRole("radio")).toHaveCount(1, {
      timeout: 15_000,
    });
    await booking.getByRole("radio").first().check();
    const move = patient.waitForResponse(
      (r) =>
        r
          .url()
          .endsWith(
            "/api/v1/scheduling/me/bookings/" + bookingId + "/reschedule",
          ) && r.request().method() === "PATCH",
    );
    await booking.getByRole("button", { name: "Confirm reschedule" }).click();
    const moved = await move;
    expect(moved.ok()).toBeTruthy();
    expect((await moved.json()).data.slotId === ids[1]).toBeTruthy();
    await expect(
      patient.getByText("Administrative booking rescheduled.", { exact: true }),
    ).toBeVisible();
    await listing
      .getByRole("combobox", { name: "Review decision", exact: true })
      .selectOption("SUSPEND");
    await listing
      .getByLabel("Opaque evidence reference", { exact: true })
      .fill("FIXTURE-SUSPEND-001");
    await listing.getByLabel(/I performed the operator review/).check();
    await listing
      .getByRole("button", { name: "Record operator decision" })
      .click();
    await expect(
      listing.getByText("Pune · Suspended", { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await nav(patient, "Provider directory");
    await nav(patient, "My bookings");
    await expect(
      booking.getByText(
        "Provider unavailable; contact operator. Reservation is not a guarantee of care.",
        { exact: true },
      ),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      booking.getByRole("button", { name: "Reschedule booking" }),
    ).toHaveCount(0);
    await expect(
      booking.getByRole("button", { name: "Cancel booking" }),
    ).toBeVisible();
    await nav(doctor, "My bookings");
    const providerBooking = doctor.getByTestId("booking-" + bookingId);
    await expect(
      providerBooking.getByText("Booked", { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    // Booking details expose no patient identity, only listing/time/status.
    await expect(providerBooking).not.toContainText(patientEmail);
    await providerBooking
      .getByRole("button", { name: "Cancel booking" })
      .click();
    await providerBooking
      .getByRole("button", { name: "Confirm cancellation" })
      .click();
    await expect(
      providerBooking.getByText("Cancelled", { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await nav(patient, "Provider directory");
    await nav(patient, "My bookings");
    await expect(booking.getByText("Cancelled", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await nav(doctor, "My listing and slots");
    const slotRow = doctor.getByTestId("slot-" + ids[1]);
    await slotRow.getByRole("button", { name: "Disable slot" }).click();
    await expect(slotRow.getByText("Disabled", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await nav(admin, "Provider directory");
    await nav(admin, "Listing review and audit");
    const totals = admin.getByRole("table", {
      name: "Scheduling action totals",
    });
    await expect(totals).toBeVisible({ timeout: 15_000 });
    await expect(
      totals.getByRole("rowheader", { name: "BOOKING CREATED", exact: true }),
    ).toBeVisible();
    await expect(
      totals.getByRole("rowheader", {
        name: "BOOKING RESCHEDULED",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      totals.getByRole("rowheader", { name: "BOOKING CANCELLED", exact: true }),
    ).toBeVisible();
    await expect(
      admin.getByRole("link", { name: /clinical|payment|create an account/i }),
    ).toHaveCount(0);
  } finally {
    await Promise.all(contexts.map((ctx) => ctx.close().catch(() => {})));
  }
});

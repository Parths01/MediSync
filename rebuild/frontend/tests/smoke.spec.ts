import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
test.setTimeout(60_000);

const baseURL = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;
async function confirmReviewedBooking(page: Page): Promise<number> {
  const panel = page.getByRole("region", {
    name: "Fictional booking review",
    exact: true,
  });
  const preview = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/demo-booking-review/preview" &&
      r.request().method() === "POST",
  );
  await panel
    .getByRole("button", { name: "Review fictional booking", exact: true })
    .click();
  const reviewed = await preview;
  expect(reviewed.ok()).toBeTruthy();
  const review = (await reviewed.json()).data;
  expect(review.scope).toBe("self");
  await panel
    .getByRole("checkbox", {
      name: /I confirm the exact reviewed fictional reservation/,
    })
    .check();
  const confirmed = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname ===
        "/api/v1/demo-booking-review/" + review.reviewId + "/confirm" &&
      r.request().method() === "POST",
  );
  await panel
    .getByRole("button", {
      name: "Confirm reviewed fictional booking",
      exact: true,
    })
    .click();
  const response = await confirmed;
  expect(response.status()).toBe(201);
  return Number((await response.json()).data.appointmentId);
}

test("public home and directory adapt to mobile without overflow", async ({
  page,
}) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", (e) => runtimeErrors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(baseURL);
  const mainNav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(
    page.getByRole("heading", { name: /your health/i, level: 1 }),
  ).toBeVisible();
  mkdirSync("ci-previews", { recursive: true });
  await page.screenshot({ path: "ci-previews/landing.png", fullPage: true });
  await expect(
    mainNav.getByRole("link", { name: "Find doctors", exact: true }),
  ).toBeVisible();
  await mainNav
    .getByRole("link", { name: "Find doctors", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Find the right doctor." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Demo doctor", exact: true }),
  ).toBeVisible();
  await mainNav.getByRole("link", { name: "Hospitals", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Explore hospitals." }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(baseURL);
  await expect(
    page.getByRole("heading", { name: /your health/i, level: 1 }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await expect(
    mainNav.getByRole("link", { name: "Find doctors", exact: true }),
  ).toBeVisible();
  await mainNav
    .getByRole("link", { name: "Find doctors", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Find the right doctor." }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
  expect(runtimeErrors).toEqual([]);
});

test("seeded synthetic patient logs in, reads profile and saves personal note", async ({
  page,
}) => {
  if (!password)
    throw new Error(
      "DEMO_PASSWORD required for browser smoke; use synthetic fixture only.",
    );
  await page.goto(baseURL + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /hello, demo/i, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByText("Demo workspace. Do not enter real patient information."),
  ).toBeVisible();
  mkdirSync("ci-previews", { recursive: true });
  await page.screenshot({ path: "ci-previews/dashboard.png", fullPage: true });
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await nav.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your profile." }),
  ).toBeVisible();
  await expect(page.getByLabel("City", { exact: true })).toHaveValue(
    "Pune (demo)",
  );
  await nav.getByRole("link", { name: "Health notes", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your personal health notes." }),
  ).toBeVisible();
  const title = "Synthetic browser smoke " + Date.now();
  await page.getByLabel("Note title").fill(title);
  await page
    .getByLabel("Note content")
    .fill("Synthetic verification text, no real medical information.");
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await expect(page.getByText("Saved successfully.")).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await nav.getByRole("link", { name: "Health tracking", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Track your wellbeing." }),
  ).toBeVisible();
  await expect(page.getByLabel("Measurement (unit)")).toBeVisible();
  await nav
    .getByRole("link", { name: "Sharing permissions", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Manage sharing permissions." }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
  await page.getByRole("button", { name: "Open menu", exact: true }).click();
  await expect(nav).toBeVisible();
  await nav.getByRole("link", { name: "Notifications", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Notifications." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open menu", exact: true }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
});

test("synthetic patient creates administrative pharmacy, lab, insurance and onboarding requests", async ({
  page,
}) => {
  if (!password)
    throw new Error("DEMO_PASSWORD required for synthetic browser smoke.");
  await page.goto(baseURL + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /hello, demo/i, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Workspace summary" }),
  ).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await nav
    .getByRole("link", { name: "Pharmacy requests", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Pharmacy requests." }),
  ).toBeVisible();
  const pharmacy = page.getByRole("combobox", {
    name: "Pharmacy",
    exact: true,
  });
  await expect(pharmacy.locator("option").nth(1)).toBeAttached();
  await pharmacy.selectOption({ index: 1 });
  const medicine = page.getByRole("combobox", {
    name: "Nonprescription item",
    exact: true,
  });
  await expect(medicine.locator("option").nth(1)).toBeAttached();
  await medicine.selectOption({ index: 1 });
  await page.getByLabel("Quantity").fill("1");
  await page.getByRole("button", { name: "Save request", exact: true }).click();
  await expect(
    page.getByText(
      "Request saved. This is not a confirmed purchase, appointment or payment.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByText("Requested", { exact: true }).first(),
  ).toBeVisible();
  await nav.getByRole("link", { name: "Lab requests", exact: true }).click();
  const laboratory = page.getByRole("combobox", {
    name: "Laboratory",
    exact: true,
  });
  await expect(laboratory.locator("option").nth(1)).toBeAttached();
  await laboratory.selectOption({ index: 1 });
  const labTest = page.getByRole("combobox", { name: "Test", exact: true });
  await expect(labTest.locator("option").nth(1)).toBeAttached();
  await labTest.selectOption({ index: 1 });
  await page
    .getByLabel("Requested date", { exact: true })
    .fill(new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Save request", exact: true }).click();
  await expect(
    page.getByText(
      "Request saved. This is not a confirmed purchase, appointment or payment.",
      { exact: true },
    ),
  ).toBeVisible();
  await nav
    .getByRole("link", { name: "Insurance requests", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Insurer name", exact: true })
    .selectOption({ label: "Demo Assurance" });
  await page
    .getByLabel("Synthetic policy reference")
    .fill("DEMO-" + Date.now());
  await page
    .getByLabel("Request description")
    .fill("Synthetic coordination request. Not a real policy.");
  await page.getByRole("button", { name: "Save request", exact: true }).click();
  await expect(
    page.getByText("Synthetic request saved. No claim was submitted.", {
      exact: true,
    }),
  ).toBeVisible();
  await nav
    .getByRole("link", { name: "Organization application", exact: true })
    .click();
  const organization = "Demo browser organization " + Date.now();
  await page.getByLabel("Organization name").fill(organization);
  await page.getByLabel("City", { exact: true }).fill("Pune (demo)");
  await page
    .getByLabel("Document note (metadata only)")
    .fill("Synthetic demo documentation only.");
  await page
    .getByRole("button", { name: "Submit application for review" })
    .click();
  await expect(
    page.getByText(
      "Application recorded for review. No role or professional verification was granted.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByText(organization, { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
});

test("synthetic family, temporary passport, private export and hospital intake", async ({
  page,
}) => {
  if (!password)
    throw new Error("DEMO_PASSWORD required for synthetic browser smoke.");
  await page.goto(baseURL + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /hello, demo/i, level: 1 }),
  ).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await nav.getByRole("link", { name: "Family profiles", exact: true }).click();
  const family = "Demo family " + Date.now();
  await page.getByLabel("Fictional name").fill(family);
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(
    page.getByText("Synthetic profile saved.", { exact: true }),
  ).toBeVisible();
  let row = page.locator(".record-row").filter({ hasText: family });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Fictional name").fill(family + " updated");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  row = page.locator(".record-row").filter({ hasText: family + " updated" });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Remove", exact: true }).click();
  await row
    .getByRole("button", { name: "Confirm removal", exact: true })
    .click();
  await expect(
    page.getByText("Synthetic profile removed.", { exact: true }),
  ).toBeVisible();
  await nav.getByRole("link", { name: "Health passport", exact: true }).click();
  const label = "Demo passport " + Date.now();
  await page.getByLabel("Fictional label").fill(label);
  await page
    .getByRole("button", { name: "Create sharing link", exact: true })
    .click();
  const shareLink = page.getByLabel("Private share link", { exact: true });
  await expect(shareLink).toBeVisible();
  await expect(
    page.getByAltText("QR code for the temporary demonstration link"),
  ).toBeVisible();
  const sharedUrl = await shareLink.inputValue();
  expect(new URL(sharedUrl).pathname).toBe("/passport/shared");
  expect(new URL(sharedUrl).search).toBe("");
  expect(new URL(sharedUrl).hash.length).toBeGreaterThan(20);
  const shared = await page.context().newPage();
  await shared.goto(sharedUrl);
  await expect(
    shared.getByRole("heading", { name: label, exact: true }),
  ).toBeVisible();
  expect(new URL(shared.url()).hash).toBe("");
  await page
    .locator(".record-row")
    .filter({ hasText: label })
    .getByRole("button", { name: "Revoke link", exact: true })
    .click();
  await expect(
    page.getByText("Sharing link revoked.", { exact: true }),
  ).toBeVisible();
  await shared.goto(sharedUrl);
  await expect(shared.getByRole("alert")).toContainText("expired, was revoked");
  await shared.close();
  await nav
    .getByRole("link", { name: "Account and data", exact: true })
    .click();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download my data", exact: true })
    .click();
  const exported = await download;
  expect(exported.suggestedFilename()).toMatch(
    /^medisync-account-export-.*\.json$/,
  );
  // Deactivation is deliberately not submitted against the shared seeded account.
  await page
    .getByRole("button", { name: "Review deactivation", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Deactivate account", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Keep account", exact: true }).click();
  await nav.getByRole("link", { name: "Hospital intake", exact: true }).click();
  const hospital = page.getByRole("combobox", {
    name: "Hospital",
    exact: true,
  });
  // Choose a real seeded demo hospital with an available bed, rather than the
  // first directory option (another fixture can add a hospital with no beds).
  const hospitalsResponse = await page.request.get(
    baseURL + "/api/v1/hospitals",
  );
  expect(hospitalsResponse.ok()).toBeTruthy();
  const hospitals = (await hospitalsResponse.json()).data as {
    id: number;
    name: string;
    isDemo: boolean;
  }[];
  const demoHospital = hospitals.find(
    (h) => h.isDemo && h.name === "Demo City Hospital",
  );
  expect(demoHospital, "Seeded demo hospital is present").toBeTruthy();
  const bedsResponse = await page.request.get(
    baseURL + "/api/v1/hospital-beds?hospitalId=" + demoHospital!.id,
  );
  expect(bedsResponse.ok()).toBeTruthy();
  const beds = (await bedsResponse.json()).data as {
    id: number;
    status: string;
  }[];
  const availableBed = beds.find((b) => b.status === "AVAILABLE");
  expect(
    availableBed,
    "Seeded hospital has an available training bed",
  ).toBeTruthy();
  await expect(
    hospital.locator('option[value="' + demoHospital!.id + '"]'),
  ).toBeAttached({ timeout: 15000 });
  await hospital.selectOption(String(demoHospital!.id));
  const bed = page.getByRole("combobox", {
    name: "Available demo bed",
    exact: true,
  });
  await expect(
    bed.locator('option[value="' + availableBed!.id + '"]'),
  ).toBeAttached({ timeout: 15000 });
  await bed.selectOption(String(availableBed!.id));
  await page
    .getByLabel("Requested date", { exact: true })
    .fill(new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
  const requestNote = "Synthetic intake request " + Date.now();
  await page.getByLabel("Fictional request note").fill(requestNote);
  await page
    .getByRole("button", { name: "Submit demo request", exact: true })
    .click();
  await expect(
    page.getByText(
      "Demo intake request saved. No clinical admission or actual bed reservation was made.",
      { exact: true },
    ),
  ).toBeVisible();
  await page
    .locator(".record-row")
    .filter({ hasText: requestNote })
    .getByRole("button", { name: "Cancel request", exact: true })
    .click();
  await expect(
    page.getByText("Synthetic intake status updated.", { exact: true }),
  ).toBeVisible();
});

test("synthetic appointment reschedules with the same provider and can be cancelled", async ({
  page,
}) => {
  if (!password)
    throw new Error("DEMO_PASSWORD required for synthetic browser smoke.");
  await page.goto(baseURL + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /hello, demo/i, level: 1 }),
  ).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await nav.getByRole("link", { name: "Find doctors", exact: true }).click();
  const doctor = page.locator(".doctor-card").filter({
    has: page.getByRole("heading", { name: "Demo doctor", exact: true }),
  });
  await doctor
    .getByRole("button", { name: "View available times", exact: true })
    .click();
  const slots = page.locator('input[name="slot"]');
  await expect(slots.first()).toBeVisible();
  await slots.first().check();
  const reviewedAppointmentId = await confirmReviewedBooking(page);
  await expect(
    page.getByText(
      "Appointment request saved. Check your appointments for its current status.",
      { exact: true },
    ),
  ).toBeVisible();
  await nav.getByRole("link", { name: "Appointments", exact: true }).click();
  const appointment = page.getByTestId(
    "appointment-record-" + reviewedAppointmentId,
  );
  await expect(appointment).toBeVisible();
  await appointment
    .getByRole("button", { name: "Reschedule", exact: true })
    .click();
  const picker = appointment.getByRole("combobox", {
    name: "New date and time",
    exact: true,
  });
  await expect(picker.locator("option").nth(1)).toBeAttached();
  await picker.selectOption({ index: 1 });
  await appointment
    .getByRole("button", { name: "Save new time", exact: true })
    .click();
  await expect(
    page.getByText("Appointment rescheduled. Check the current status.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(appointment.getByText("Pending", { exact: true })).toBeVisible();
  await appointment
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await appointment
    .getByRole("button", { name: "Confirm cancel", exact: true })
    .click();
  await expect(
    appointment.getByText("Cancelled", { exact: true }),
  ).toBeVisible();
});

test("synthetic personal text attachment and explicitly shared support conversation", async ({
  page,
  browser,
}) => {
  if (!password) throw new Error("DEMO_PASSWORD required for synthetic smoke.");
  await page.goto(baseURL + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await nav.getByRole("link", { name: "Health notes", exact: true }).click();
  const stamp = Date.now();
  const note = "Synthetic attachment host " + stamp;
  await page.getByLabel("Note title").fill(note);
  await page
    .getByLabel("Note content")
    .fill("Synthetic personal note used exclusively for browser verification.");
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  const row = page.locator(".record-row").filter({ hasText: note });
  await row.getByRole("link", { name: "Demo text attachments" }).click();
  const filename = "Demo-browser-" + stamp + ".txt";
  await page.getByLabel("Demo text filename").fill(filename);
  await page
    .getByLabel("Synthetic text")
    .fill("This is a synthetic plain-text educational fixture.");
  await page
    .getByRole("button", { name: "Save demo attachment", exact: true })
    .click();
  const attachment = page.locator(".record-row").filter({ hasText: filename });
  await expect(attachment).toBeVisible();
  const download = page.waitForEvent("download");
  await attachment.getByRole("button", { name: "Download text" }).click();
  expect((await download).suggestedFilename()).toBe(filename);
  await nav.getByRole("link", { name: "Support", exact: true }).click();
  const subject = "Demo support browser " + stamp;
  await page.getByLabel("Subject", { exact: true }).fill(subject);
  await page
    .getByLabel("Message", { exact: true })
    .fill("Synthetic account support request.");
  await page
    .getByRole("checkbox", { name: /share this synthetic inquiry/i })
    .check();
  await page
    .getByRole("button", { name: "Create support request", exact: true })
    .click();
  const ticket = page.locator(".record-row").filter({ hasText: subject });
  await expect(
    ticket.getByText("Shared with demo support", { exact: false }),
  ).toBeVisible();
  await ticket
    .getByRole("link", { name: "Open conversation", exact: true })
    .click();
  const ownerMessage = "Demo owner message " + stamp;
  await page.getByLabel("New message").fill(ownerMessage);
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByText(ownerMessage, { exact: true })).toBeVisible();
  const worker = await browser.newContext();
  try {
    const p = await worker.newPage();
    await p.goto(baseURL + "/login");
    await p.getByLabel("Email address").fill("support_executive@demo.invalid");
    await p.getByLabel("Password", { exact: true }).fill(password);
    await p.getByRole("button", { name: "Sign in", exact: true }).click();
    await p
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "Support demo queue", exact: true })
      .click();
    const queued = p.locator(".record-row").filter({ hasText: subject });
    await queued
      .getByRole("button", { name: "Claim ticket", exact: true })
      .click();
    await queued
      .getByRole("button", { name: "Mark in progress", exact: true })
      .click();
    await expect(
      queued.getByText("In progress", { exact: true }),
    ).toBeVisible();
    await queued
      .getByRole("link", { name: "Review conversation", exact: true })
      .click();
    await expect(p.getByText(ownerMessage, { exact: true })).toBeVisible();
    const reply = "Demo support reply " + stamp;
    await p.getByLabel("New message").fill(reply);
    await p.getByRole("button", { name: "Send message", exact: true }).click();
    await expect(p.getByText(reply, { exact: true })).toBeVisible();
    await p.getByRole("link", { name: "Back to support", exact: true }).click();
    await queued
      .getByRole("button", { name: "Mark resolved", exact: true })
      .click();
    await expect(queued.getByText("Resolved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText(reply, { exact: true })).toBeVisible();
    await expect(
      page.getByText("Messages are read-only for the current status.", {
        exact: true,
      }),
    ).toBeVisible();
    await page
      .getByRole("link", { name: "Back to support", exact: true })
      .click();
    await ticket
      .getByRole("button", { name: "Revoke demo support access", exact: true })
      .click();
    await expect(
      ticket.getByText("Owner only", { exact: false }),
    ).toBeVisible();
    await p.reload();
    await expect(
      p.locator(".record-row").filter({ hasText: subject }),
    ).toHaveCount(0);
  } finally {
    await worker.close();
  }
});

test("synthetic appointment participant messages and explicitly shared doctor drafts", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  page.setDefaultTimeout(15_000);
  if (!password) throw new Error("DEMO_PASSWORD required for synthetic smoke.");
  const stamp = Date.now(),
    patientMessage = "Demo administrative message " + stamp,
    title = "Demo shared note " + stamp,
    label = "Demo shared draft " + stamp;
  let reviewedAppointmentId = 0;
  await test.step("Patient books synthetic appointment and sends an authorized administrative message", async () => {
    await page.goto(baseURL + "/login");
    await page.getByLabel("Email address").fill("patient@demo.invalid");
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const nav = page.getByRole("navigation", { name: "Workspace navigation" });
    await expect(nav).toBeVisible();
    await nav.getByRole("link", { name: "Find doctors", exact: true }).click();
    const doctor = page.locator(".doctor-card").filter({
      has: page.getByRole("heading", { name: "Demo doctor", exact: true }),
    });
    await doctor
      .getByRole("button", { name: "View available times", exact: true })
      .click();
    await expect(page.locator('input[name="slot"]').first()).toBeVisible({
      timeout: 15_000,
    });
    await page.locator('input[name="slot"]').first().check();
    reviewedAppointmentId = await confirmReviewedBooking(page);
    await expect(
      page.getByText(
        "Appointment request saved. Check your appointments for its current status.",
        { exact: true },
      ),
    ).toBeVisible({ timeout: 15_000 });
    await nav.getByRole("link", { name: "Appointments", exact: true }).click();
    const request = page.getByTestId(
      "appointment-record-" + reviewedAppointmentId,
    );
    await expect(request.getByText("Pending", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await request
      .getByRole("link", { name: "Demo consultation workspace", exact: true })
      .click();
    await expect(
      page.getByRole("heading", {
        name: "Demo consultation workspace.",
        exact: true,
      }),
    ).toBeVisible({ timeout: 15_000 });
    await page.getByLabel("New message").fill(patientMessage);
    await page
      .getByRole("button", { name: "Send message", exact: true })
      .click();
    await expect(page.getByText(patientMessage, { exact: true })).toBeVisible({
      timeout: 15_000,
    });
  });
  const context = await browser.newContext();
  let p: Awaited<ReturnType<typeof context.newPage>> | undefined;
  try {
    p = await context.newPage();
    p.setDefaultTimeout(15_000);
    const doctorPage = p;
    await test.step("Doctor signs into separate account and progresses the scheduled demo appointment", async () => {
      await doctorPage.goto(baseURL + "/login");
      await doctorPage.getByLabel("Email address").fill("doctor@demo.invalid");
      await doctorPage.getByLabel("Password", { exact: true }).fill(password);
      await doctorPage
        .getByRole("button", { name: "Sign in", exact: true })
        .click();
      const nav = doctorPage.getByRole("navigation", {
        name: "Workspace navigation",
      });
      await expect(nav).toBeVisible({ timeout: 15_000 });
      await nav
        .getByRole("link", { name: "Appointments", exact: true })
        .click();
      const row = doctorPage.getByTestId(
        "appointment-record-" + reviewedAppointmentId,
      );
      await expect(row.getByText("Pending", { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await row.getByRole("button", { name: "Confirm", exact: true }).click();
      await expect(row.getByText("Confirmed", { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await row.getByRole("button", { name: "Check in", exact: true }).click();
      await expect(row.getByText("Checked in", { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await row
        .getByRole("button", { name: "Start consultation", exact: true })
        .click();
      await expect(row.getByText("In progress", { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await row
        .getByRole("link", { name: "Demo consultation workspace", exact: true })
        .click();
      await expect(
        doctorPage.getByText(patientMessage, { exact: true }),
      ).toBeVisible({ timeout: 15_000 });
    });
    await test.step("Doctor saves and explicitly shares synthetic consultation note", async () => {
      const note = doctorPage.locator("section.panel").filter({
        has: doctorPage.getByRole("heading", {
          name: "Demo consultation notes",
          exact: true,
        }),
      });
      await expect(note).toHaveCount(1);
      await expect(note.getByLabel("Fictional title")).toBeVisible({
        timeout: 15_000,
      });
      await note.getByLabel("Fictional title").fill(title);
      await note
        .getByLabel("Synthetic summary")
        .fill(
          "Synthetic note demonstrating draft sharing; no medical information.",
        );
      await note
        .getByRole("button", { name: "Save demo draft", exact: true })
        .click();
      await expect(
        note.getByText("Synthetic draft saved; not yet shared.", {
          exact: true,
        }),
      ).toBeVisible({ timeout: 15_000 });
      const draft = note.locator(".record-row").filter({ hasText: title });
      await expect(draft.getByText("Draft", { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await draft
        .getByRole("button", { name: "Share demo draft", exact: true })
        .click();
      await expect(draft.getByText("Shared", { exact: true })).toBeVisible({
        timeout: 15_000,
      });
    });
    await test.step("Doctor saves and explicitly shares synthetic prescription draft", async () => {
      const prescription = doctorPage.locator("section.panel").filter({
        has: doctorPage.getByRole("heading", {
          name: "Demo prescription drafts",
          exact: true,
        }),
      });
      await expect(prescription).toHaveCount(1);
      await expect(prescription.getByLabel("Fictional label")).toBeVisible({
        timeout: 15_000,
      });
      await prescription.getByLabel("Fictional label").fill(label);
      await prescription
        .getByLabel("Demo item", { exact: true })
        .fill("Demo fictional item");
      await prescription
        .getByLabel("Synthetic instruction text")
        .fill("Demo educational draft; no actual medication or dosage.");
      await prescription
        .getByRole("button", { name: "Save demo draft", exact: true })
        .click();
      await expect(
        prescription.getByText("Synthetic draft saved; not yet shared.", {
          exact: true,
        }),
      ).toBeVisible({ timeout: 15_000 });
      const draft = prescription
        .locator(".record-row")
        .filter({ hasText: label });
      await expect(draft.getByText("Draft", { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await draft
        .getByRole("button", { name: "Share demo draft", exact: true })
        .click();
      await expect(draft.getByText("Shared", { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        prescription.getByText(
          "Demo draft shared with the authorized recipient. No clinical decision or order was issued.",
          { exact: true },
        ),
      ).toBeVisible();
    });
    await test.step("Patient reloads and can read both explicitly shared synthetic drafts", async () => {
      await page.reload();
      await expect(page.getByText(title, { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText(label, { exact: true })).toBeVisible({
        timeout: 15_000,
      });
    });
  } catch (error) {
    // Preserve the first useful failure; diagnostics are synthetic alerts only.
    const doctorAlerts =
      (await p
        ?.getByRole("alert")
        .allTextContents()
        .catch(() => [])) || [];
    const patientAlerts = await page
      .getByRole("alert")
      .allTextContents()
      .catch(() => []);
    console.error("Synthetic consultation smoke UI alerts:", {
      doctorAlerts,
      patientAlerts,
    });
    throw error;
  } finally {
    // Closing a context after a timed-out fixture should never hide the first failure.
    await context.close().catch(() => {});
  }
});

test("synthetic lab request reviewed by scoped technician and shared report", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(15_000);
  if (!password) throw new Error("DEMO_PASSWORD required for synthetic smoke.");
  const date = new Date(Date.now() + 37 * 86400000 + 19800000)
    .toISOString()
    .slice(0, 10);
  const title = "Demo lab report " + Date.now();
  let requestId = "";
  await test.step("Owner books the scoped seeded synthetic laboratory and verifies request receipt", async () => {
    await page.goto(baseURL + "/login");
    await page.getByLabel("Email address").fill("patient@demo.invalid");
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "Lab requests", exact: true })
      .click();
    const labs = await page.request.get(baseURL + "/api/v1/laboratories");
    expect(labs.ok()).toBeTruthy();
    const seeded = (await labs.json()).data.find(
      (l: { name: string; isDemo: boolean }) =>
        l.name === "Demo Testing Laboratory" && l.isDemo,
    );
    expect(seeded).toBeTruthy();
    const lab = page.getByRole("combobox", { name: "Laboratory", exact: true });
    await expect(
      lab.locator("option").filter({ hasText: "Demo Testing Laboratory" }),
    ).toHaveCount(1);
    await lab.selectOption(String(seeded.id));
    const item = page.getByRole("combobox", { name: "Test", exact: true });
    await expect(item.locator("option").nth(1)).toBeAttached();
    await item.selectOption({ index: 1 });
    await page.getByLabel("Requested date", { exact: true }).fill(date);
    const response = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/lab-bookings" &&
        r.request().method() === "POST",
      { timeout: 15000 },
    );
    await page
      .getByRole("button", { name: "Save request", exact: true })
      .click();
    const created = await response;
    expect(created.ok()).toBeTruthy();
    requestId = String((await created.json()).data.id);
    expect(requestId).toMatch(/^[1-9][0-9]*$/);
    await expect(
      page.getByText(
        "Request saved. This is not a confirmed purchase, appointment or payment.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page.getByTestId("care-request-" + requestId)).toContainText(
      date,
    );
  });
  const context = await browser.newContext();
  let tech: Awaited<ReturnType<typeof context.newPage>> | undefined;
  try {
    tech = await context.newPage();
    tech.setDefaultTimeout(15_000);
    tech.setDefaultNavigationTimeout(15_000);
    const worker = tech;
    await test.step("Scoped technician sees the exact issued request and reviews it", async () => {
      await worker.goto(baseURL + "/login");
      await worker
        .getByLabel("Email address")
        .fill("lab_technician@demo.invalid");
      await worker.getByLabel("Password", { exact: true }).fill(password);
      await worker
        .getByRole("button", { name: "Sign in", exact: true })
        .click();
      await worker
        .getByRole("navigation", { name: "Workspace navigation" })
        .getByRole("link", { name: "Lab requests", exact: true })
        .click();
      const row = worker.getByTestId("care-request-" + requestId);
      await expect(row).toContainText(date);
      await expect(row.getByText("Requested", { exact: true })).toBeVisible();
      const reviewed = worker.waitForResponse(
        (r) =>
          new URL(r.url()).pathname ===
            "/api/v1/lab-bookings/" + requestId + "/status" &&
          r.request().method() === "PATCH",
        { timeout: 15_000 },
      );
      await row
        .getByRole("button", { name: "Mark reviewed", exact: true })
        .click();
      expect((await reviewed).ok()).toBeTruthy();
      await expect(row.getByText("Reviewed", { exact: true })).toBeVisible();
      await row
        .getByRole("link", { name: "Demo report workspace", exact: true })
        .click();
    });
    await test.step("Technician saves a fictional report and explicitly shares the issued draft", async () => {
      await worker.getByLabel("Fictional title").fill(title);
      await worker
        .getByLabel("Synthetic summary")
        .fill(
          "Synthetic educational report summary; no actual laboratory result.",
        );
      const drafted = worker.waitForResponse(
        (r) =>
          new URL(r.url()).pathname ===
            "/api/v1/lab-bookings/" + requestId + "/report" &&
          r.request().method() === "POST",
        { timeout: 15_000 },
      );
      await worker
        .getByRole("button", { name: "Save demo draft", exact: true })
        .click();
      const draftResponse = await drafted;
      expect(draftResponse.ok()).toBeTruthy();
      const reportId = String((await draftResponse.json()).data.id);
      const draft = worker.locator(".record-row").filter({ hasText: title });
      await expect(draft.getByText("Draft", { exact: true })).toBeVisible();
      const shared = worker.waitForResponse(
        (r) =>
          new URL(r.url()).pathname ===
            "/api/v1/lab-bookings/" +
              requestId +
              "/report/" +
              reportId +
              "/share" && r.request().method() === "PATCH",
        { timeout: 15_000 },
      );
      await draft
        .getByRole("button", { name: "Share demo draft", exact: true })
        .click();
      expect((await shared).ok()).toBeTruthy();
      await expect(draft.getByText("Shared", { exact: true })).toBeVisible();
      await expect(
        worker.getByText(
          "Demo draft shared with the authorized recipient. No clinical decision or order was issued.",
          { exact: true },
        ),
      ).toBeVisible();
    });
    await test.step("Owner sees the shared report through the exact original request", async () => {
      await page.reload();
      const row = page.getByTestId("care-request-" + requestId);
      await expect(row.getByText("Reviewed", { exact: true })).toBeVisible();
      await row
        .getByRole("link", { name: "Demo report workspace", exact: true })
        .click();
      await expect(page.getByText(title, { exact: true })).toBeVisible();
    });
  } catch (error) {
    console.error("Synthetic lab report smoke UI alerts:", {
      owner: await page
        .getByRole("alert")
        .allTextContents()
        .catch(() => []),
      technician: await tech
        ?.getByRole("alert")
        .allTextContents()
        .catch(() => []),
    });
    throw error;
  } finally {
    await context.close().catch(() => {});
  }
});

test("demo administrator drafts, edits, publishes and archives original platform help", async ({
  page,
  browser,
}) => {
  if (!password) throw new Error("DEMO_PASSWORD required for synthetic smoke.");
  await page.goto(baseURL + "/login");
  await page.getByLabel("Email address").fill("super_admin@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name: "Help article editor", exact: true })
    .click();
  const title = "Demo platform navigation " + Date.now(),
    summary = "Synthetic help guide for platform navigation.",
    body =
      "Open your workspace by signing in. Choose an available dashboard feature. This is only platform help.";
  await page.getByLabel("Article title").fill(title);
  await page.getByLabel("Summary", { exact: true }).fill(summary);
  await page.getByLabel("Plain text article").fill(body);
  await page
    .getByRole("combobox", { name: "Article category", exact: true })
    .selectOption("platform_help");
  await page
    .getByRole("button", { name: "Save article draft", exact: true })
    .click();
  const row = page.locator(".record-row").filter({ hasText: title });
  await expect(row.getByText("Draft", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: "Edit draft", exact: true }).click();
  const updated = body + " Use the sidebar to open the next supported section.";
  await page.getByLabel("Plain text article").fill(updated);
  await page
    .getByRole("button", { name: "Save article draft", exact: true })
    .click();
  await row
    .getByLabel("I reviewed this exact platform-help draft", { exact: true })
    .check();
  await row
    .getByRole("button", { name: "Publish demo article", exact: true })
    .click();
  await expect(row.getByText("Published", { exact: true })).toBeVisible();
  const context = await browser.newContext();
  try {
    const publicPage = await context.newPage();
    await publicPage.goto(baseURL + "/help");
    const card = publicPage.locator(".article-card").filter({ hasText: title });
    await expect(card).toBeVisible();
    await card.getByRole("link", { name: "Read article", exact: true }).click();
    await expect(
      publicPage.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await expect(publicPage.getByText(updated, { exact: true })).toBeVisible();
    await row.getByRole("button", { name: "Archive", exact: true }).click();
    await expect(row.getByText("Archived", { exact: true })).toBeVisible();
    await publicPage.goto(baseURL + "/help");
    await expect(
      publicPage.locator(".article-card").filter({ hasText: title }),
    ).toHaveCount(0);
  } finally {
    await context.close().catch(() => {});
  }
});

test("synthetic completed appointment feedback is moderated, public, then withdrawn", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  if (!password) throw new Error("DEMO_PASSWORD required for synthetic smoke.");
  page.setDefaultTimeout(15_000);
  const stamp = Date.now(),
    comment =
      "Demo platform coordination feedback " +
      stamp +
      "; no real patient or clinical experience.";
  let reviewedAppointmentId = 0;
  await test.step("Patient requests an appointment to review only after completion", async () => {
    await page.goto(baseURL + "/login");
    await page.getByLabel("Email address").fill("patient@demo.invalid");
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const nav = page.getByRole("navigation", { name: "Workspace navigation" });
    await nav.getByRole("link", { name: "Find doctors", exact: true }).click();
    const doctor = page.locator(".doctor-card").filter({
      has: page.getByRole("heading", { name: "Demo doctor", exact: true }),
    });
    await doctor
      .getByRole("button", { name: "View available times", exact: true })
      .click();
    await page.locator('input[name="slot"]').first().check();
    reviewedAppointmentId = await confirmReviewedBooking(page);
    await expect(
      page.getByText(
        "Appointment request saved. Check your appointments for its current status.",
        { exact: true },
      ),
    ).toBeVisible();
    await nav.getByRole("link", { name: "Appointments", exact: true }).click();
    await expect(
      page.getByTestId("appointment-record-" + reviewedAppointmentId),
    ).toBeVisible();
  });
  const href = await page
    .getByTestId("appointment-record-" + reviewedAppointmentId)
    .getByRole("link", { name: "Demo consultation workspace", exact: true })
    .getAttribute("href");
  const appointmentId = href?.split("/").at(-2);
  expect(appointmentId).toMatch(/^\d+$/);
  const doctorContext = await browser.newContext();
  try {
    const doctor = await doctorContext.newPage();
    doctor.setDefaultTimeout(15_000);
    await test.step("Demo doctor completes appointment", async () => {
      await doctor.goto(baseURL + "/login");
      await doctor.getByLabel("Email address").fill("doctor@demo.invalid");
      await doctor.getByLabel("Password", { exact: true }).fill(password);
      await doctor
        .getByRole("button", { name: "Sign in", exact: true })
        .click();
      await doctor
        .getByRole("navigation", { name: "Workspace navigation" })
        .getByRole("link", { name: "Appointments", exact: true })
        .click();
      const row = doctor.getByTestId(
        "appointment-record-" + reviewedAppointmentId,
      );
      await row.getByRole("button", { name: "Confirm", exact: true }).click();
      await expect(row.getByText("Confirmed", { exact: true })).toBeVisible();
      await row.getByRole("button", { name: "Check in", exact: true }).click();
      await expect(row.getByText("Checked in", { exact: true })).toBeVisible();
      await row
        .getByRole("button", { name: "Start consultation", exact: true })
        .click();
      await expect(row.getByText("In progress", { exact: true })).toBeVisible();
      await row
        .getByRole("button", { name: "Mark completed", exact: true })
        .click();
      await expect(row.getByText("Completed", { exact: true })).toBeVisible();
    });
  } finally {
    await doctorContext.close().catch(() => {});
  }
  await test.step("Patient submits synthetic feedback for moderation", async () => {
    await page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "My demo reviews", exact: true })
      .click();
    await page
      .getByRole("combobox", {
        name: "Completed demo appointment",
        exact: true,
      })
      .selectOption(String(appointmentId));
    await page
      .getByRole("combobox", { name: "Rating", exact: true })
      .selectOption("4");
    await page.getByLabel("Synthetic comment").fill(comment);
    await page
      .getByRole("button", { name: "Submit for moderation", exact: true })
      .click();
    await expect(
      page
        .locator(".record-row")
        .filter({ hasText: comment })
        .getByText("Pending", { exact: true }),
    ).toBeVisible();
  });
  const adminContext = await browser.newContext();
  const publicContext = await browser.newContext();
  try {
    const admin = await adminContext.newPage(),
      publicPage = await publicContext.newPage();
    admin.setDefaultTimeout(15_000);
    publicPage.setDefaultTimeout(15_000);
    await test.step("Pending feedback is absent publicly until deliberate moderation", async () => {
      await publicPage.goto(baseURL + "/reviews");
      await expect(
        publicPage.getByRole("heading", { name: "Demo reviews.", exact: true }),
      ).toBeVisible();
      await expect(publicPage.getByText(comment, { exact: true })).toHaveCount(
        0,
      );
      await admin.goto(baseURL + "/login");
      await admin.getByLabel("Email address").fill("super_admin@demo.invalid");
      await admin.getByLabel("Password", { exact: true }).fill(password);
      await admin.getByRole("button", { name: "Sign in", exact: true }).click();
      await admin
        .getByRole("navigation", { name: "Workspace navigation" })
        .getByRole("link", { name: "Review moderation", exact: true })
        .click();
      const row = admin.locator(".record-row").filter({ hasText: comment });
      await row
        .getByRole("button", { name: "Publish demo review", exact: true })
        .click();
      await expect(row.getByText("Published", { exact: true })).toBeVisible();
      await publicPage.reload();
      await expect(
        publicPage.getByText(comment, { exact: true }),
      ).toBeVisible();
      await expect(publicPage.locator(".review-summary")).toContainText(
        "published demo review",
      );
    });
    await test.step("Owner withdraws published demo feedback, removing public listing", async () => {
      await page.reload();
      const review = page.locator(".record-row").filter({ hasText: comment });
      await review
        .getByRole("button", { name: "Withdraw review", exact: true })
        .click();
      await expect(
        review.getByText("Withdrawn", { exact: true }),
      ).toBeVisible();
      await publicPage.reload();
      await expect(publicPage.getByText(comment, { exact: true })).toHaveCount(
        0,
      );
    });
  } finally {
    await adminContext.close().catch(() => {});
    await publicContext.close().catch(() => {});
  }
});

test("emergency information is real 112 link only, training exercise is synthetic scoped review", async ({
  page,
  browser,
}) => {
  if (!password) throw new Error("DEMO_PASSWORD required for synthetic smoke.");
  await page.goto(baseURL + "/emergency");
  await expect(
    page.getByRole("heading", {
      name: "Call 112 in an emergency in India.",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Call 112 (India)", exact: true }),
  ).toHaveAttribute("href", "tel:112");
  await expect(
    page.getByRole("link", { name: /official ERSS information/i }),
  ).toHaveAttribute(
    "href",
    "https://www.mha.gov.in/emergency-response-support-system-erss/",
  );
  // Never click the emergency phone link; only inspect the actual href.
  await page.goto(baseURL + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name: "Emergency training", exact: true })
    .click();
  const organization = page.getByRole("combobox", {
    name: "Demo training organization",
    exact: true,
  });
  // Integration tests may add other synthetic organizations before the
  // seeded operator's organization in alphabetical order. The patient must
  // choose the actual seeded operator's membership, not the first option.
  await expect(
    organization.locator("option").filter({ hasText: "Demo Transit Agency" }),
  ).toBeAttached();
  await organization.selectOption({ label: "Demo Transit Agency" });
  await page
    .getByRole("combobox", { name: "Fixed practice scenario", exact: true })
    .selectOption("practice_checklist");
  const button = page.getByRole("button", {
    name: "Record training exercise",
    exact: true,
  });
  await expect(button).toBeDisabled();
  await page
    .getByRole("checkbox", { name: /I understand this is synthetic training/i })
    .check();
  const creation = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/emergency/exercises" &&
      r.request().method() === "POST",
  );
  await button.click();
  const created = await creation;
  expect(created.status()).toBe(201);
  const exerciseId = (await created.json()).data.id;
  expect(exerciseId).toBeTruthy();
  await expect(
    page.getByText(
      "Synthetic exercise recorded. No emergency service was contacted.",
      { exact: true },
    ),
  ).toBeVisible();
  const context = await browser.newContext();
  try {
    const operator = await context.newPage();
    await operator.goto(baseURL + "/login");
    await operator
      .getByLabel("Email address")
      .fill("ambulance_operator@demo.invalid");
    await operator.getByLabel("Password", { exact: true }).fill(password);
    await operator
      .getByRole("button", { name: "Sign in", exact: true })
      .click();
    await operator
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "Emergency training", exact: true })
      .click();
    const row = operator.getByTestId("emergency-exercise-" + exerciseId);
    await expect(
      row.getByText("Practice checklist", { exact: true }),
    ).toBeVisible();
    const review = operator.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/emergency/exercises/" + exerciseId + "/status" &&
        r.request().method() === "PATCH",
    );
    await row
      .getByRole("button", { name: "Mark training reviewed", exact: true })
      .click();
    expect((await review).status()).toBe(200);
    await expect(row.getByText("Reviewed", { exact: true })).toBeVisible();
    await page.reload();
    await expect(
      page
        .getByTestId("emergency-exercise-" + exerciseId)
        .getByText("Reviewed", { exact: true }),
    ).toBeVisible();
  } finally {
    await context.close().catch(() => {});
  }
});

test("own sessions revoke, sign-out everywhere and password change on an isolated synthetic account", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(15_000);
  const stamp = Date.now(),
    email = "security-browser-" + stamp + "@example.test",
    initialPassword = "SyntheticOnly-" + stamp + "-A!",
    newPassword = "SyntheticOnly-" + stamp + "-B!";
  await test.step("Register a fresh synthetic account without changing shared demo credentials", async () => {
    await page.goto(baseURL + "/register");
    await page.getByLabel("Full name").fill("Synthetic Security Browser");
    await page.getByLabel("Email address").fill(email);
    await page.locator('input[name="password"]').fill(initialPassword);
    await page
      .getByRole("button", { name: "Create patient account", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: /hello, synthetic/i, level: 1 }),
    ).toBeVisible({ timeout: 15_000 });
  });
  const other = await browser.newContext();
  try {
    const p = await other.newPage();
    p.setDefaultTimeout(15_000);
    const login = async (target: typeof p, pw: string) => {
      await target.goto(baseURL + "/login");
      await target.getByLabel("Email address").fill(email);
      await target.getByLabel("Password", { exact: true }).fill(pw);
      await target
        .getByRole("button", { name: "Sign in", exact: true })
        .click();
      await expect(
        target.getByRole("heading", { name: /hello, synthetic/i, level: 1 }),
      ).toBeVisible({ timeout: 15_000 });
    };
    const security = () =>
      page
        .getByRole("navigation", { name: "Workspace navigation" })
        .getByRole("link", { name: "Security and sessions", exact: true })
        .click();
    await test.step("Second session is visible and only the noncurrent session can be revoked", async () => {
      await login(p, initialPassword);
      await security();
      await expect(
        page.getByText("Current session", { exact: true }),
      ).toBeVisible();
      const revoke = page.getByRole("button", {
        name: /^Revoke session [0-9]+ on /,
      });
      await expect(revoke).toHaveCount(1);
      await revoke.click();
      await page
        .getByRole("button", { name: "Confirm revoke session", exact: true })
        .click();
      await expect(
        page.getByText(
          "Selected session revoked. That session can no longer access your account.",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        page.getByText("Session revoked", { exact: true }),
      ).toBeVisible();
      await p.reload();
      await expect(
        p.getByRole("heading", { name: "Welcome back", exact: true }),
      ).toBeVisible();
    });
    await test.step("Password-confirmed sign-out everywhere revokes all sessions", async () => {
      await login(p, initialPassword);
      await page
        .getByRole("button", {
          name: "Review all-session sign-out",
          exact: true,
        })
        .click();
      await page
        .getByLabel("Current password", { exact: true })
        .fill(initialPassword);
      const action = page.getByRole("button", {
        name: "Sign out everywhere",
        exact: true,
      });
      await expect(action).toBeDisabled();
      await page
        .getByRole("checkbox", {
          name: /I understand this signs out every session/i,
        })
        .check();
      await action.click();
      await expect(
        page.getByRole("heading", { name: "Welcome back", exact: true }),
      ).toBeVisible();
      await p.reload();
      await expect(
        p.getByRole("heading", { name: "Welcome back", exact: true }),
      ).toBeVisible();
    });
    await test.step("Change unique test password, then verify old password denied and new one works", async () => {
      await login(page, initialPassword);
      await security();
      await expect(
        page.getByText("All sessions signed out", { exact: true }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Review password change", exact: true })
        .click();
      await page
        .getByLabel("Current password", { exact: true })
        .fill(initialPassword);
      await page.locator('input[name="newPassword"]').fill(newPassword);
      await page
        .getByLabel("Repeat new password", { exact: true })
        .fill(newPassword);
      const action = page.getByRole("button", {
        name: "Change password and sign out",
        exact: true,
      });
      await expect(action).toBeDisabled();
      await page
        .getByRole("checkbox", { name: /I understand changing my password/i })
        .check();
      await action.click();
      await expect(
        page.getByRole("heading", { name: "Welcome back", exact: true }),
      ).toBeVisible();
      await page.getByLabel("Email address").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(initialPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page.getByRole("alert")).toContainText(
        /password|credentials/i,
      );
      await page.getByLabel("Password", { exact: true }).fill(newPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: /hello, synthetic/i, level: 1 }),
      ).toBeVisible();
      await security();
      await expect(
        page.getByText("Password changed", { exact: true }),
      ).toBeVisible();
    });
  } finally {
    await other.close().catch(() => {});
  }
});

test("saved synthetic providers, actual trend aggregation and keyboard navigation", async ({
  page,
}) => {
  test.setTimeout(90_000);
  if (!password) throw new Error("DEMO_PASSWORD required for synthetic smoke.");
  await page.goto(baseURL + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await nav.getByRole("link", { name: "Find doctors", exact: true }).click();
  const doctor = page.locator(".doctor-card").filter({
    has: page.getByRole("heading", { name: "Demo doctor", exact: true }),
  });
  const saveDoctor = doctor.getByRole("button", {
    name: "Save Demo doctor to saved providers",
    exact: true,
  });
  await saveDoctor.click();
  await expect(
    doctor.getByRole("button", {
      name: "Remove Demo doctor from saved providers",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await nav.getByRole("link", { name: "Saved providers", exact: true }).click();
  await expect(
    page.locator(".record-row").filter({ hasText: "Demo doctor" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Explore hospitals", exact: true })
    .click();
  const hospital = page.locator(".doctor-card").filter({
    has: page.getByRole("heading", {
      name: "Demo City Hospital",
      exact: true,
    }),
  });
  await hospital
    .getByRole("button", {
      name: "Save Demo City Hospital to saved providers",
      exact: true,
    })
    .click();
  await expect(
    hospital.getByRole("button", {
      name: "Remove Demo City Hospital from saved providers",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.goto(baseURL + "/dashboard/favorites");
  await expect(
    page.locator(".record-row").filter({ hasText: "Demo City Hospital" }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Remove Demo doctor from saved providers",
      exact: true,
    })
    .click();
  await expect(
    page.locator(".record-row").filter({ hasText: "Demo doctor" }),
  ).toHaveCount(0);
  await page
    .getByRole("button", {
      name: "Remove Demo City Hospital from saved providers",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", { name: "No saved providers", exact: true }),
  ).toBeVisible();
  await nav.getByRole("link", { name: "Health tracking", exact: true }).click();
  const day = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  for (const [value, time] of [
    ["123", "10:00"],
    ["321", "11:00"],
  ]) {
    await page.getByLabel("Measurement (unit)").selectOption("water");
    await page.getByLabel("Measured value in the listed unit").fill(value);
    await page.getByLabel("Measured at").fill(day + "T" + time);
    await page
      .getByRole("button", { name: "Save reading", exact: true })
      .click();
    await expect(
      page.getByText("Saved successfully.", { exact: true }),
    ).toBeVisible();
  }
  await nav.getByRole("link", { name: "Health trends", exact: true }).click();
  const responsePromise = page.waitForResponse(
    (r) =>
      r.request().method() === "GET" &&
      r.url().includes("/api/v1/health-tracking/trends?metric=water") &&
      r.status() === 200,
  );
  await page
    .getByRole("combobox", { name: "Trend measurement", exact: true })
    .selectOption("water");
  const result = await (await responsePromise).json();
  expect(result.data.source).toBe("patient_entered");
  const point = result.data.points.find(
    (p: { date: string }) => p.date === day,
  );
  expect(point).toBeTruthy();
  expect(point.count).toBeGreaterThanOrEqual(2);
  expect(point.min).toBeLessThanOrEqual(123);
  expect(point.max).toBeGreaterThanOrEqual(321);
  const table = page.getByRole("table", {
    name: "Actual patient-entered measurements by date",
  });
  await expect(table).toBeVisible();
  const row = table
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: day, exact: true }) });
  await expect(row).toContainText("mL");
  await expect(
    page.getByRole("img", {
      name: /Daily average and observed minimum and maximum for Water/i,
    }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Trend period", exact: true })
    .selectOption("30");
  await expect(table).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const toggle = page.getByRole("button", { name: "Open menu", exact: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
  const skip = page.getByRole("link", { name: "Skip to content", exact: true });
  await skip.focus();
  await skip.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
});

test("measure automated accessibility of public landing and synthetic dashboard", async ({
  page,
}) => {
  test.setTimeout(90_000);
  if (!password)
    throw new Error(
      "DEMO_PASSWORD required for synthetic accessibility audit.",
    );
  const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
  const report: Array<{
    page: string;
    passes: number;
    incomplete: number;
    violations: Array<{
      id: string;
      impact: string | null | undefined;
      description: string;
      help: string;
      helpUrl: string;
      nodes: Array<{ target: unknown; failureSummary: string | undefined }>;
    }>;
  }> = [];
  async function scan(name: string) {
    const result = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(result.passes.length).toBeGreaterThan(0);
    report.push({
      page: name,
      passes: result.passes.length,
      incomplete: result.incomplete.length,
      violations: result.violations.map((rule) => ({
        id: rule.id,
        impact: rule.impact,
        description: rule.description,
        help: rule.help,
        helpUrl: rule.helpUrl,
        nodes: rule.nodes.map((node) => ({
          target: node.target,
          failureSummary: node.failureSummary,
        })),
      })),
    });
    console.log("axe WCAG 2.0/2.1 A/AA result", name, {
      passes: result.passes.length,
      incomplete: result.incomplete.length,
      violations: result.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        count: v.nodes.length,
      })),
    });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(baseURL);
  await expect(
    page.getByRole("heading", { name: /your health/i, level: 1 }),
  ).toBeVisible();
  await scan("Public landing");
  await page.goto(baseURL + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /hello, demo/i, level: 1 }),
  ).toBeVisible();
  await scan("Synthetic patient dashboard");
  mkdirSync("ci-previews", { recursive: true });
  writeFileSync(
    "ci-previews/accessibility.json",
    JSON.stringify(
      {
        scope:
          "Automated checks only; this is not an accessibility certification. No rules or nodes excluded.",
        tags,
        pages: report,
      },
      null,
      2,
    ),
  );
  const highImpact = report.flatMap((entry) =>
    entry.violations
      .filter((rule) => rule.impact === "serious" || rule.impact === "critical")
      .map((rule) => ({ page: entry.page, id: rule.id, nodes: rule.nodes })),
  );
  expect(
    highImpact,
    "Measured serious or critical accessibility violations",
  ).toEqual([]);
});

test("demo coordination requests, notification preferences and redacted audit", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  if (!password)
    throw new Error("DEMO_PASSWORD required for synthetic coordination");
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(Date.now() + 37 * 86400000));
  async function login(p: typeof page, email: string) {
    await p.goto(baseURL + "/login");
    await p.getByLabel("Email address").fill(email);
    await p.getByLabel("Password", { exact: true }).fill(password!);
    await p.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      p.getByRole("navigation", { name: "Workspace navigation" }),
    ).toBeVisible({ timeout: 15_000 });
  }
  async function nav(p: typeof page, name: string) {
    await p
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name, exact: true })
      .click();
  }
  await login(page, "patient@demo.invalid");
  await nav(page, "Appointment waitlist");
  await expect(
    page.getByRole("heading", { name: "Appointment waitlist." }),
  ).toBeVisible();
  const provider = page.getByRole("combobox", {
    name: "Demo doctor",
    exact: true,
  });
  await expect(provider).toBeVisible({ timeout: 15_000 });
  const providerOption = provider.getByRole("option", {
    name: /^Demo doctor\s*·/i,
  });
  await expect(providerOption).toHaveCount(1, { timeout: 15_000 });
  await provider.selectOption((await providerOption.getAttribute("value"))!);
  await page.getByLabel("Preferred date (IST)").fill(date);
  const waitResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/appointment-waitlist") &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Request demo waitlist" }).click();
  const createdWait = await waitResponse;
  expect(createdWait.status()).toBe(201);
  const waitId = (await createdWait.json()).data.id;
  const waitrow = page.getByTestId("waitlist-record-" + waitId);
  await expect(waitrow).toContainText(date);
  await expect(waitrow.getByText("Waiting", { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await nav(page, "Find doctors");
  const doctor = page.locator(".doctor-card").filter({
    has: page.getByRole("heading", { name: "Demo doctor", exact: true }),
  });
  await doctor
    .getByRole("button", { name: "View available times", exact: true })
    .click();
  await expect(page.locator('input[name="slot"]').first()).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('input[name="slot"]').first().check();
  const reviewedAppointmentId = await confirmReviewedBooking(page);
  await expect(
    page.getByText(
      "Appointment request saved. Check your appointments for its current status.",
      { exact: true },
    ),
  ).toBeVisible({ timeout: 15_000 });
  const context = await browser.newContext();
  try {
    const doc = await context.newPage();
    await login(doc, "doctor@demo.invalid");
    await nav(doc, "Appointment waitlist");
    const dWait = doc.getByTestId("waitlist-record-" + waitId);
    await dWait.getByRole("button", { name: "Review request" }).click();
    await expect(dWait.getByText("Reviewed", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await nav(doc, "Appointments");
    const appt = doc.getByTestId("appointment-record-" + reviewedAppointmentId);
    await appt.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(appt.getByText("Confirmed", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await nav(page, "Appointments");
    const pAppt = page.getByTestId(
      "appointment-record-" + reviewedAppointmentId,
    );
    await expect(pAppt.getByText("Confirmed", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    const workspaceHref = await pAppt
      .getByRole("link", { name: "Demo consultation workspace" })
      .getAttribute("href");
    const apptId = workspaceHref?.split("/").at(-2);
    expect(apptId).toBeTruthy();
    await nav(page, "Appointment queue");
    const select = page.getByRole("combobox", {
      name: "Eligible appointment",
      exact: true,
    });
    await expect(select.locator('option[value="' + apptId + '"]')).toHaveCount(
      1,
      { timeout: 15_000 },
    );
    await select.selectOption(apptId!);
    const queueResponse = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/appointment-queue") &&
        r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Join demo queue" }).click();
    const createdQueue = await queueResponse;
    expect(createdQueue.status()).toBe(201);
    const queueId = (await createdQueue.json()).data.id;
    await expect(
      page.getByText("Training request saved.", { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await nav(doc, "Appointment queue");
    const queue = doc.getByTestId("queue-record-" + queueId);
    await expect(queue.getByText("Waiting", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await queue.getByRole("button", { name: "Mark called" }).click();
    await expect(queue.getByText("Called", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await queue
      .getByRole("button", { name: "Complete training queue" })
      .click();
    await expect(queue.getByText("Completed", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      doc.getByText("Training request status updated.", { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    // Patient is already viewing this route; another actor's changes require an
    // explicit refresh (no real-time clinical subscription is claimed).
    await page
      .getByRole("button", { name: "Refresh training requests" })
      .click();
    await expect(
      page
        .getByTestId("queue-record-" + queueId)
        .getByText("Completed", { exact: true }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await nav(page, "Appointments");
    await expect(pAppt.getByText("Confirmed", { exact: true })).toBeVisible();
    await nav(page, "Appointment waitlist");
    await expect(waitrow.getByText("Reviewed", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await waitrow.getByRole("button", { name: "Cancel request" }).click();
    await expect(waitrow.getByText("Cancelled", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
  } finally {
    await context.close().catch(() => {});
  }
  await nav(page, "Notifications");
  await page.getByLabel("Show unread only").check();
  await page
    .getByRole("combobox", { name: "Maximum updates", exact: true })
    .selectOption("50");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(
    page.getByText("Notification preferences saved.", { exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect(page.getByLabel("Show unread only")).toBeChecked({
    timeout: 15_000,
  });
  await expect(
    page.getByRole("combobox", { name: "Maximum updates", exact: true }),
  ).toHaveValue("50");
  await page.getByRole("button", { name: "Mark all read" }).click();
  await expect(
    page.getByText("All notifications marked read.", { exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByText("You’re all caught up", { exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Show unread only").uncheck();
  await page
    .getByRole("combobox", { name: "Maximum updates", exact: true })
    .selectOption("25");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(
    page.getByText("Notification preferences saved.", { exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  const adminContext = await browser.newContext();
  try {
    const admin = await adminContext.newPage();
    await login(admin, "super_admin@demo.invalid");
    await nav(admin, "Audit summary");
    await expect(
      admin.getByRole("heading", { name: "Redacted audit summary." }),
    ).toBeVisible();
    await admin
      .getByRole("combobox", { name: "Reporting period", exact: true })
      .selectOption("30");
    await expect(
      admin.getByRole("table", { name: "Daily aggregate counts" }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      admin.getByRole("table", { name: "Aggregated login event counts" }),
    ).toBeVisible();
    await expect(
      admin.getByText("patient@demo.invalid", { exact: true }),
    ).toHaveCount(0);
  } finally {
    await adminContext.close().catch(() => {});
  }
});

test("integration status and local payment practice remain nonclinical and role scoped", async ({
  page,
  browser,
}) => {
  test.setTimeout(75_000);
  if (!password)
    throw new Error(
      "DEMO_PASSWORD required for synthetic integration workflow",
    );
  async function login(p: typeof page, email: string) {
    await p.goto(baseURL + "/login");
    await p.getByLabel("Email address").fill(email);
    await p.getByLabel("Password", { exact: true }).fill(password!);
    await p.getByRole("button", { name: "Sign in", exact: true }).click();
    await p
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "Integration status", exact: true })
      .click();
    await expect(
      p.getByRole("heading", { name: "Integration demonstrations." }),
    ).toBeVisible();
  }
  await login(page, "patient@demo.invalid");
  await expect(
    page.getByText("Only a demo administrator can request a preview.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Request Gemini help preview" }),
  ).toHaveCount(0);
  const simulate = page.getByRole("button", { name: "Run payment simulation" });
  await expect(simulate).toBeDisabled();
  await page
    .getByLabel(/I understand this is a randomized local practice outcome/)
    .check();
  await expect(simulate).toBeEnabled();
  const responsePromise = page.waitForResponse(
    (r) =>
      r.url().includes("/api/v1/integrations/payments/demo") &&
      r.request().method() === "POST",
  );
  await simulate.click();
  const response = await responsePromise;
  expect(response.ok()).toBeTruthy();
  const row = (await response.json()).data;
  expect(row.simulationOnly).toBe(true);
  expect(row.amountPaise).toBe(10000);
  expect(row.currency).toBe("INR");
  expect(["SIMULATED_SUCCESS", "SIMULATED_DECLINED"]).toContain(row.status);
  await expect(
    page.getByText(
      /Simulated (successful|declined) outcome recorded — no money moved\./,
    ),
  ).toBeVisible({ timeout: 15_000 });
  const record = page.locator(".record-row").filter({ hasText: row.reference });
  await expect(record).toBeVisible({ timeout: 15_000 });
  await expect(record.getByText(/illustrative amount only/)).toBeVisible();
  await expect(simulate).toBeDisabled();
  await page.reload();
  await expect(record).toBeVisible({ timeout: 15_000 });
  const ctx = await browser.newContext();
  try {
    const admin = await ctx.newPage();
    let attemptedPreviews = 0;
    admin.on("request", (r) => {
      if (
        r.url().includes("/integrations/ai/help-preview") &&
        r.method() === "POST"
      )
        attemptedPreviews++;
    });
    await login(admin, "super_admin@demo.invalid");
    const request = admin.getByRole("button", {
      name: "Request Gemini help preview",
    });
    await expect(request).toBeDisabled();
    await expect(
      admin.getByLabel(/I authorize one external Gemini request/),
    ).toBeDisabled();
    await expect(
      admin.getByText(/No external request will be made unless the server/),
    ).toBeVisible();
    await expect(
      admin.getByRole("button", { name: "Run payment simulation" }),
    ).toHaveCount(0);
    await expect(admin.getByText(row.reference, { exact: true })).toHaveCount(
      0,
    );
    expect(attemptedPreviews).toBe(0);
  } finally {
    await ctx.close().catch(() => {});
  }
});

test("sandbox account actions are disabled by default and action fragment is removed", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (
      r.method() === "POST" &&
      (r.url().includes("/auth/email-verification") ||
        r.url().includes("/auth/password-recovery"))
    )
      requests.push(r.url());
  });
  await page.goto(baseURL + "/login");
  await page
    .getByRole("link", { name: "Recover demo account password" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Recover a demo password." }),
  ).toBeVisible();
  await expect(page.getByText(/Sandbox mail unavailable/)).toBeVisible({
    timeout: 15_000,
  });
  await page.getByLabel("Demo email address").fill("nobody@demo.invalid");
  await expect(
    page.getByRole("button", { name: "Request sandbox recovery link" }),
  ).toBeDisabled();
  const syntheticInvalidToken = "x".repeat(43);
  await page.goto(baseURL + "/reset-password#token=" + syntheticInvalidToken);
  await expect(
    page.getByRole("heading", { name: "Reset a demo password." }),
  ).toBeVisible();
  await expect(page.getByText(/Sandbox mail unavailable/)).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  await expect(page.locator("body")).not.toContainText(syntheticInvalidToken);
  await expect(page.locator("input[name=token]")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Reset demo password", exact: true }),
  ).toBeDisabled();
  await page.goto(baseURL + "/verify-email#token=" + syntheticInvalidToken);
  await expect(
    page.getByRole("heading", { name: "Verify a demo email." }),
  ).toBeVisible();
  await expect(page.getByText(/Sandbox mail unavailable/)).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  await expect(page.locator("body")).not.toContainText(syntheticInvalidToken);
  await expect(
    page.getByRole("button", { name: "Confirm demo email" }),
  ).toBeDisabled();
  expect(requests).toEqual([]);
});

test("appointment export is local and redacted; synthetic doctor leave records and cancels", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  if (!password) throw Error("DEMO_PASSWORD required");
  async function login(p: typeof page, email: string) {
    await p.goto(baseURL + "/login");
    await p.getByLabel("Email address").fill(email);
    await p.getByLabel("Password", { exact: true }).fill(password!);
    await p.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      p.getByRole("navigation", { name: "Workspace navigation" }),
    ).toBeVisible({ timeout: 15_000 });
  }
  await login(page, "patient@demo.invalid");
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await nav.getByRole("link", { name: "Find doctors", exact: true }).click();
  const doctor = page.locator(".doctor-card").filter({
    has: page.getByRole("heading", { name: "Demo doctor", exact: true }),
  });
  await doctor
    .getByRole("button", { name: "View available times", exact: true })
    .click();
  await expect(page.locator('input[name="slot"]').first()).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('input[name="slot"]').first().check();
  const reviewedAppointmentId = await confirmReviewedBooking(page);
  await expect(
    page.getByText(
      "Appointment request saved. Check your appointments for its current status.",
      { exact: true },
    ),
  ).toBeVisible({ timeout: 15_000 });
  await nav.getByRole("link", { name: "Appointments", exact: true }).click();
  const row = page.getByTestId("appointment-record-" + reviewedAppointmentId);
  const exportResponse = page.waitForResponse(
    (r) => r.url().endsWith("/calendar.ics") && r.request().method() === "GET",
  );
  const download = page.waitForEvent("download");
  await row.getByRole("button", { name: "Download calendar file" }).click();
  const response = await exportResponse;
  expect(response.ok()).toBeTruthy();
  expect((await download).suggestedFilename()).toBe("medisync-appointment.ics");
  const content = await response.text();
  expect(content).toMatch(/BEGIN:VCALENDAR/);
  expect(content).toMatch(/BEGIN:VEVENT/);
  const appointments = await page.request.get(baseURL + "/api/v1/appointments");
  expect(appointments.ok()).toBeTruthy();
  const booked = (await appointments.json()).data.find(
    (a: { id: number }) => Number(a.id) === reviewedAppointmentId,
  );
  expect(booked.reason).toBeTruthy();
  expect(content).not.toContain(booked.reason);
  expect(content).not.toContain("patient@demo.invalid");
  expect(content).not.toContain("Demo doctor");
  await expect(
    page.getByText(
      "Calendar file downloaded locally. Import it yourself; no calendar was synced.",
      { exact: true },
    ),
  ).toBeVisible();
  const ctx = await browser.newContext();
  try {
    const doc = await ctx.newPage();
    await login(doc, "doctor@demo.invalid");
    await doc
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "Provider leave", exact: true })
      .click();
    await expect(
      doc.getByRole("heading", { name: "Provider leave." }),
    ).toBeVisible();
    const format = (days: number) =>
      new Date(Date.now() + 5.5 * 3600000 + days * 86400000)
        .toISOString()
        .slice(0, 10);
    const start = format(83),
      end = format(84);
    await doc.getByLabel("Start date (IST)", { exact: true }).fill(start);
    await doc.getByLabel("End date (IST)", { exact: true }).fill(end);
    const created = doc.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/availability/leave") &&
        r.request().method() === "POST",
    );
    await doc.getByRole("button", { name: "Record demo leave" }).click();
    expect((await created).status()).toBe(201);
    const leave = doc
      .locator(".record-row")
      .filter({ hasText: start })
      .filter({ hasText: end });
    await expect(leave.getByText("Active", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await leave.getByRole("button", { name: "Cancel demo leave" }).click();
    await expect(leave.getByText("Cancelled", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
  } finally {
    await ctx.close().catch(() => {});
  }
});

test("dedicated synthetic account enrolls local MFA, uses one-time backups, and disables it", async ({
  page,
}) => {
  test.setTimeout(90_000);
  if (!password)
    throw new Error("DEMO_PASSWORD required for dedicated synthetic MFA test");
  // Test-only secrets stay in memory; never put enrollment or backup codes in assertion text, logs or screenshots.
  const { URI } = await import("otpauth");
  const user = "mfa_patient@demo.invalid";
  async function beginLogin() {
    await page.goto(baseURL + "/login");
    await page.getByLabel("Email address").fill(user);
    await page.getByLabel("Password", { exact: true }).fill(password!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  }
  async function mfa() {
    await page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "Security and sessions", exact: true })
      .click();
    await page
      .getByRole("link", { name: "Manage two-factor authentication" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Two-factor authentication." }),
    ).toBeVisible();
  }
  await beginLogin();
  await mfa();
  await expect(
    page.getByRole("heading", { name: "Two-factor not enabled" }),
  ).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Current password", { exact: true }).fill(password!);
  await page
    .getByLabel(/I want to start a private authenticator enrollment/)
    .check();
  const enrolled = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/auth/mfa/enroll") &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Start two-factor enrollment" })
    .click();
  const enrollment = await enrolled;
  expect(enrollment.ok()).toBeTruthy();
  const data = (await enrollment.json()).data;
  expect(Boolean(data.otpauthUri && data.expiresAt)).toBeTruthy();
  const totp = URI.parse(data.otpauthUri);
  await expect(
    page.getByRole("img", { name: "Private authenticator enrollment QR code" }),
  ).toBeVisible({ timeout: 15_000 });
  // Evaluate directly to keep the test secret out of locator-failure call logs.
  async function enterSecret(label: string, value: string) {
    const input = page.getByLabel(label, { exact: true });
    await expect(input).toBeVisible({ timeout: 15_000 });
    await input.evaluate((element, s) => {
      (element as HTMLInputElement).value = s;
      element.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
  }
  await enterSecret("Current authenticator code", totp.generate());
  const enabled = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/auth/mfa/enable") &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Enable two-factor authentication" })
    .click();
  const enableResponse = await enabled;
  expect(enableResponse.ok()).toBeTruthy();
  const codes: string[] = (await enableResponse.json()).data.backupCodes;
  expect(codes.length).toBeGreaterThanOrEqual(2);
  await expect(
    page.getByRole("heading", { name: "Save your one-time backup codes." }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page
      .getByRole("list", { name: "One-time backup codes" })
      .getByRole("listitem"),
  ).toHaveCount(codes.length);
  await expect(
    page.getByRole("button", { name: "Continue to sign in" }),
  ).toBeDisabled();
  await page.getByLabel(/I have securely saved these codes/).check();
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(
    page.getByRole("list", { name: "One-time backup codes" }),
  ).toHaveCount(0);
  await page.getByLabel("Email address").fill(user);
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByLabel("Two-factor code", { exact: true }),
  ).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/login");
  await enterSecret("Two-factor code", codes[0]);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await mfa();
  await expect(
    page.getByRole("heading", { name: "Two-factor enabled" }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByText(
      "Unused backup codes remaining: " + (codes.length - 1) + ".",
      { exact: true },
    ),
  ).toBeVisible();
  await page
    .getByLabel(/I understand disabling two-factor reduces account protection/)
    .check();
  await page.getByLabel("Current password", { exact: true }).fill(password!);
  await enterSecret("Authenticator or backup code", codes[1]);
  await page
    .getByRole("button", { name: "Disable two-factor and sign out" })
    .click();
  await expect(page.getByLabel("Email address")).toBeVisible({
    timeout: 15_000,
  });
  codes.fill("");
  await page.getByLabel("Email address").fill(user);
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByLabel("Two-factor code", { exact: true })).toHaveCount(
    0,
  );
});

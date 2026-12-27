import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
test.setTimeout(60_000);

const baseURL = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;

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
    .getByLabel("Requested date")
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
  await expect(hospital.locator("option").nth(1)).toBeAttached();
  await hospital.selectOption({ index: 1 });
  const bed = page.getByRole("combobox", {
    name: "Available demo bed",
    exact: true,
  });
  await expect(bed.locator("option").nth(1)).toBeAttached();
  await bed.selectOption({ index: 1 });
  await page
    .getByLabel("Requested date")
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
  const reason = "Synthetic reschedule smoke " + Date.now();
  await page.getByLabel("Reason for visit").fill(reason);
  await page
    .getByRole("button", { name: "Request appointment", exact: true })
    .click();
  await expect(
    page.getByText(
      "Appointment request saved. Check your appointments for its current status.",
      { exact: true },
    ),
  ).toBeVisible();
  await nav.getByRole("link", { name: "Appointments", exact: true }).click();
  const appointment = page.locator(".record-row").filter({ hasText: reason });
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
    reason = "Synthetic consultation workflow " + stamp,
    patientMessage = "Demo administrative message " + stamp,
    title = "Demo shared note " + stamp,
    label = "Demo shared draft " + stamp;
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
    await page.getByLabel("Reason for visit").fill(reason);
    await page
      .getByRole("button", { name: "Request appointment", exact: true })
      .click();
    await expect(
      page.getByText(
        "Appointment request saved. Check your appointments for its current status.",
        { exact: true },
      ),
    ).toBeVisible({ timeout: 15_000 });
    await nav.getByRole("link", { name: "Appointments", exact: true }).click();
    const request = page.locator(".record-row").filter({ hasText: reason });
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
      const row = doctorPage.locator(".record-row").filter({ hasText: reason });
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
  if (!password) throw new Error("DEMO_PASSWORD required for synthetic smoke.");
  await page.goto(baseURL + "/login");
  await page.getByLabel("Email address").fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name: "Lab requests", exact: true })
    .click();
  const lab = page.getByRole("combobox", { name: "Laboratory", exact: true });
  await expect(lab.locator("option").nth(1)).toBeAttached();
  await lab.selectOption({ index: 1 });
  const item = page.getByRole("combobox", { name: "Test", exact: true });
  await expect(item.locator("option").nth(1)).toBeAttached();
  await item.selectOption({ index: 1 });
  const date = new Date(Date.now() + 37 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel("Requested date").fill(date);
  await page.getByRole("button", { name: "Save request", exact: true }).click();
  await expect(
    page.getByText(
      "Request saved. This is not a confirmed purchase, appointment or payment.",
      { exact: true },
    ),
  ).toBeVisible();
  const context = await browser.newContext();
  const title = "Demo lab report " + Date.now();
  try {
    const tech = await context.newPage();
    await tech.goto(baseURL + "/login");
    await tech.getByLabel("Email address").fill("lab_technician@demo.invalid");
    await tech.getByLabel("Password", { exact: true }).fill(password);
    await tech.getByRole("button", { name: "Sign in", exact: true }).click();
    await tech
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "Lab requests", exact: true })
      .click();
    const row = tech.locator(".record-row").filter({ hasText: date });
    await row
      .getByRole("button", { name: "Mark reviewed", exact: true })
      .click();
    await row
      .getByRole("link", { name: "Demo report workspace", exact: true })
      .click();
    await tech.getByLabel("Fictional title").fill(title);
    await tech
      .getByLabel("Synthetic summary")
      .fill(
        "Synthetic educational report summary; no actual laboratory result.",
      );
    await tech
      .getByRole("button", { name: "Save demo draft", exact: true })
      .click();
    await tech
      .locator(".record-row")
      .filter({ hasText: title })
      .getByRole("button", { name: "Share demo draft", exact: true })
      .click();
    await expect(
      tech.getByText(
        "Demo draft shared with the authorized recipient. No clinical decision or order was issued.",
        { exact: true },
      ),
    ).toBeVisible();
    await page.reload();
    await page
      .locator(".record-row")
      .filter({ hasText: date })
      .getByRole("link", { name: "Demo report workspace", exact: true })
      .click();
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

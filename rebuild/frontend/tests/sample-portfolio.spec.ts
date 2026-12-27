import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";
const password = process.env.DEMO_PASSWORD;
const base = "http://localhost:5173";
test.skip(
  process.env.GITHUB_ACTIONS !== "true" ||
    process.env.NODE_ENV !== "development" ||
    process.env.DB_NAME !== "medisync_rebuild" ||
    !password,
  "Isolated public fictional sample CI only",
);
test("actual imported fictional sample in patient workspace and directory", async ({
  page,
}) => {
  const sample = JSON.parse(
    readFileSync("database/examples/fictional-demo-dataset.json", "utf8"),
  );
  const patient = sample.patients.find(
    (p: { id: string }) =>
      sample.appointments.some(
        (a: { patientId: string }) => a.patientId === p.id,
      ) &&
      sample.health_logs.some(
        (h: { patientId: string }) => h.patientId === p.id,
      ),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  mkdirSync("sample-previews", { recursive: true });
  await page.goto(base + "/doctors");
  await expect(
    page.getByText(sample.doctors[0].displayName, { exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await page.screenshot({
    path: "sample-previews/directory.png",
    fullPage: true,
  });
  await page.goto(base + "/login");
  await page.getByLabel("Email address").fill(patient.email);
  await page.getByLabel("Password", { exact: true }).evaluate((el, value) => {
    (el as HTMLInputElement).value = value!;
  }, password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  const expectedLocale = ["en", "hi", "mr", "gu"].includes(
    patient.preferredLanguage,
  )
    ? patient.preferredLanguage
    : "en";
  await expect(page.locator("html")).toHaveAttribute("lang", expectedLocale, {
    timeout: 15000,
  });
  // Use English for the screenshot assertions, then restore the actual imported preference.
  await page.locator("#medisync-ui-language").selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(
    page.getByRole("heading", { name: /hello, demo/i, level: 1 }),
  ).toBeVisible({ timeout: 15000 });
  await expect(
    page.getByText("Demo workspace. Do not enter real patient information."),
  ).toBeVisible();
  await page.screenshot({
    path: "sample-previews/patient-dashboard.png",
    fullPage: true,
  });
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  await nav.getByRole("link", { name: "Appointments", exact: true }).click();
  const appt = sample.appointments.find(
      (a: { patientId: string }) => a.patientId === patient.id,
    ),
    slot = sample.appointment_slots.find(
      (s: { id: string }) => s.id === appt.slotId,
    ),
    doctor = sample.doctors.find((d: { id: string }) => d.id === slot.doctorId);
  await expect(
    page
      .getByText(`${patient.displayName} · ${doctor.displayName}`, {
        exact: true,
      })
      .first(),
  ).toBeVisible({ timeout: 15000 });
  await page.screenshot({
    path: "sample-previews/appointments.png",
    fullPage: true,
  });
  await page.locator("#medisync-ui-language").selectOption(expectedLocale);
  await expect(page.locator("html")).toHaveAttribute("lang", expectedLocale);
});

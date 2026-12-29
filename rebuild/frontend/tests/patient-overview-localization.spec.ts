import { test, expect } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
test.use({ trace: "off", screenshot: "off", video: "off" });
test("patient overview switches native script while keeps owner counts and routes", async ({
  page,
}) => {
  test.setTimeout(120000);
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw Error("Synthetic DEMO_PASSWORD required");
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("verification_patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  const login = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/auth/login" &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  expect((await login).ok()).toBeTruthy();
  await page.goto(base + "/dashboard");
  const api = await page.request.get(base + "/api/v1/demo-patient-overview");
  expect(api.ok()).toBeTruthy();
  const data = (await api.json()).data;
  const selector = page.locator("#medisync-ui-language");
  try {
    for (const [language, overview, appointments, records, note, notice] of [
      [
        "hi",
        "मेरा संपूर्ण मरीज़ अवलोकन",
        "आगामी अपॉइंटमेंट",
        "अपने रिकॉर्ड",
        "नोट्स",
        "यह वैध प्रिस्क्रिप्शन या उपचार निर्देश नहीं है।",
      ],
      [
        "mr",
        "माझा संपूर्ण रुग्ण आढावा",
        "आगामी भेटी",
        "स्वतःच्या नोंदी",
        "नोंदी",
        "हे वैध प्रिस्क्रिप्शन किंवा उपचार निर्देश नाहीत.",
      ],
      [
        "gu",
        "મારી સંપૂર્ણ દર્દી ઝાંખી",
        "આગામી મુલાકાતો",
        "પોતાના રેકોર્ડ",
        "નોંધો",
        "આ માન્ય પ્રિસ્ક્રિપ્શન કે સારવાર સૂચના નથી.",
      ],
    ]) {
      await expect(selector).toBeEnabled();
      await selector.selectOption(language);
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      const panel = page.getByRole("region", { name: overview, exact: true });
      await expect(panel).toBeVisible();
      const appointment = panel.getByRole("article", {
        name: appointments,
        exact: true,
      });
      await expect(appointment.locator("a")).toHaveAttribute(
        "href",
        "/dashboard/appointments",
      );
      await expect(appointment.locator("dd")).toHaveText(
        String(data.appointments.upcomingCount),
      );
      const record = panel.getByRole("article", { name: records, exact: true });
      await expect(
        record
          .getByRole("term")
          .filter({ hasText: new RegExp("^" + note + "$") })
          .locator("..")
          .locator("dd"),
      ).toHaveText(String(data.records.noteCount));
      await expect(panel.getByText(notice, { exact: true })).toBeVisible();
    }
  } finally {
    await expect(selector).toBeEnabled();
    await selector.selectOption("en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  }
  await expect(
    page.getByRole("region", {
      name: "My complete patient overview",
      exact: true,
    }),
  ).toBeVisible();
});

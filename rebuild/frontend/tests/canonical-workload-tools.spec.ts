import { test, expect } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
test("patient and doctor dashboard use real canonical scoped workload pages", async ({
  browser,
}) => {
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw Error("Synthetic fixture required");
  for (const [email, choices] of [
    [
      "patient@demo.invalid",
      [
        ["consent", "/api/v1/consents/page"],
        ["record", "/api/v1/medical-records/page"],
      ],
    ],
    [
      "doctor@demo.invalid",
      [
        ["appointment", "/api/v1/appointments/page"],
        ["waitlist", "/api/v1/appointment-waitlist/page"],
      ],
    ],
  ] as const) {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.goto(base + "/login");
      await page.getByLabel("Email address", { exact: true }).fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(
        page.getByRole("navigation", { name: "Workspace navigation" }),
      ).toBeVisible();
      await page.goto(base + "/dashboard");
      const panel = page.getByRole("region", {
        name: "Canonical workload lists",
      });
      await expect(panel).toBeVisible();
      await panel.getByLabel("Workload page size").selectOption("5");
      for (const [kind, path] of choices) {
        await panel.getByLabel("Workload type").selectOption(kind);
        await panel.getByLabel("Workload sort").selectOption("oldest");
        const response = page.waitForResponse(
          (r) => new URL(r.url()).pathname === path,
        );
        await panel.getByRole("button", { name: "Load workload list" }).click();
        const r = await response;
        expect(r.ok()).toBeTruthy();
        const data = (await r.json()).data;
        expect(data.simulationOnly).toBe(true);
        expect(data.meta.limit).toBe(5);
        expect(new URL(r.url()).searchParams.get("sort")).toBe("oldest");
        await expect(panel.getByRole("status")).toContainText(
          `${data.meta.total} matching metadata records · Page 1`,
        );
        expect(data.items.length).toBeLessThanOrEqual(5);
        for (const item of data.items) {
          expect(item).not.toHaveProperty("content");
          expect(item).not.toHaveProperty("patientName");
        }
      }
      if (email.startsWith("doctor"))
        await expect(
          panel.getByRole("option", { name: "Own consent history" }),
        ).toHaveCount(0);
    } finally {
      await context.close();
    }
  }
});

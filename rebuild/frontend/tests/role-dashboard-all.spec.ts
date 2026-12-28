import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  password = process.env.DEMO_PASSWORD;
const cases = [
  ["patient", "Patient workspace overview", "/dashboard/health"],
  ["doctor", "Provider workspace overview", "/dashboard/availability"],
  ["hospital_admin", "Hospital administration overview", "/dashboard/intake"],
  ["receptionist", "Reception and scheduling overview", "/dashboard/intake"],
  ["pharmacist", "Pharmacy training overview", "/dashboard/orders"],
  ["lab_technician", "Laboratory training overview", "/dashboard/lab-bookings"],
  [
    "ambulance_operator",
    "Emergency training overview",
    "/dashboard/emergency-training",
  ],
  ["insurance_manager", "Insurance request overview", "/dashboard/insurance"],
  [
    "support_executive",
    "Support workflow overview",
    "/dashboard/support-queue",
  ],
  [
    "super_admin",
    "Synthetic platform administration overview",
    "/dashboard/audit",
  ],
] as const;
test.setTimeout(180000);
test.use({ trace: "off", screenshot: "off", video: "off" });
async function login(page: Page, role: string) {
  if (!password)
    throw Error("DEMO_PASSWORD required; synthetic fixtures only.");
  page.setDefaultTimeout(12000);
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(role + "@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  const ready = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/auth/login" &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const response = await ready;
  expect(
    response.ok(),
    "Synthetic " + role + " login HTTP " + response.status(),
  ).toBeTruthy();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
}
test("all ten synthetic roles have scoped dashboard, profile, security, notifications and mobile containment", async ({
  browser,
}) => {
  for (const [role, title, specific] of cases) {
    await test.step(role, async () => {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
      });
      try {
        const page = await context.newPage();
        await login(page, role);
        await page.goto(base + "/dashboard");
        const panel = page.getByRole("region", { name: title, exact: true });
        await expect(panel).toBeVisible();
        const raw = await page.request.get(
          base + "/api/v1/demo-role-dashboard",
        );
        expect(raw.ok()).toBeTruthy();
        const data = (await raw.json()).data;
        expect(data.role).toBe(role);
        expect(data.metrics.length).toBeGreaterThan(0);
        for (const m of data.metrics) {
          await expect(
            panel
              .getByRole("article", {
                name: "Role metric " + m.key,
                exact: true,
              })
              .locator("dd"),
          ).toHaveText(m.value === null ? "Unavailable" : String(m.value));
          if (role !== "super_admin")
            expect(m.scope).not.toBe("synthetic_admin");
        }
        expect(
          data.activity.every(
            (a: object) =>
              Object.keys(a).sort().join(",") ===
              "action,createdAt,resourceType",
          ),
        ).toBe(true);
        const sidebar = page.getByRole("navigation", {
          name: "Workspace navigation",
        });
        await expect(
          sidebar.locator('a[href="' + specific + '"]'),
        ).toBeVisible();
        if (role === "patient") {
          await page
            .getByRole("button", {
              name: "Collapse workspace sidebar",
              exact: true,
            })
            .click();
          await expect(page.locator(".app-shell")).toHaveClass(
            /sidebar-condensed/,
          );
          await expect(
            sidebar.getByRole("link", { name: "Appointments", exact: true }),
          ).toBeVisible();
          await page
            .getByRole("button", {
              name: "Expand workspace sidebar",
              exact: true,
            })
            .click();
          await expect(page.locator(".app-shell")).not.toHaveClass(
            /sidebar-condensed/,
          );
        }

        if (role !== "super_admin")
          await expect(
            sidebar.locator('a[href="/dashboard/audit"]'),
          ).toHaveCount(0);
        if (role !== "patient") {
          await expect(
            sidebar.locator('a[href="/dashboard/health"]'),
          ).toHaveCount(0);
          expect(
            (
              await page.request.get(base + "/api/v1/demo-patient-overview")
            ).status(),
          ).toBe(403);
        }
        for (const [path, heading] of [
          ["profile", "Profile."],
          ["security", "Security and sessions."],
          ["notifications", "Notifications."],
        ] as const) {
          await expect(
            sidebar.locator('a[href="/dashboard/' + path + '"]'),
          ).toBeVisible();
          await page.goto(base + "/dashboard/" + path);
          await expect(
            page.getByRole("heading", {
              name:
                path === "profile" && role === "patient"
                  ? "Your profile."
                  : heading,
              exact: true,
            }),
          ).toBeVisible();
        }
        await page.goto(base + "/dashboard");
        await expect(panel).toBeVisible();
        // Capture the actual authorized desktop links while the sidebar is visible.
        // On phones the drawer is closed and its accessibility tree is hidden.
        const authorizedHrefs = await sidebar
          .locator("a[href]")
          .evaluateAll((items) =>
            items.map((node) => node.getAttribute("href")),
          );
        await page.setViewportSize({ width: 390, height: 844 });
        const bottom = page.getByRole("navigation", {
          name: "Mobile quick navigation",
          exact: true,
        });
        await expect(bottom).toBeVisible();
        await expect(bottom.getByRole("link")).toHaveCount(4);
        await expect(bottom.locator('a[href="/dashboard"]')).toHaveAttribute(
          "aria-current",
          "page",
        );
        const work =
          role === "patient" || role === "doctor"
            ? "/dashboard/appointments"
            : specific;
        await expect(bottom.locator('a[href="' + work + '"]')).toBeVisible();
        const hrefs = await bottom
          .getByRole("link")
          .evaluateAll((items) => items.map((x) => x.getAttribute("href")));
        for (const href of hrefs)
          expect(
            authorizedHrefs.filter((allowed) => allowed === href),
          ).toHaveLength(1);
        if (role === "patient") {
          await bottom
            .getByRole("link", { name: "Notifications", exact: true })
            .click();
          await expect(
            page.getByRole("heading", { name: "Notifications.", exact: true }),
          ).toBeVisible();
          await expect(
            bottom.locator('a[href="/dashboard/notifications"]'),
          ).toHaveAttribute("aria-current", "page");
          await bottom
            .getByRole("link", { name: "Overview", exact: true })
            .click();
          await expect(panel).toBeVisible();
        }

        await page.evaluate(
          () =>
            new Promise<void>((r) =>
              requestAnimationFrame(() => requestAnimationFrame(() => r())),
            ),
        );
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
          role + " mobile width",
        ).toBeLessThanOrEqual(390);
      } finally {
        await context.close().catch(() => {});
      }
    });
  }
});

test("new synthetic canonical list, coupon exercise and theatre room UIs use actual scoped APIs", async ({
  browser,
}) => {
  const p = await browser.newContext();
  try {
    const page = await p.newPage();
    await login(page, "patient");
    await page.goto(base + "/dashboard");
    const list = page.getByRole("region", { name: "Scoped operation lists" });
    await expect(list).toBeVisible();
    await list.getByLabel("List", { exact: true }).selectOption("payments");
    const payment = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/v1/payments",
    );
    await list
      .getByRole("button", { name: "Load scoped list", exact: true })
      .click();
    const data = (await (await payment).json()).data;
    expect(data.simulationOnly).toBe(true);
    expect(data.items.length).toBeLessThanOrEqual(10);
    await page.goto(base + "/dashboard/integrations");
    const coupon = page.getByRole("region", {
      name: "Fictional coupon arithmetic",
    });
    await expect(coupon).toBeVisible();
    await expect(
      coupon.getByText("DEMO-LEARN10 · 10% illustration", { exact: true }),
    ).toBeVisible();
    await coupon
      .getByRole("checkbox", {
        name: "I understand this is an arithmetic-only exercise.",
      })
      .check();
    const created = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/demo-coupon-exercises/claim" &&
        r.request().method() === "POST",
    );
    await coupon
      .getByRole("button", { name: "Claim fictional exercise", exact: true })
      .first()
      .click();
    const claim = await created;
    expect(claim.status()).toBe(201);
    expect((await claim.json()).data.changesInvoice).toBe(false);
  } finally {
    await p.close();
  }
  const h = await browser.newContext();
  try {
    const page = await h.newPage();
    await login(page, "hospital_admin");
    await page.goto(base + "/dashboard/intake");
    const panel = page.getByRole("region", {
      name: "Fictional theatre rehearsal",
    });
    await expect(panel).toBeVisible();
    const org = panel.getByLabel("Rehearsal training organization");
    await expect.poll(() => org.locator("option").count()).toBeGreaterThan(1);
    await org.selectOption({ index: 1 });
    const form = panel.getByRole("form", { name: "Add fictional theatre" });
    const code = "T" + String(Date.now() % 100000000).padStart(8, "0");
    await form.getByLabel("Fictional theatre code").fill(code);
    await form
      .getByRole("checkbox", { name: "I confirm this resource is fictional." })
      .check();
    const created = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname.endsWith("/theatres") &&
        r.request().method() === "POST",
    );
    await form
      .getByRole("button", { name: "Add fictional theatre", exact: true })
      .click();
    const response = await created;
    expect(response.status()).toBe(201);
    expect((await response.json()).data.theatreCode).toBe(code);
  } finally {
    await h.close();
  }
});

test("patient canonical metadata panel loads bounded actual message metadata", async ({
  browser,
}) => {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await login(page, "patient");
    await page.goto(base + "/dashboard");
    const panel = page.getByRole("region", {
      name: "Scoped training metadata",
      exact: true,
    });
    await expect(panel).toBeVisible();
    await panel.getByLabel("List", { exact: true }).selectOption("messages");
    const result = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/v1/messages",
    );
    await panel
      .getByRole("button", { name: "Load metadata", exact: true })
      .click();
    const res = await result;
    expect(res.ok()).toBeTruthy();
    const data = (await res.json()).data;
    expect(data.simulationOnly).toBe(true);
    expect(data.items.length).toBeLessThanOrEqual(10);
    expect(data.items.every((x: object) => !Object.hasOwn(x, "body"))).toBe(
      true,
    );
    await expect(panel.getByRole("status")).toContainText(
      "matching metadata records",
    );
  } finally {
    await context.close();
  }
});

test("hospital admin records and archives a fictional paperwork checklist", async ({
  browser,
}) => {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await login(page, "hospital_admin");
    await page.goto(base + "/dashboard/intake");
    const panel = page.getByRole("region", {
      name: "Fictional blood-bank administration rehearsal",
      exact: true,
    });
    await expect(panel).toBeVisible();
    const organization = panel.getByLabel("Hospital", { exact: true });
    await expect
      .poll(() => organization.locator("option").count())
      .toBeGreaterThan(1);
    await organization.selectOption({ index: 1 });
    const form = panel.getByRole("form", {
      name: "Record fictional checklist",
      exact: true,
    });
    await form
      .getByLabel("Scenario", { exact: true })
      .selectOption("PAPERWORK_REVIEW");
    const create = form.getByRole("button", {
      name: "Record fictional checklist",
      exact: true,
    });
    await expect(create).toBeDisabled();
    await form
      .getByRole("checkbox", {
        name: "I confirm this is a fictional paperwork exercise only.",
      })
      .check();
    const created = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/blood-banks" &&
        r.request().method() === "POST",
    );
    await create.click();
    const resp = await created;
    expect(resp.status()).toBe(201);
    const result = (await resp.json()).data;
    expect(result.simulationOnly).toBe(true);
    expect(result.scenario).toBe("PAPERWORK_REVIEW");
    await expect(
      panel.getByText("Fictional checklist recorded.", { exact: true }),
    ).toBeVisible();
    const row = panel.getByTestId("fictional-checklist-" + result.id);
    await expect(
      row.getByText("PAPERWORK REVIEW", { exact: true }),
    ).toBeVisible();
    const archive = row.getByRole("button", {
      name: "Archive fictional checklist",
      exact: true,
    });
    await expect(archive).toBeDisabled();
    await panel
      .getByRole("checkbox", {
        name: "I confirm archiving a fictional checklist.",
      })
      .check();
    const archived = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/blood-banks/" + result.id + "/archive" &&
        r.request().method() === "PATCH",
    );
    await archive.click();
    const ar = await archived;
    expect(ar.status()).toBe(200);
    expect((await ar.json()).data.status).toBe("ARCHIVED");
    await expect(
      panel.getByText("Fictional checklist archived.", { exact: true }),
    ).toBeVisible();
    await expect(
      row.getByRole("button", {
        name: "Archive fictional checklist",
        exact: true,
      }),
    ).toHaveCount(0);
  } finally {
    await context.close();
  }
});

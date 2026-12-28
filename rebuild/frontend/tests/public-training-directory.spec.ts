import { expect, test } from "@playwright/test";

const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";

test("public fictional directory opt-in makes bounded credential-free requests and preserves exact server pages", async ({
  page,
}) => {
  test.setTimeout(90000);
  // Synthetic probe only: a public directory request must omit even an
  // unrelated same-origin cookie when using the Axios fetch adapter.
  await page
    .context()
    .addCookies([
      { name: "ptd_credential_probe", value: "fictional", url: base },
    ]);
  for (const [kind, route, endpoint, title] of [
    ["hospital", "/hospitals", "hospitals", "Fictional hospital directory"],
    ["pharmacy", "/pharmacy", "pharmacies", "Fictional pharmacy directory"],
    [
      "laboratory",
      "/laboratory",
      "laboratories",
      "Fictional laboratory directory",
    ],
  ] as const) {
    const path = "/api/v1/" + endpoint + "/page";
    const requests: string[] = [];
    const observe = (response: { url(): string }) => {
      if (new URL(response.url()).pathname === path)
        requests.push(response.url());
    };
    page.on("request", observe);
    try {
      await page.goto(base + route);
      const panel = page.getByRole("region", { name: title, exact: true });
      const browse = panel.getByRole("button", {
        name: "Browse fictional directory",
        exact: true,
      });
      await expect(browse).toBeVisible();
      expect(requests).toHaveLength(0);
      await expect(
        panel.getByText("This optional training directory", { exact: false }),
      ).toBeVisible();
      const initialReceipt = page.waitForResponse(
        (r) => new URL(r.url()).pathname === path,
      );
      await browse.click();
      const initialResponse = await initialReceipt;
      expect(initialResponse.ok()).toBeTruthy();
      const headers = await initialResponse.request().allHeaders();
      expect(headers.cookie).toBeUndefined();
      expect(headers.authorization).toBeUndefined();
      expect(new URL(initialResponse.url()).origin).toBe(new URL(base).origin);
      const initial = (await initialResponse.json()).data;
      expect(initial.simulationOnly).toBe(true);
      expect(initial.meta).toMatchObject({ page: 1, limit: 10 });
      expect(initial.items.length).toBeLessThanOrEqual(10);
      expect(
        initial.items.every(
          (x: { isDemo: boolean; type: string }) => x.isDemo && x.type === kind,
        ),
      ).toBeTruthy();
      await expect(panel.getByRole("status")).toHaveText(
        initial.meta.total + " matching fictional listings · Page 1",
      );

      // The isolated backend directory fixture contains literal %_! names,
      // with two training-marked organizations in Pune for each kind.
      await panel
        .getByLabel("Literal organization name search", { exact: true })
        .fill("%_!");
      await panel.getByLabel("Exact city filter", { exact: true }).fill("Pune");
      await panel
        .getByLabel("Training verification filter", { exact: true })
        .selectOption("TRAINING_VERIFIED");
      await panel
        .getByLabel("Directory sort", { exact: true })
        .selectOption("title");
      await panel
        .getByLabel("Directory page size", { exact: true })
        .selectOption("1");
      expect(requests).toHaveLength(1);
      const filteredReceipt = page.waitForResponse(
        (r) => new URL(r.url()).pathname === path,
      );
      await panel
        .getByRole("button", { name: "Show fictional listings", exact: true })
        .click();
      const filteredResponse = await filteredReceipt;
      expect(filteredResponse.ok()).toBeTruthy();
      expect(
        Object.fromEntries(new URL(filteredResponse.url()).searchParams),
      ).toEqual({
        page: "1",
        limit: "1",
        status: "TRAINING_VERIFIED",
        sort: "title",
        q: "%_!",
        city: "Pune",
      });
      const filtered = (await filteredResponse.json()).data;
      expect(filtered.meta.total).toBeGreaterThanOrEqual(2);
      expect(filtered.meta.hasMore).toBe(true);
      expect(filtered.items).toHaveLength(1);
      const first = filtered.items[0];
      expect(first).toMatchObject({
        type: kind,
        isDemo: true,
        city: "Pune",
        trainingVerified: true,
      });
      expect(first.name).toContain("%_!");
      await expect(panel.getByRole("article")).toHaveCount(1);
      await expect(panel.getByText(first.name, { exact: true })).toBeVisible();
      await expect(
        panel.getByText("Fictional training only", { exact: true }),
      ).toBeVisible();

      const nextReceipt = page.waitForResponse(
        (r) => new URL(r.url()).pathname === path,
      );
      await panel
        .getByRole("button", { name: "Next directory page", exact: true })
        .click();
      const nextResponse = await nextReceipt;
      expect(nextResponse.ok()).toBeTruthy();
      const second = (await nextResponse.json()).data;
      expect(second.meta).toMatchObject({
        page: 2,
        limit: 1,
        total: filtered.meta.total,
      });
      expect(second.items).toHaveLength(1);
      expect(second.items[0].id).not.toBe(first.id);
      await expect(
        panel.getByText(second.items[0].name, { exact: true }),
      ).toBeVisible();

      if (kind === "hospital") {
        // Hold the next real request at the transport boundary; closing
        // must abort it, and no result is allowed to leak into the closed pane.
        const pattern = "**" + path + "?*";
        let release!: () => void;
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route(pattern, async (route) => {
          await gate;
          await route.continue().catch(() => {});
        });
        try {
          const started = page.waitForRequest(
            (r) => new URL(r.url()).pathname === path,
          );
          await panel
            .getByRole("button", {
              name: "Previous directory page",
              exact: true,
            })
            .click();
          const request = await started;
          const aborted = page.waitForEvent("requestfailed", {
            predicate: (r) => r === request,
          });
          await panel
            .getByRole("button", {
              name: "Close fictional directory",
              exact: true,
            })
            .click();
          await aborted;
        } finally {
          release();
          await page.unroute(pattern);
        }
      } else {
        await panel
          .getByRole("button", {
            name: "Close fictional directory",
            exact: true,
          })
          .click();
      }
      await expect(browse).toHaveAttribute("aria-expanded", "false");
      await expect(panel.getByRole("article")).toHaveCount(0);
      await expect(panel.getByRole("alert")).toHaveCount(0);
    } finally {
      page.off("request", observe);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const lab = page.getByRole("region", {
    name: "Fictional laboratory directory",
    exact: true,
  });
  await lab
    .getByRole("button", { name: "Browse fictional directory", exact: true })
    .click();
  await expect(lab.getByRole("status")).toContainText(
    "matching fictional listings",
  );
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(391);
});

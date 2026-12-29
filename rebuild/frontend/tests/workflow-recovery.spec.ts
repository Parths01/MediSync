import { expect, test, type Page, type Route } from "@playwright/test";

const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;
const notesPath = "/api/v1/medical-records";
const matchesNotes = (url: URL) => url.pathname === notesPath;

async function getNotes(page: Page) {
  const result = await page.request.get(base + notesPath);
  expect(result.status()).toBe(200);
  return (await result.json()).data as Array<{
    id: string | number;
    title: string;
    content: string;
  }>;
}

test("personal note survives a pre-submit network failure and retries exactly once", async ({
  page,
}) => {
  test.setTimeout(90_000);
  if (!password) throw Error("Requires an isolated synthetic demo fixture.");
  expect(new URL(base).hostname).toMatch(/^(localhost|127\.0\.0\.1|\[::1\])$/);
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByText("Demo workspace. Do not enter real patient information."),
  ).toBeVisible();
  await page.goto(base + "/dashboard/records");

  const title = "Synthetic recovery " + Date.now();
  const content = "Fictional pre-submit network interruption rehearsal.";
  const titleInput = page.getByLabel("Note title", { exact: true });
  const contentInput = page.getByLabel("Note content", { exact: true });
  const save = page.getByRole("button", { name: "Save note", exact: true });
  await titleInput.fill(title);
  await contentInput.fill(content);
  expect((await getNotes(page)).filter((note) => note.title === title)).toEqual(
    [],
  );

  let dropped = 0;
  const dropBeforeSend = async (route: Route) => {
    if (route.request().method() === "POST") {
      dropped++;
      await route.abort("internetdisconnected");
    } else await route.continue();
  };

  await test.step("Drop the POST before it reaches the real server", async () => {
    await page.route(matchesNotes, dropBeforeSend);
    try {
      await save.click();
      await expect(
        page.locator(".module-grid .panel").first().getByRole("alert"),
      ).toBeVisible();
      await expect(save).toBeEnabled();
      await expect(titleInput).toHaveValue(title);
      await expect(contentInput).toHaveValue(content);
      await expect(
        page.getByText("Saved successfully.", { exact: true }),
      ).toHaveCount(0);
      expect(dropped).toBe(1);
      expect(
        (await getNotes(page)).filter((note) => note.title === title),
      ).toEqual([]);
    } finally {
      await page.unroute(matchesNotes, dropBeforeSend);
    }
  });

  await test.step("Retry through the actual API and persist exactly one row", async () => {
    let release!: () => void;
    let arrived!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      arrived = resolve;
    });
    let forwarded = 0;
    const hold = async (route: Route) => {
      if (route.request().method() === "POST") {
        forwarded++;
        arrived();
        await gate;
      }
      await route.continue();
    };
    await page.route(matchesNotes, hold);
    try {
      const receipt = page.waitForResponse(
        (response) =>
          matchesNotes(new URL(response.url())) &&
          response.request().method() === "POST",
      );
      await save.click();
      await started;
      await expect(
        page.getByRole("button", { name: "Saving…", exact: true }),
      ).toBeDisabled();
      release();
      const response = await receipt;
      expect(response.status()).toBe(201);
      const id = String((await response.json()).data.id);
      await expect(
        page.getByText("Saved successfully.", { exact: true }),
      ).toBeVisible();
      await expect(titleInput).toHaveValue("");
      await expect(contentInput).toHaveValue("");
      await expect(page.getByText(title, { exact: true })).toHaveCount(1);
      await page.reload();
      await expect(page.getByText(title, { exact: true })).toHaveCount(1);
      const persisted = (await getNotes(page)).filter(
        (note) => note.title === title,
      );
      expect(persisted).toHaveLength(1);
      expect(String(persisted[0].id)).toBe(id);
      expect(persisted[0].content).toBe(content);
      expect(forwarded).toBe(1);
    } finally {
      release();
      await page.unroute(matchesNotes, hold);
    }
  });
});

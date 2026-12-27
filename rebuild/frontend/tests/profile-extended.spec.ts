import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;
test.setTimeout(90_000);
test.use({
  trace: "off",
  screenshot: "off",
  video: "off",
  acceptDownloads: true,
});
test("synthetic owner contact preferences persist, redacted PDF downloads, and private QR export is deliberate", async ({
  page,
}) => {
  if (!password) throw Error("DEMO_PASSWORD required; synthetic fixture only.");
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(15_000);
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("patient@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByText("Demo workspace. Do not enter real patient information."),
  ).toBeVisible();
  await page.goto(base + "/dashboard/profile");
  const contact = page.getByRole("region", {
    name: "Synthetic contact preferences",
  });
  const label = "Demo Contact Browser Fixture",
    email = "demo_profile_fixture@demo.invalid";
  await contact
    .getByLabel("Fictional contact label", { exact: false })
    .fill(label);
  await contact
    .getByRole("combobox", { name: "Fictional relationship", exact: true })
    .selectOption("friend");
  await contact
    .getByLabel("Fictional contact email", { exact: false })
    .fill(email);
  await contact
    .getByRole("combobox", { name: "Preferred demo contact method", exact: true })
    .selectOption("email_placeholder");
  const saved = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/profile-tools" &&
      r.request().method() === "PATCH",
    { timeout: 15_000 },
  );
  await contact
    .getByRole("button", { name: "Save contact preferences", exact: true })
    .click();
  expect((await saved).ok()).toBeTruthy();
  await expect(
    contact.getByText("Fictional contact configured.", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    contact.getByLabel("Fictional contact label", { exact: false }),
  ).toHaveValue(label);
  await expect(
    contact.getByRole("combobox", { name: "Fictional relationship", exact: true }),
  ).toHaveValue("friend");
  await expect(
    contact.getByLabel("Fictional contact email", { exact: false }),
  ).toHaveValue(email);
  await expect(
    contact.getByRole("combobox", { name: "Preferred demo contact method", exact: true }),
  ).toHaveValue("email_placeholder");
  const summary = page.getByRole("region", {
    name: "Synthetic account summary PDF",
  });
  const downloaded = page.waitForEvent("download", { timeout: 15_000 });
  await summary
    .getByRole("button", {
      name: "Download demo account summary PDF",
      exact: true,
    })
    .click();
  const pdf = await downloaded;
  expect(pdf.suggestedFilename()).toBe("medisync-demo-account-summary.pdf");
  const path = await pdf.path();
  if (!path) throw Error("Summary PDF missing.");
  expect((await readFile(path)).subarray(0, 5).toString()).toBe("%PDF-");
  await contact
    .getByRole("button", { name: "Clear fictional contact", exact: true })
    .click();
  await expect(
    contact.getByText("No fictional contact configured.", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    contact.getByLabel("Fictional contact label", { exact: false }),
  ).toHaveValue("");
  await expect(
    contact.getByRole("combobox", { name: "Fictional relationship", exact: true }),
  ).toHaveValue("");
  await expect(
    contact.getByLabel("Fictional contact email", { exact: false }),
  ).toHaveValue("");
  await contact
    .getByLabel("Fictional contact label", { exact: false })
    .fill(label);
  await contact
    .getByRole("button", { name: "Save contact preferences", exact: true })
    .click();
  await expect(contact.getByRole("alert")).toContainText(
    "Enter all three fictional contact fields",
  );
  await page.goto(base + "/dashboard/passport");
  const share = "Demo PDF Share " + Date.now();
  await page.getByLabel("Fictional label").fill(share);
  await page.getByLabel("Expires in (minutes)", { exact: true }).fill("5");
  await page
    .getByRole("button", { name: "Create sharing link", exact: true })
    .click();
  const card = page.getByRole("group", { name: "Private demo sharing PDF" });
  const exportButton = card.getByRole("button", {
    name: "Download private QR sharing PDF",
    exact: true,
  });
  await expect(exportButton).toBeDisabled();
  await card
    .getByRole("checkbox", {
      name: /I understand the downloaded file contains/,
    })
    .check();
  const shareDownload = page.waitForEvent("download", { timeout: 15_000 });
  await exportButton.click();
  const localPDF = await shareDownload;
  expect(localPDF.suggestedFilename()).toBe(
    "medisync-private-demo-sharing-card.pdf",
  );
  const localPath = await localPDF.path();
  if (!localPath) throw Error("Private sharing PDF missing.");
  expect((await readFile(localPath)).subarray(0, 5).toString()).toBe("%PDF-");
  // No secret URL is read or logged; artifacts and traces for this spec are disabled.
  const shareRow = page.locator(".record-row").filter({ hasText: share });
  await shareRow
    .getByRole("button", { name: "Revoke link", exact: true })
    .click();
  await expect(card).toHaveCount(0);
  await expect(shareRow.getByText("Revoked", { exact: true })).toBeVisible();
});

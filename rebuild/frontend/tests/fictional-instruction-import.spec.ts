import { test, expect, type Page } from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173";
const password = process.env.DEMO_PASSWORD;
const headers = { Origin: new URL(base).origin };
const date = (offset = 0) =>
  new Date(Date.now() + 19800000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
test.setTimeout(120_000);
test.use({ trace: "off", screenshot: "off", video: "off" });
async function login(page: Page, email: string) {
  if (!password)
    throw Error("DEMO_PASSWORD required; synthetic fixtures only.");
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(15_000);
  await page.goto(base + "/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
}
test("patient explicitly copies only the exact shared nonclinical training instruction into a disabled reminder", async ({page,browser}) => {
  await login(page, "patient@demo.invalid");
  const context = await browser.newContext();
  try {
    const doctor = await context.newPage();
    await login(doctor, "doctor@demo.invalid");
    const from = date(42),
      to = date(48),
      available = await doctor.request.get(
        base + `/api/v1/provider-calendar?from=${from}&to=${to}`,
      );
    expect(available.ok()).toBeTruthy();
    const existing = (await available.json()).data;
    let window: { startsAt: string; endsAt: string } | null = null;
    for (let n = 42; n <= 48 && !window; n++)
      for (let h = 8; h < 18 && !window; h++) {
        const d = date(n);
        if (existing.leaveDates.includes(d)) continue;
        const begin = Date.parse(
            d + "T" + String(h).padStart(2, "0") + ":15:00+05:30",
          ),
          end = begin + 20 * 60000;
        if (
          !existing.slots.some(
            (s: { enabled: boolean; startsAt: string; endsAt: string }) =>
              s.enabled &&
              Date.parse(s.startsAt) < end &&
              Date.parse(s.endsAt) > begin,
          )
        )
          window = {
            startsAt: new Date(begin).toISOString(),
            endsAt: new Date(end).toISOString(),
          };
      }
    if (!window) throw Error("No unreserved synthetic demo slot.");
    const slot = await doctor.request.post(base + "/api/v1/availability", {
      headers,
      data: window,
    });
    expect(slot.ok()).toBeTruthy();
    const booked = await page.request.post(base + "/api/v1/appointments", {
      headers,
      data: {
        slotId: String((await slot.json()).data.id),
        consultationType: "in_person",
        reason: "Fictional exact instruction import fixture " + Date.now(),
      },
    });
    expect(booked.ok()).toBeTruthy();
    const aid = (await booked.json()).data.id;
    for (const status of ["CONFIRMED", "CHECKED_IN", "IN_PROGRESS"]) {
      const r = await doctor.request.patch(
        base + "/api/v1/appointments/" + aid + "/status",
        { headers, data: { status } },
      );
      expect(r.ok()).toBeTruthy();
    }

    const demoItem = "Demo training item A";
    const instructions = "Demo workflow instruction: record one fictional completion event in MediSync. No medication, dose, treatment or timing.";
    const draftPath = "/api/v1/prescription-drafts/" + aid;
    const draftId = await test.step("Provider uses exact fixed example and shares the saved revision", async () => {
      await doctor.goto(base + "/dashboard/appointments/" + aid + "/workspace");
      const section = doctor.locator("section.panel").filter({has: doctor.getByRole("heading",{name:"Demo prescription drafts",exact:true})});
      await expect(section).toHaveCount(1);
      await section.getByRole("button",{name:"Use fixed nonclinical reminder example",exact:true}).click();
      await expect(section.getByLabel("Demo item",{exact:true})).toHaveValue(demoItem);
      await expect(section.getByLabel("Synthetic instruction text",{exact:true})).toHaveValue(instructions);
      const label = await section.getByLabel("Fictional label",{exact:true}).inputValue();
      expect(label).toMatch(/^Demo /);
      const saved = doctor.waitForResponse(r => new URL(r.url()).pathname === draftPath && r.request().method() === "POST");
      await section.getByRole("button",{name:"Save demo draft",exact:true}).click();
      const response = await saved;
      expect(response.ok()).toBeTruthy();
      expect(response.request().postDataJSON()).toMatchObject({label,demoItem,instructions});
      const draftId = (await response.json()).data.id;
      const draft = section.locator(".record-row").filter({has:doctor.getByText(label,{exact:true})});
      await expect(draft.getByText("Draft",{exact:true})).toBeVisible();
      const shared = doctor.waitForResponse(r => new URL(r.url()).pathname === draftPath + "/" + draftId + "/share" && r.request().method() === "PATCH");
      await draft.getByRole("button",{name:"Share demo draft",exact:true}).click();
      expect((await shared).ok()).toBeTruthy();
      await expect(draft.getByText("Shared",{exact:true})).toBeVisible();
      return draftId;
    });
    await test.step("Patient explicitly opts into exact safe copy and gets a disabled reminder", async () => {
      await page.goto(base + "/dashboard/reminders");
      const panel = page.getByRole("region",{name:"Reminder history, expiry and fictional import"});
      const draft = panel.getByRole("article",{name:"Shared educational draft " + draftId,exact:true});
      const form = draft.getByRole("form",{name:"Import disabled fictional reminder"});
      const copy = form.getByRole("checkbox",{name:"Copy the exact nonclinical training instruction",exact:true});
      const confirmation = form.getByRole("checkbox",{name:/I confirm this disabled import is fictional training only/});
      const save = form.getByRole("button",{name:"Import disabled training reminder",exact:true});
      await expect(copy).toBeVisible();
      await expect(copy).not.toBeChecked();
      await expect(confirmation).not.toBeChecked();
      await expect(save).toBeDisabled();
      await copy.check();
      await expect(save).toBeDisabled();
      await confirmation.check();
      const imported = page.waitForResponse(r => new URL(r.url()).pathname === "/api/v1/demo-reminder-completion/import" && r.request().method() === "POST");
      await save.click();
      const response = await imported;
      expect(response.ok()).toBeTruthy();
      expect(response.request().postDataJSON()).toMatchObject({ draftId, expectedRevision:1, copyFictionalInstructions:true, confirmedTraining:true });
      const item = (await response.json()).data;
      expect(item).toMatchObject({draftId,enabled:false,copiedFictionalInstructions:true});
      const row = panel.getByRole("article",{name:"Reminder expiry " + item.reminderId,exact:true});
      await expect(row.getByText("Disabled",{exact:true})).toBeVisible();
      await page.reload();
      await expect(row.getByText("Disabled",{exact:true})).toBeVisible();
      const verify = await page.request.get(base + "/api/v1/demo-reminder-completion");
      expect(verify.ok()).toBeTruthy();
      const persisted = (await verify.json()).data.reminders.find((r:{id:number})=>r.id===Number(item.reminderId));
      expect(persisted).toMatchObject({enabled:false,medicineName:demoItem,importSource:{draftId,revision:1},copiedFictionalInstructions:{demoItem,instructions}});
      const raw = await page.request.get(base + "/api/v1/reminders");
      expect(raw.ok()).toBeTruthy();
      const reminder = (await raw.json()).data.find((r:{id:number})=>Number(r.id)===Number(item.reminderId));
      // The original reminders endpoint exposes the stored MySQL tinyint, while completion metadata normalizes it to boolean.
      expect(reminder).toMatchObject({medicineName:demoItem,doseText:"Demo only; no dose recorded",instructions,enabled:0});
    });
  } finally {
    await context.close().catch(()=>{});
  }
});

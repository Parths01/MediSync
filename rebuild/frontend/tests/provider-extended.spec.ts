import {
  test,
  expect,
  type Page,
  type APIResponse,
  type Response,
} from "@playwright/test";
const base = process.env.MEDISYNC_TEST_URL || "http://localhost:5173",
  headers = { Origin: new URL(base).origin },
  prefix = base + "/api/v1/demo-provider-tools";
const day = (n = 0) =>
  new Date(Date.now() + (n * 1440 + 330) * 60000).toISOString().slice(0, 10);
async function data(r: APIResponse | Response) {
  expect(r.ok()).toBeTruthy();
  return (await r.json()).data;
}
async function login(page: Page, role: string) {
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw Error("DEMO_PASSWORD required synthetic provider test");
  page.setDefaultTimeout(15000);
  await page.goto(base + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(role + "@demo.invalid");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Workspace navigation" }),
  ).toBeVisible();
}
async function nav(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("link", { name, exact: true })
    .click();
}
test("fictional provider profile revision is independently reviewed, stale review rejected, advanced filters explain exact fields", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const adminCtx = await browser.newContext(),
    readerCtx = await browser.newContext();
  try {
    await login(page, "profile_doctor");
    await nav(page, "Profile");
    const original = await data(await page.request.get(prefix + "/profile"));
    const panel = page.locator(".provider-training").filter({
      has: page.getByRole("heading", {
        name: "Fictional provider profile management",
        exact: true,
      }),
    });
    await panel
      .getByLabel("Fictional platform bio")
      .fill(
        "Demo administrative workflow profile only; not a real practitioner.",
      );
    await panel
      .getByLabel("Illustrative consultation fee (paise)")
      .fill("4200");
    await panel
      .getByRole("checkbox", { name: "In-person exercise", exact: true })
      .check();
    await panel
      .getByRole("checkbox", {
        name: "Online workflow exercise (no video service)",
        exact: true,
      })
      .check();
    await panel.getByRole("checkbox", { name: "Hindi", exact: true }).check();
    await panel
      .getByRole("checkbox", {
        name: "Step-free access training flag",
        exact: true,
      })
      .check();
    await panel
      .getByRole("checkbox", { name: "Foundation training", exact: true })
      .check();
    const submit = panel.getByRole("button", {
      name: "Submit fictional profile revision",
      exact: true,
    });
    await expect(submit).toBeDisabled();
    await panel
      .getByRole("checkbox", {
        name: /I confirm the profile fields are fictional/,
      })
      .check();
    const saved = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/demo-provider-tools/profile" &&
        r.request().method() === "PATCH",
      { timeout: 15000 },
    );
    await submit.click();
    const current = await data(await saved);
    expect(current.profile.revision).toBe(original.profile.revision + 1);
    expect(current.profile.reviewStatus).toBe("PENDING");
    expect(current.specialtyId).toBe(original.specialtyId);
    expect(current.city).toBe(original.city);
    const admin = await adminCtx.newPage();
    await login(admin, "super_admin");
    await nav(admin, "Review moderation");
    const row = admin.getByTestId(
      "provider-profile-review-" + current.doctorId,
    );
    await expect(
      row.getByTestId("provider-profile-review-state"),
    ).toContainText("pending");
    await row
      .getByRole("checkbox", {
        name: "I reviewed this exact fictional profile revision only.",
        exact: true,
      })
      .check();
    const revision = await data(
      await page.request.patch(prefix + "/profile", {
        headers,
        data: {
          expectedRevision: current.profile.revision,
          specialtyId: current.specialtyId,
          city: current.city,
          bio: "Demo administrative revision two; no clinical authority.",
          consultationFeePaise: current.consultationFeePaise,
          consultationTypes: current.profile.consultationTypes,
          languages: current.profile.languages,
          accessibility: current.profile.accessibility,
          qualifications: current.profile.qualifications,
          affiliationId: current.profile.affiliationId,
          confirmedTraining: true,
        },
      }),
    );
    const stale = admin.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
          "/api/v1/demo-provider-tools/review/" + current.doctorId &&
        r.request().method() === "PATCH",
      { timeout: 15000 },
    );
    await row
      .getByRole("button", {
        name: "Approve fictional profile revision",
        exact: true,
      })
      .click();
    expect((await stale).status()).toBe(409);
    await admin
      .getByRole("button", {
        name: "Refresh provider profile revisions",
        exact: true,
      })
      .click();
    await expect(
      row.getByTestId("provider-profile-review-state"),
    ).toContainText("Revision " + revision.profile.revision);
    const approve = row.getByRole("button", {
      name: "Approve fictional profile revision",
      exact: true,
    });
    await expect(approve).toBeDisabled();
    await row
      .getByRole("checkbox", {
        name: "I reviewed this exact fictional profile revision only.",
        exact: true,
      })
      .check();
    await approve.click();
    await expect(
      row.getByTestId("provider-profile-review-state"),
    ).toContainText("approved");
    const reader = await readerCtx.newPage();
    await reader.goto(base + "/doctors");
    const filters = reader.locator(".directory-queue-panel").filter({
      has: reader.getByRole("heading", {
        name: "Explain directory matches",
        exact: true,
      }),
    });
    await filters
      .getByRole("combobox", {
        name: "Match training consultation type",
        exact: true,
      })
      .selectOption("online");
    await filters
      .getByLabel("Maximum illustrative fee (paise)", { exact: true })
      .fill("4200");
    await filters
      .getByRole("combobox", { name: "Match recorded language", exact: true })
      .selectOption("hi");
    await filters
      .getByRole("combobox", {
        name: "Match fictional accessibility label",
        exact: true,
      })
      .selectOption("step_free");
    await filters
      .getByRole("combobox", {
        name: "Match fictional qualification label",
        exact: true,
      })
      .selectOption("foundation_training");
    await filters
      .getByRole("checkbox", { name: /Only reviewed fictional profiles/ })
      .check();
    const matches = reader.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/demo-directory-match" &&
        r.request().method() === "GET",
      { timeout: 15000 },
    );
    await filters
      .getByRole("button", { name: "Show filter matches", exact: true })
      .click();
    const found = await data(await matches);
    const match = found.matches.find(
      (r: { id: number }) => r.id === current.doctorId,
    );
    expect(match).toBeTruthy();
    expect(match.profileReviewStatus).toBe("APPROVED");
    expect(match.consultationFeePaise).toBe(4200);
    expect(match.languages).toContain("hi");
    expect(match.qualifications).toContain("foundation_training");
    const card = filters.getByTestId("directory-match-" + current.doctorId);
    await expect(card).toContainText("not real credential verification");
    for (const reason of match.reasons)
      await expect(card.getByText(reason, { exact: true })).toBeVisible();
  } finally {
    await adminCtx.close().catch(() => {});
    await readerCtx.close().catch(() => {});
  }
});
test("same-provider follow-up and different provider referral are explicit local booking exercises; calendar stats redacted", async ({
  page,
  browser,
}) => {
  test.setTimeout(100000);
  const patientCtx = await browser.newContext(),
    targetCtx = await browser.newContext(),
    otherCtx = await browser.newContext();
  try {
    await login(page, "doctor");
    const patient = await patientCtx.newPage(),
      target = await targetCtx.newPage(),
      other = await otherCtx.newPage();
    await login(patient, "patient");
    await login(target, "profile_doctor");
    await login(other, "verification_patient");
    const primary = await data(await page.request.get(prefix + "/profile")),
      secondary = await data(await target.request.get(prefix + "/profile"));
    async function createSlot(owner: Page, dayOffset: number, hour: string) {
      const start = new Date(day(dayOffset) + "T" + hour + ":00Z");
      return (
        await data(
          await owner.request.post(base + "/api/v1/availability", {
            headers,
            data: {
              startsAt: start.toISOString(),
              endsAt: new Date(start.getTime() + 1800000).toISOString(),
            },
          }),
        )
      ).id;
    }
    const sourceSlot = await createSlot(page, 85, "04:30"),
      followSlot = await createSlot(page, 85, "05:30"),
      referSlot = await createSlot(target, 85, "06:30");
    const appointment = await data(
      await patient.request.post(base + "/api/v1/appointments", {
        headers,
        data: {
          slotId: sourceSlot,
          consultationType: "in_person",
          reason: "Synthetic coordination exercise",
        },
      }),
    );
    for (const status of [
      "CONFIRMED",
      "CHECKED_IN",
      "IN_PROGRESS",
      "COMPLETED",
    ])
      await data(
        await page.request.patch(
          base + "/api/v1/appointments/" + appointment.id + "/status",
          { headers, data: { status } },
        ),
      );
    await nav(page, "Availability");
    const calendar = page.locator(".provider-training").filter({
      has: page.getByRole("heading", {
        name: "Provider training calendar and statistics",
        exact: true,
      }),
    });
    await calendar
      .getByRole("combobox", { name: "Training calendar view", exact: true })
      .selectOption("day");
    await calendar
      .getByLabel("Training calendar anchor date (IST)")
      .fill(day(85));
    const fetched = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/demo-provider-tools/calendar" &&
        new URL(r.url()).searchParams.get("view") === "day",
      { timeout: 15000 },
    );
    await calendar
      .getByRole("button", { name: "Show training calendar", exact: true })
      .click();
    const summary = await data(await fetched);
    expect(summary.stats.completed).toBeGreaterThanOrEqual(1);
    expect(summary.stats.illustrativeCompletedFeePaise).toBeNull();
    expect(JSON.stringify(summary)).not.toContain("patientName");
    await expect(
      calendar.getByTestId("training-calendar-day-" + day(85)),
    ).toContainText("completed");
    const actualPayment = calendar
      .getByRole("term")
      .filter({ hasText: /^Actual payment attribution$/ });
    await expect(actualPayment.locator("..").locator("dd")).toHaveText(
      "Unavailable (no real payment)",
    );
    expect(summary.stats.trainingFeeTotalPaise).toBeGreaterThanOrEqual(0);
    expect(summary.stats.trainingFeeRecordedCount).toBeGreaterThanOrEqual(0);
    expect(summary.stats.unattributedCompletedCount).toBeGreaterThanOrEqual(0);
    await expect(
      calendar
        .getByRole("term")
        .filter({ hasText: /^Recorded fictional fee exercises$/ })
        .locator("..")
        .locator("dd"),
    ).toHaveText(String(summary.stats.trainingFeeRecordedCount));
    await expect(
      calendar
        .getByRole("term")
        .filter({ hasText: /^Unattributed completed exercises$/ })
        .locator("..")
        .locator("dd"),
    ).toHaveText(String(summary.stats.unattributedCompletedCount));
    await nav(page, "Appointments");
    const plan = page.locator(".provider-training").filter({
      has: page.getByRole("heading", {
        name: "Fictional follow-up and referral proposals",
        exact: true,
      }),
    });
    await plan
      .getByRole("combobox", {
        name: "Completed source appointment",
        exact: true,
      })
      .selectOption(String(appointment.id));
    async function propose(kind: "FOLLOW_UP" | "REFERRAL", slot: number) {
      await plan
        .getByRole("combobox", { name: "Proposal exercise type", exact: true })
        .selectOption(kind);
      if (kind === "REFERRAL")
        await plan
          .getByRole("combobox", {
            name: "Other fictional target provider",
            exact: true,
          })
          .selectOption(String(secondary.doctorId));
      await plan
        .getByRole("combobox", { name: "Proposed training slot", exact: true })
        .selectOption(String(slot));
      await plan
        .getByRole("checkbox", {
          name: /I confirm this is administrative training only/,
        })
        .check();
      const response = page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === "/api/v1/demo-provider-tools/plans" &&
          r.request().method() === "POST",
        { timeout: 15000 },
      );
      await plan
        .getByRole("button", { name: "Create training proposal", exact: true })
        .click();
      return data(await response);
    }
    const follow = await propose("FOLLOW_UP", followSlot);
    const referral = await propose("REFERRAL", referSlot);
    expect(follow.status).toBe("PROPOSED");
    expect(referral.status).toBe("PROPOSED");
    await nav(patient, "Appointments");
    const pPanel = patient.locator(".provider-training").filter({
      has: patient.getByRole("heading", {
        name: "My follow-up and referral training proposals",
        exact: true,
      }),
    });
    const ownerRows = await data(await patient.request.get(prefix + "/plans"));
    expect(
      ownerRows.plans.find((p: { id: number }) => p.id === follow.id)
        .targetDoctorId,
    ).toBe(primary.doctorId);
    expect(
      ownerRows.plans.find((p: { id: number }) => p.id === referral.id)
        .targetDoctorId,
    ).toBe(secondary.doctorId);
    for (const proposed of [follow, referral]) {
      const row = pPanel.getByTestId("training-provider-plan-" + proposed.id);
      const book = row.getByRole("button", {
        name: "Book proposed training appointment",
        exact: true,
      });
      await expect(book).toBeDisabled();
      await row
        .getByRole("checkbox", {
          name: /I confirm this is an ordinary fictional appointment request/,
        })
        .check();
      const response = patient.waitForResponse(
        (r) =>
          new URL(r.url()).pathname ===
            "/api/v1/demo-provider-tools/plans/" + proposed.id + "/book" &&
          r.request().method() === "POST",
        { timeout: 15000 },
      );
      await book.click();
      const booked = await data(await response);
      expect(booked.bookedAppointmentId).toBeTruthy();
      await expect(row.getByTestId("provider-plan-status")).toHaveText(
        "Training status: booked",
      );
      await data(
        await patient.request.patch(
          base +
            "/api/v1/appointments/" +
            booked.bookedAppointmentId +
            "/cancel",
          { headers },
        ),
      );
    }
    const denied = await other.request.get(prefix + "/plans");
    const isolated = await data(denied);
    expect(
      isolated.plans.some(
        (p: { id: number }) => p.id === follow.id || p.id === referral.id,
      ),
    ).toBe(false);
  } finally {
    await patientCtx.close().catch(() => {});
    await targetCtx.close().catch(() => {});
    await otherCtx.close().catch(() => {});
  }
});

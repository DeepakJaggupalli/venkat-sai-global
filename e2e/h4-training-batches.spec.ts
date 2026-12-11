import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { chooseOption, signInAs, watchServerErrors } from "./admin-ops-helpers";
import { switchFeature } from "./d2-family-contacts-helpers";
import { batchDate, cleanupBatchData, enrolmentOf, marksOn, seedBatchData, sessionsOn, type BatchSeed } from "./h4-training-batches-helpers";
import { credentials, expectNoA11yViolations, hasCredentials, missingCredentials, type A11yOptions, type Role } from "./support";
import { waitForAnimations } from "./talent-helpers";

/**
 * Training batches and attendance (training.batch_attendance), desktop only:
 * - Staff set a batch's trade and timetable, take today's register (one mark by keyboard), correct yesterday, see
 *   everyone's attendance and download the attendance sheet (whole batch and blank) as PDFs.
 * - Staff enrol a person found through their training booking, see today's register state on "Today's attendance",
 *   schedule the final trade test for the whole batch, record and publish results (the course result follows), and
 *   make an approved certificate of attendance for a completed trainee, printed as a PDF.
 * - The trainee sees their timetable, days, published trade test result, practice test link and certificate in the
 *   People Portal, in English, Hindi and Telugu.
 * - Guests are sent to sign in, staff without training permissions are refused, staff who can only view get a
 *   read-only register, a trainee cannot open someone else's enrolment; switched off, the tabs, menu item, pages and
 *   the trainee panel are gone.
 * Test data: a Venkat Sai course and running batch with three trainees and one booked person, made in the LOCAL
 * database and deleted at the end. The tests run in order in one worker (the switch test must not overlap).
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const TODAY_PAGE = "/admin/training/attendance";
const MON_TO_SAT = "Monday, Tuesday, Wednesday, Thursday, Friday and Saturday";

let seed: BatchSeed | null = null;

/** Command Centre pages are scanned inside <main> (the shared top bar is not this feature's markup). */
const ADMIN_MAIN: A11yOptions = { include: ["main#main-content"] };

const batchPath = (suffix = ""): string => `/admin/training/batches/${seed!.batch.id}${suffix}`;

/** Axe on a settled page: toasts gone (they fade in and out over the content) and entrance animations finished. */
async function expectAccessible(page: Page, opts: A11yOptions = {}): Promise<void> {
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
  await waitForAnimations(page);
  await expectNoA11yViolations(page, opts);
}

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

async function expectToast(page: Page, text: string | RegExp): Promise<void> {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
}

const tabs = (page: Page): Locator => page.getByRole("navigation", { name: "Batch sections" });
const menuLink = (page: Page): Locator => page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Today's attendance", exact: true });
const registerRow = (page: Page, name: string): Locator => page.getByTestId("register-row").filter({ hasText: name });
const radio = (page: Page, name: string, label: string): Locator => registerRow(page, name).getByRole("radio", { name: label, exact: true });
const learnerRow = (page: Page, name: string): Locator => page.getByRole("table", { name: "Enrolments in this batch" }).getByRole("row").filter({ hasText: name });

/** GET a file route with the page's cookies and check it is a real, non-empty PDF. */
async function expectPdf(page: Page, path: string): Promise<void> {
  const response = await page.request.get(path);
  expect(response.status(), path).toBe(200);
  expect(response.headers()["content-type"], path).toContain("application/pdf");
  const body = await response.body();
  expect(body.length, path).toBeGreaterThan(1000);
  expect(body.subarray(0, 5).toString("latin1"), path).toBe("%PDF-");
}

/*
 * The training pages stream behind loading.tsx (src/app/admin/training/loading.tsx, the People Portal's too), so a
 * refusal or "not found" arrives after the 200 status line: check the page shown instead of the status code.
 */
async function expectForbiddenPage(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: "You don't have access to this page" })).toBeVisible();
}

async function expectNotFoundPage(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator('[data-slot="not-found"]')).toBeVisible();
}

test.describe("training batches and attendance", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  const roles: Role[] = ["admin", "ops", "content", "candidate"];
  test.skip(!roles.every((r) => hasCredentials(r)), roles.map((r) => missingCredentials(r)).join(" / "));
  test.use({ viewport: DESKTOP, actionTimeout: 60_000 });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    await switchFeature("training.batch_attendance", true);
    seed = await seedBatchData(credentials("candidate")!.email);
  });

  test.afterAll(async () => {
    await switchFeature("training.batch_attendance", true);
    await cleanupBatchData(seed);
  });

  test("guests sign in first; staff without training permissions are refused; view-only staff get a read-only register", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const guestContext = await browser.newContext({ baseURL, viewport: DESKTOP });
    const guest = await guestContext.newPage();
    await guest.goto(TODAY_PAGE);
    await expect(guest).toHaveURL(/\/sign-in\?/);
    expect(new URL(guest.url()).searchParams.get("returnTo")).toBe(TODAY_PAGE);
    expect((await guest.request.get(batchPath("/attendance-sheet"), { maxRedirects: 0 })).status()).toBeGreaterThanOrEqual(300);
    await guestContext.close();

    // The content manager is staff without any training permission.
    const content = await pageAs(browser, baseURL, "content", "/admin");
    await expectForbiddenPage(content, TODAY_PAGE);
    await expectForbiddenPage(content, batchPath("/attendance"));
    expect((await content.request.get(batchPath("/attendance-sheet"))).status()).toBe(403);
    await expect(menuLink(content)).toHaveCount(0);
    await content.context().close();

    // The operations manager can view training (and run assessments) but not manage it.
    const ops = await pageAs(browser, baseURL, "ops", batchPath("/attendance"));
    const errors = watchServerErrors(ops);
    await expect(ops.getByRole("heading", { level: 1 })).toHaveText(`Attendance: ${seed!.batch.title}`);
    await expect(ops.getByTestId("register-row")).toHaveCount(3);
    await expect(ops.getByRole("button", { name: "Save attendance" })).toHaveCount(0);
    await expect(ops.getByRole("button", { name: "Mark the rest present" })).toHaveCount(0);
    await expect(radio(ops, seed!.trainees[1].name, "Present")).toBeDisabled();
    await expect(tabs(ops).getByRole("link", { name: "Trade test" })).toBeVisible();
    await expect(tabs(ops).getByRole("link", { name: "Add learners" })).toHaveCount(0);
    await expectForbiddenPage(ops, batchPath("/learners"));
    expect(errors(), "server errors").toEqual([]);
    await ops.context().close();
  });

  test("staff set the trade and timetable, take today's register, correct yesterday and download the sheets", async ({ browser, baseURL }) => {
    test.setTimeout(420_000);
    const [own, second, third] = seed!.trainees;
    const page = await pageAs(browser, baseURL, "admin", batchPath());
    const errors = watchServerErrors(page);
    await expect(tabs(page).getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");

    // Trade and timetable: Monday to Saturday, 09:00 to 13:00, welder practice tests.
    const form = page.getByTestId("timetable-form");
    await form.getByRole("textbox", { name: "Trade (optional)" }).fill("Pipe welder 6G");
    await chooseOption(page, "Practice tests for trainees", /^Welder$/, form);
    await form.getByLabel(/^Class starts/).fill("09:00");
    await form.getByLabel(/^Class ends/).fill("13:00");
    await form.getByRole("checkbox", { name: "Sunday" }).uncheck();
    await form.getByRole("button", { name: "Save trade and timetable" }).click();
    await expectToast(page, "Trade and timetable saved.");
    const card = page.getByTestId("batch-timetable");
    await expect(card).toContainText(MON_TO_SAT);
    await expect(card).toContainText("09:00 to 13:00");
    await expect(card).toContainText("Pipe welder 6G");
    await expect(form.getByRole("checkbox", { name: "Sunday" })).not.toBeChecked();

    // Today's register: three trainees, one Late by keyboard (arrow keys move within the radio group), one Absent.
    await tabs(page).getByRole("link", { name: "Attendance" }).click();
    await expect(page).toHaveURL(new RegExp(`${batchPath("/attendance")}$`));
    await expect(page.getByTestId("register-row")).toHaveCount(3);
    const save = page.getByRole("button", { name: "Save attendance" });
    await expect(save).toBeDisabled();
    await registerRow(page, own.name).getByText("Present", { exact: true }).click();
    await expect(radio(page, own.name, "Present")).toBeChecked();
    await expect(radio(page, own.name, "Present")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(radio(page, own.name, "Late")).toBeChecked();
    await expect(radio(page, own.name, "Late")).toBeFocused();
    await registerRow(page, second.name).getByText("Absent", { exact: true }).click();
    await expect(page.getByTestId("register-counts")).toHaveText("1 late · 1 absent · 1 not marked");
    await page.getByRole("button", { name: "Mark the rest present" }).click();
    await expect(radio(page, third.name, "Present")).toBeChecked();
    await expect(page.getByTestId("register-counts")).toHaveText("1 present · 1 late · 1 absent");
    await save.click();
    await expectToast(page, "Attendance saved for 3 trainees.");
    expect(await marksOn(seed!.batch.id, batchDate(0))).toEqual({ [own.enrolmentId!]: "late", [second.enrolmentId!]: "absent", [third.enrolmentId!]: "present" });

    // A reload keeps the marks; saving the same day again keeps one register.
    await page.reload();
    await expect(radio(page, own.name, "Late")).toBeChecked();
    await expect(radio(page, second.name, "Absent")).toBeChecked();
    await expect(radio(page, third.name, "Present")).toBeChecked();
    await page.getByRole("button", { name: "Save attendance" }).click();
    await expectToast(page, "Attendance saved for 3 trainees.");
    expect(await sessionsOn(seed!.batch.id, batchDate(0))).toBe(1);
    await expectAccessible(page, ADMIN_MAIN);

    // Yesterday, through the date field: everyone present.
    const yesterday = batchDate(-1);
    await page.getByLabel("Date", { exact: true }).fill(yesterday);
    await page.getByRole("button", { name: "Show", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`date=${yesterday}`));
    await expect(page.getByTestId("register-counts")).toHaveText("Nobody marked yet · 3 not marked");
    await page.getByRole("button", { name: "Mark the rest present" }).click();
    await page.getByRole("button", { name: "Save attendance" }).click();
    await expectToast(page, "Attendance saved for 3 trainees.");

    // Everyone's attendance so far: 2 days; the absent trainee has 1 of 2 (50%), late counts as attended.
    const summary = page.getByRole("table", { name: "Attendance of each trainee" });
    await expect(page.getByText("2 days saved.", { exact: false })).toBeVisible();
    await expect(summary.getByRole("row").filter({ hasText: second.name })).toContainText("50%");
    await expect(summary.getByRole("row").filter({ hasText: second.name })).toContainText("1 of 2");
    await expect(summary.getByRole("row").filter({ hasText: own.name })).toContainText("100%");

    // A future date cannot be saved.
    await page.goto(batchPath(`/attendance?date=${batchDate(1)}`));
    await expect(page.getByText("Attendance is taken on the day of the class or later, never for a future date.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save attendance" })).toHaveCount(0);

    // Attendance sheets: the whole batch and a blank one.
    const whole = await page.getByTestId("sheet-batch").first().getAttribute("href");
    const blank = await page.getByTestId("sheet-blank").getAttribute("href");
    await expectPdf(page, whole!);
    await expectPdf(page, blank!);
    expect(errors(), "server errors").toEqual([]);
    await page.context().close();
  });

  test("staff enrol a booked person from Add learners; Today's attendance shows the register state", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const { booked } = seed!;
    const page = await pageAs(browser, baseURL, "admin", batchPath("/learners"));
    const errors = watchServerErrors(page);
    const bookings = page.getByRole("group", { name: "Training bookings for this course" });
    const suggestion = bookings.getByTestId("learner-suggestion").filter({ hasText: booked.name });
    await expect(suggestion).toBeVisible();
    await expect(page.getByText(/\+91\d{10}/)).toHaveCount(0);
    await suggestion.getByRole("checkbox", { name: new RegExp(booked.name) }).check();
    await page.getByRole("button", { name: "Enrol selected" }).click();
    await expectToast(page, "1 person enrolled and told by notification.");
    expect((await enrolmentOf(seed!.batch.id, booked.candidateId))?.status).toBe("in_progress");
    await expect(suggestion).toContainText("In batch: ");
    await expectAccessible(page, ADMIN_MAIN);

    await tabs(page).getByRole("link", { name: "Overview" }).click();
    await expect(learnerRow(page, booked.name)).toBeVisible();

    // Today's attendance: 3 of the 4 trainees are marked today.
    await expect(menuLink(page)).toBeVisible();
    await menuLink(page).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Today's attendance");
    const row = page.getByRole("table", { name: "Running batches and today's register" }).getByRole("row").filter({ hasText: seed!.batch.code });
    await expect(row).toContainText("3 of 4 marked");
    await expect(row).toContainText("Pipe welder 6G");
    await expect(row.getByTestId("take-attendance")).toHaveAttribute("href", `${batchPath("/attendance")}?date=${batchDate(0)}`);
    await expectAccessible(page, ADMIN_MAIN);
    expect(errors(), "server errors").toEqual([]);
    await page.context().close();
  });

  test("staff schedule the batch's trade test, record and publish results; the course result follows", async ({ browser, baseURL }) => {
    test.setTimeout(420_000);
    const [own, second, third] = seed!.trainees;
    const { booked } = seed!;
    const page = await pageAs(browser, baseURL, "admin", batchPath("/trade-test"));
    const errors = watchServerErrors(page);
    const form = page.getByTestId("schedule-trade-tests-form");
    await expect(form.getByRole("checkbox")).toHaveCount(4);
    await form.getByLabel("Date and time").fill(`${batchDate(1)}T10:00`);
    await chooseOption(page, "Assessment centre", new RegExp(seed!.centre.name), form);
    await form.getByRole("button", { name: "Schedule trade tests" }).click();
    await expectToast(page, "4 trade tests scheduled; trainees are told by notification.");

    const grid = page.getByTestId("trade-test-results");
    await expect(grid.getByTestId("result-row")).toHaveCount(4);
    await grid.getByLabel(`Result for ${own.name}`).selectOption("pass");
    await grid.getByLabel(`Score for ${own.name}`, { exact: true }).fill("82");
    await grid.getByLabel(`Maximum score for ${own.name}`, { exact: true }).fill("100");
    await grid.getByLabel(`Result for ${second.name}`).selectOption("fail");
    await grid.getByLabel(`Result for ${third.name}`).selectOption("retest");
    await grid.getByLabel(`Result for ${booked.name}`).selectOption("pass");
    await grid.getByRole("checkbox", { name: "Publish results to trainees" }).check();
    await grid.getByRole("button", { name: "Save results" }).click();
    await expectToast(page, "4 results saved, 4 published. 3 course results updated.");

    const tests = page.getByRole("table", { name: "Final trade test of each trainee" });
    await expect(tests.getByRole("row").filter({ hasText: own.name })).toContainText("Pass");
    await expect(tests.getByRole("row").filter({ hasText: own.name })).toContainText("82 / 100");
    await expect(tests.getByRole("row").filter({ hasText: second.name })).toContainText("Not passed");
    await expectAccessible(page, ADMIN_MAIN);

    // The failed trainee is offered a retest; the passed ones are skipped.
    const picks = page.getByTestId("schedule-trade-tests-form");
    await expect(picks.getByRole("checkbox", { name: new RegExp(second.name) })).toBeEnabled();
    await expect(picks.getByText(`${second.name}`).locator("..")).toContainText("Retest");
    await expect(picks.getByRole("checkbox", { name: new RegExp(own.name) })).toBeDisabled();

    await tabs(page).getByRole("link", { name: "Overview" }).click();
    await expect(learnerRow(page, own.name)).toContainText("Passed");
    await expect(learnerRow(page, booked.name)).toContainText("Passed");
    await expect(learnerRow(page, second.name)).toContainText("Failed");
    expect((await enrolmentOf(seed!.batch.id, third.candidateId))?.resultStatus).toBe("pending");
    expect(errors(), "server errors").toEqual([]);
    await page.context().close();
  });

  test("staff make an approved certificate of attendance for a completed trainee and print it", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const [own, second] = seed!.trainees;
    const page = await pageAs(browser, baseURL, "admin", batchPath());
    const errors = watchServerErrors(page);
    await learnerRow(page, own.name).getByRole("button", { name: "Complete" }).click();
    await expect(learnerRow(page, own.name)).toContainText("Completed");

    await tabs(page).getByRole("link", { name: "Attendance" }).click();
    const form = page.getByTestId("attendance-certificates-form");
    const ownRow = form.getByTestId("certificate-row").filter({ hasText: own.name });
    await expect(ownRow).toContainText("2 of 2 class days (100%)");
    await expect(ownRow.getByRole("checkbox")).toBeChecked();
    const secondRow = form.getByTestId("certificate-row").filter({ hasText: second.name });
    await expect(secondRow.getByRole("checkbox")).toBeDisabled();
    await expect(secondRow).toContainText("Certificates of attendance are made when the trainee or the batch has completed.");
    await form.getByRole("checkbox", { name: /Approve them now/ }).check();
    await form.getByRole("button", { name: "Make certificates of attendance" }).click();
    await expectToast(page, "1 certificate of attendance made, 1 approved.");
    await expect(page.getByTestId("certificate-row").filter({ hasText: own.name })).toContainText("Approved");

    const print = page.getByTestId("print-attendance-certificates");
    await expect(print).toContainText("Print approved (1)");
    await expectPdf(page, (await print.getAttribute("href"))!);
    await expectAccessible(page, ADMIN_MAIN);
    expect(errors(), "server errors").toEqual([]);
    await page.context().close();
  });

  test("the trainee sees their timetable, days, trade test and certificate in English, Hindi and Telugu, and only their own", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const [own, second] = seed!.trainees;
    const path = `/talent/training/enrolments/${own.enrolmentId}`;
    const page = await pageAs(browser, baseURL, "candidate", path);
    const errors = watchServerErrors(page);
    const panel = page.locator("#batch-days");
    await expect(panel.getByRole("heading", { name: "Timetable and attendance" })).toBeVisible();
    await expect(panel).toContainText("Pipe welder 6G");
    await expect(panel).toContainText(MON_TO_SAT);
    await expect(panel).toContainText(/9:00\s*am to 1:00\s*pm/i);
    await expect(panel.getByTestId("batch-days-summary")).toHaveText("You came to class on 2 of 2 days (100%)");
    const days = panel.getByRole("table", { name: "Your attendance by day" });
    await expect(days.getByRole("row")).toHaveCount(3);
    await expect(days).toContainText("Late");
    await expect(days).toContainText("Present");
    const tradeTest = panel.getByTestId("batch-trade-test");
    await expect(tradeTest).toContainText("Passed");
    await expect(tradeTest.getByRole("link", { name: "Practise for your trade test" })).toHaveAttribute("href", "/practice-tests/welder");
    await expect(panel.getByTestId("batch-attendance-certificate")).toContainText("Your certificate of attendance is ready.");
    await expectAccessible(page);

    for (const [locale, heading] of [
      ["hi", "समय-सारणी और उपस्थिति"],
      ["te", "టైమ్‌టేబుల్ మరియు హాజరు"],
    ] as const) {
      await page.context().addCookies([{ name: "vsg_locale", value: locale, url: new URL(page.url()).origin }]);
      await page.reload();
      await expect(panel.getByRole("heading", { name: heading })).toBeVisible();
      await expect(panel).not.toContainText("batchDays.");
    }
    await page.context().addCookies([{ name: "vsg_locale", value: "en", url: new URL(page.url()).origin }]);

    // Someone else's enrolment is not found.
    await expectNotFoundPage(page, `/talent/training/enrolments/${second.enrolmentId}`);
    expect(errors(), "server errors").toEqual([]);
    await page.context().close();
  });

  test("switched off: the tabs, timetable card, menu item, pages and trainee panel are gone; on again, they are back", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const staff = await pageAs(browser, baseURL, "admin", batchPath());
    const trainee = await pageAs(browser, baseURL, "candidate", `/talent/training/enrolments/${seed!.trainees[0].enrolmentId}`);
    await expect(tabs(staff)).toBeVisible();
    await expect(trainee.locator("#batch-days")).toBeVisible();
    try {
      await switchFeature("training.batch_attendance", false);
      await staff.reload();
      await expect(staff.getByRole("heading", { level: 1 })).toHaveText(seed!.batch.title);
      await expect(tabs(staff)).toHaveCount(0);
      await expect(staff.getByTestId("batch-timetable")).toHaveCount(0);
      await expect(menuLink(staff)).toHaveCount(0);
      await expectNotFoundPage(staff, batchPath("/attendance"));
      await expectNotFoundPage(staff, batchPath("/trade-test"));
      await expectNotFoundPage(staff, batchPath("/learners"));
      await expectNotFoundPage(staff, TODAY_PAGE);
      expect((await staff.request.get(batchPath("/attendance-sheet"))).status()).toBe(404);
      expect((await staff.request.get(batchPath("/attendance-certificates"))).status()).toBe(404);
      await trainee.reload();
      await expect(trainee.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(trainee.locator("#batch-days")).toHaveCount(0);
    } finally {
      await switchFeature("training.batch_attendance", true);
    }
    await staff.goto(batchPath("/attendance"));
    await expect(staff.getByTestId("day-register")).toBeVisible();
    await expect(menuLink(staff)).toBeVisible();
    await staff.context().close();
    await trainee.context().close();
  });
});

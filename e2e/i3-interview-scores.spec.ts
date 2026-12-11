import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { dismissConsentBanner, openDialog, signInAs, watchServerErrors } from "./admin-ops-helpers";
import { expectNotFound } from "./employer-helpers";
import {
  bookingResult,
  cleanupScoreData,
  cvStatus,
  EMPLOYER_NAME,
  ensureFeatureOn,
  featureEnabled,
  printedLogs,
  queuedAlerts,
  seedScoreData,
  sheetIdOf,
  STAFF_NOTE,
  type ScoreSeed,
} from "./i3-interview-scores-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials, signInWith, type A11yOptions, type Role } from "./support";
import { waitForAnimations } from "./talent-helpers";

/**
 * Employer interviewer score sheets (ops.interview_scores), desktop only:
 * - Staff open an interview day (seeded for today: four individual bookings, one travel-agency booking for three seats,
 *   and the first person's CV under the same name and number), set up the sheet (Communication unticked, their own
 *   "Reads drawings" added) and share one private link.
 * - The interviewer opens the link without an account: four people as "Candidate N" with name and trade, never a phone
 *   number, email, staff note or the group booking. A decision without every score is refused with the missing ones
 *   named; Save and next goes to Candidate 2.
 * - Staff see the scores, averages, decisions, note and interviewer; the alert is queued with counts only. Apply sets
 *   the booking result (Selected also moves the linked CV), and a later change by the interviewer shows as "Changed
 *   since applied". The day's card and the requirement page count the results.
 * - An Employer Portal member of the requirement's company scores from their requirement page; another company gets
 *   404; staff type in a paper sheet.
 * - Print pages: blank sheets (one person per page, spare sheets, no scores) and filled ones; staff without
 *   recruitment.assessments are refused and guests are sent to sign in.
 * - Share again and Stop link end every older copy (forged links 404); with the switch off the cards and pages are
 *   gone, and it is always switched back on.
 * The tests run in order in one worker and share the day the first one sets up. Test data lives in the LOCAL database
 * and is removed at the end.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const SWITCH = "ops.interview_scores";
/**
 * Command Centre and Employer Portal pages are scanned inside <main>: the shared top bar's notification bell (badge
 * "9+" for busy accounts) fails axe's label-content-name-mismatch, which is not this feature's markup.
 */
const MAIN_ONLY: A11yOptions = { include: ["main#main-content"] };

/** What the sheet scores once staff set it up: the library without Communication, plus their own criterion. */
const CRITERIA = ["trade_skill", "safety", "experience", "attitude", "custom_1"] as const;
const CUSTOM_LABEL = "Reads drawings";
/** Scores per person in CRITERIA order, and the average the pages show. */
const SHEET_1 = { scores: [5, 4, 4, 5, 4], average: "4.4" };
const SHEET_2 = { scores: [3, 3, 2, 4, 3], average: "3.0" };
const SHEET_3 = { scores: [2, 2, 3, 2, 2], average: "2.2" };
const SHEET_4 = { scores: [4, 3, 3, 4, 4], average: "3.6" };
const PANEL = "E2E Panel Lead";
const PAPER_PANEL = "E2E Paper Panel";
const PORTAL_NAME = "E2E Employer Owner";
const NOTE_1 = "Clean root pass on the six-inch pipe; can join next month.";

let seed: ScoreSeed | null = null;
/** The interviewer's first link (/interview-scores/<token>), shared in the first test. */
let firstLink = "";
/** The link made by "Share again" in the Stop link test. */
let secondLink = "";
/** The Employer Portal sheet page (/employer/requirements/<id>/interview-scores/<sheetId>). */
let portalSheetPath = "";
/** Set while the switch test has the feature off, so afterAll switches it back on if the test could not. */
let switchedOff = false;

const dayPath = () => `/admin/bookings/${seed!.slot.id}`;
const scoresPath = () => `${dayPath()}/scores`;
const portalRequirementPath = () => `/employer/requirements/${seed!.requirement.id}`;

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

/** The interviewer: a fresh browser context with no session (the link is the only credential). */
async function guestPage(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  return context.newPage();
}

/** React has hydrated the element (its props are attached), so a click runs its handler instead of a plain submit. */
async function hydrated(locator: Locator): Promise<void> {
  await expect.poll(() => locator.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps$"))), { timeout: 60_000 }).toBe(true);
}

/** Axe on a settled page: toasts gone (they fade over the content) and entrance animations finished. */
async function expectAccessible(page: Page, opts: A11yOptions = {}): Promise<void> {
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
  await waitForAnimations(page);
  await expectNoA11yViolations(page, opts);
}

/** A criterion's radio for one score (visually hidden inside its large label). */
const scoreInput = (scope: Page | Locator, key: string, value: number): Locator => scope.getByTestId(`score-picker-${key}`).locator(`input[value="${value}"]`);

/** Choose a 1 to 5 score: the label is the target people tap. */
async function giveScore(scope: Page | Locator, key: string, value: number): Promise<void> {
  await scope.getByTestId(`score-picker-${key}`).locator(`label:has(> input[value="${value}"])`).click();
  await expect(scoreInput(scope, key, value)).toBeChecked();
}

async function giveScores(scope: Page | Locator, values: readonly number[]): Promise<void> {
  for (const [i, key] of CRITERIA.entries()) await giveScore(scope, key, values[i]!);
}

const decision = (scope: Page | Locator, label: "Selected" | "Hold" | "Not selected" | "Not decided yet"): Locator => scope.getByRole("radio", { name: label, exact: true });
const formError = (page: Page): Locator => page.locator('[data-slot="form-error-alert"]');
const resultsTable = (page: Page): Locator => page.getByRole("table", { name: "Interview scores, one row per person" });
const resultRow = (page: Page, n: number): Locator => resultsTable(page).getByRole("row").filter({ hasText: `Candidate ${n}: ${seed!.people[n - 1]!.name}` });
const sharePanel = (page: Page): Locator => page.getByTestId("score-share");
const dayCard = (page: Page): Locator => page.getByRole("region", { name: "Employer score sheet" });
const portalCard = (page: Page): Locator => page.getByRole("region", { name: "Interview score sheets" });
const requirementCard = (page: Page): Locator => page.getByRole("region", { name: "Interview scores" });
const listedPeople = (page: Page): Locator => page.getByTestId("score-sheet-person");

/** The link's last four characters changed: a forged token. */
const forged = (link: string): string => `${link.slice(0, -4)}${link.endsWith("AAAA") ? "BBBB" : "AAAA"}`;

/** Issue the current link with "Copy link" and return its path (/interview-scores/<token>). */
async function copyLink(page: Page): Promise<string> {
  const value = page.locator("#score-link-value");
  const button = page.getByTestId("score-link");
  await hydrated(button);
  await expect(async () => {
    if (!(await value.isVisible())) await button.click({ timeout: 5_000 });
    await expect(value).toHaveValue(/\/interview-scores\/[^/\s]+$/, { timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  return new URL(await value.inputValue()).pathname;
}

/** Click a button that asks first (AlertDialog) and confirm. */
async function confirmWith(page: Page, trigger: Locator, title: string, label: string): Promise<void> {
  await hydrated(trigger);
  await trigger.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(title);
  await dialog.getByRole("button", { name: label, exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Page text without spaces, to look for phone numbers however they are formatted. */
async function bodyText(page: Page): Promise<string> {
  return (await page.locator("body").innerText()).replace(/\s+/g, " ");
}

/** Nothing the employer may not see: phone numbers, the group booking, staff notes, emails, booking and CV codes. */
async function expectEmployerSafe(page: Page): Promise<void> {
  const s = seed!;
  const text = await bodyText(page);
  const digits = text.replace(/\D/g, "");
  for (const p of [...s.people, s.group]) expect(digits, `phone of ${p.name}`).not.toContain(p.phone.slice(-10));
  expect(text).not.toContain(s.group.name);
  expect(text).not.toContain(s.group.organizationName);
  expect(text).not.toContain(STAFF_NOTE);
  expect(text).not.toContain(s.people[1].email!);
  expect(text).not.toMatch(/VSG-BKG-|VSG-CV-/);
}

test.describe("employer interviewer score sheets", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  for (const role of ["ops", "content", "employer", "admin"] as const) test.skip(!hasCredentials(role), missingCredentials(role));
  test.skip(!process.env.E2E_EMPLOYER_ORG_ID, "E2E_EMPLOYER_ORG_ID not set (run npm run db:seed:e2e and source the env file)");
  test.use({ viewport: DESKTOP, actionTimeout: 60_000, navigationTimeout: 180_000 });
  // In order, in one worker: later tests use the sheet the first one sets up, and the last turns the switch off.
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    expect(await featureEnabled(SWITCH), `${SWITCH} must be on in the local database`).toBe(true);
    expect(await featureEnabled("ops.interview_days"), "ops.interview_days must be on in the local database").toBe(true);
    seed = await seedScoreData(process.env.E2E_EMPLOYER_ORG_ID!);
  });

  test.afterAll(async () => {
    if (switchedOff) await ensureFeatureOn(SWITCH);
    await cleanupScoreData(seed);
  });

  test("staff set up the sheet and share one link; the interviewer scores without an account", async ({ page, browser, baseURL }) => {
    test.setTimeout(900_000);
    const s = seed!;
    const [first, second] = s.people;
    const serverErrors = watchServerErrors(page);

    await test.step("the interview day's card offers to set up a score sheet", async () => {
      await signInAs(page, "ops", dayPath());
      const card = dayCard(page);
      await expect(card).toContainText("Let the employer's interviewer score each person from 1 to 5");
      await expect(card.getByTestId("scores-print-blank")).toHaveCount(0);
      await expect(card.getByTestId("scores-open")).toHaveText("Set up score sheet");
      await card.getByTestId("scores-open").click();
      await page.waitForURL((u) => u.pathname === scoresPath(), { timeout: 180_000 });
      await expect(page.getByRole("heading", { level: 1, name: "Employer score sheets" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Private link for the interviewer" })).toContainText("Set up the score sheet first.");
    });

    await test.step("staff untick Communication, add their own criterion and set the sheet up", async () => {
      const order = page.getByTestId("criteria-order");
      await expect(order.getByRole("listitem")).toHaveText([/Trade skill/, /Safety/, /Relevant experience/, /Communication/, /Attitude and discipline/]);
      const communication = page.getByTestId("criterion-communication");
      await hydrated(communication);
      await communication.uncheck();
      await expect(order.getByRole("listitem")).toHaveCount(4);
      await expect(order).not.toContainText("Communication");
      await page.getByTestId("criterion-add-custom").click();
      await page.getByTestId("criterion-label-custom_1").fill(CUSTOM_LABEL);
      await expect(order.getByRole("listitem")).toHaveCount(5);
      await page.getByTestId("criteria-save").click();
      await expect(page.getByText("Score sheet set up. Share the link with the employer when you are ready.")).toBeVisible();
      const results = page.getByRole("region", { name: "Results (4)" });
      await expect(results).toContainText("Scored 0 of 4 · Selected 0 · Hold 0 · Not selected 0");
      for (let n = 1; n <= 4; n++) await expect(resultRow(page, n)).toContainText("Not scored");
      // The travel agency's booking is never on the sheet.
      await expect(page.getByText(s.group.name)).toHaveCount(0);
      await expect(page.getByTestId("criteria-save")).toHaveText("Save criteria");
      await expect(page.getByTestId("criterion-label-custom_1")).toHaveValue(CUSTOM_LABEL);
    });

    firstLink = await test.step("staff share the link and copy it; WhatsApp goes to the requirement's contact", async () => {
      await expect(sharePanel(page).getByText(/^(Link: ?)?Not shared yet$/)).toBeVisible();
      const share = page.getByTestId("score-share-link");
      await expect(share).toHaveText("Share link");
      await hydrated(share);
      await share.click();
      await expect(page.getByText("Link ready. Copy it and send it to the interviewer.")).toBeVisible();
      await expect(sharePanel(page).getByText(/^(Link: ?)?Link open$/)).toBeVisible();
      await expect(sharePanel(page)).toContainText("Works until");
      const link = await copyLink(page);
      const whatsapp = sharePanel(page).getByRole("link", { name: "Send on WhatsApp" });
      await expect(whatsapp).toHaveAttribute("href", new RegExp(`^https://wa\\.me/${s.requirement.contactPhone.replace(/\D/g, "")}\\?text=`));
      return link;
    });

    const employer = await guestPage(browser, baseURL);
    const employerErrors = watchServerErrors(employer);

    await test.step("the interviewer sees the four people with name and trade only, on a private page", async () => {
      const response = await employer.goto(firstLink);
      expect(response?.status()).toBe(200);
      await dismissConsentBanner(employer);
      await expect(employer.getByRole("heading", { level: 1, name: s.slot.title })).toBeVisible();
      await expect(listedPeople(employer)).toHaveCount(4);
      for (const [i, p] of s.people.entries()) await expect(listedPeople(employer).nth(i)).toContainText(`Candidate ${i + 1}: ${p.name}`);
      await expect(listedPeople(employer).first()).toContainText(s.slot.trade);
      await expect(listedPeople(employer).first()).toContainText("Not scored");
      await expect(employer.getByTestId("score-sheet-summary")).toHaveText("Scored 0 of 4 · Selected 0 · Hold 0 · Not selected 0");
      await expect(employer.getByText(EMPLOYER_NAME, { exact: true })).toBeVisible();
      await expect(employer.getByTestId("score-sheet-privacy")).toHaveText(
        "Your scores are shared only with Venkat Sai Global staff, never with the workers. Venkat Sai Global never charges workers a placement fee.",
      );
      await expectEmployerSafe(employer);
      await expect(employer).toHaveTitle(/^Interview score sheet/);
      await expect(employer.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
      await expect(employer.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
      await expectAccessible(employer);
    });

    await test.step("a decision needs every score: the missing ones are named and what was typed stays", async () => {
      await listedPeople(employer).first().click();
      await employer.waitForURL((u) => u.pathname === `${firstLink}/1`);
      await expect(employer.getByRole("heading", { level: 1, name: `Candidate 1: ${first.name}` })).toBeVisible();
      await expect(employer.getByRole("group", { name: CUSTOM_LABEL })).toBeVisible();
      await expect(employer.getByRole("group", { name: "Communication" })).toHaveCount(0);
      await expect(decision(employer, "Not decided yet")).toBeChecked();
      const save = employer.getByTestId("score-save");
      await hydrated(save);
      await giveScore(employer, "trade_skill", SHEET_1.scores[0]!);
      await decision(employer, "Selected").check();
      await employer.getByLabel("Note (optional)").fill(NOTE_1);
      await employer.getByLabel("Your name", { exact: true }).fill(PANEL);
      await save.click();
      await expect(formError(employer)).toContainText("Please fix the following");
      await expect(employer.getByTestId("score-picker-safety")).toContainText("Score Safety before you choose a decision");
      await expect(employer.getByTestId("score-picker-custom_1")).toContainText(`Score ${CUSTOM_LABEL} before you choose a decision`);
      await expect(employer.getByTestId("score-picker-trade_skill")).not.toContainText("before you choose a decision");
      await expect(employer.getByTestId("score-picker-safety")).toHaveAttribute("aria-invalid", "true");
      await expect(scoreInput(employer, "trade_skill", SHEET_1.scores[0]!)).toBeChecked();
      await expect(decision(employer, "Selected")).toBeChecked();
      await expect(employer.getByLabel("Note (optional)")).toHaveValue(NOTE_1);
      await expectAccessible(employer);
    });

    await test.step("with every score Selected is saved, and Save and next opens Candidate 2", async () => {
      await giveScores(employer, SHEET_1.scores);
      await employer.getByTestId("score-save-next").click();
      await employer.waitForURL((u) => u.pathname === `${firstLink}/2`);
      await expect(employer.getByRole("heading", { level: 1, name: `Candidate 2: ${second.name}` })).toBeVisible();
      await expect(formError(employer)).toHaveCount(0);
    });

    await test.step("Candidate 2 gets Hold", async () => {
      const save = employer.getByTestId("score-save");
      await hydrated(save);
      await giveScores(employer, SHEET_2.scores);
      await decision(employer, "Hold").check();
      await employer.getByLabel("Your name", { exact: true }).fill(PANEL);
      await save.click();
      await expect(employer.getByTestId("score-saved")).toHaveText("Candidate 2 saved. You can change it while this link works.");
    });

    await test.step("the list shows the decisions and the averages", async () => {
      await employer.getByRole("link", { name: "Back to the list" }).click();
      await employer.waitForURL((u) => u.pathname === firstLink);
      await expect(employer.getByTestId("score-sheet-summary")).toHaveText("Scored 2 of 4 · Selected 1 · Hold 1 · Not selected 0");
      await expect(listedPeople(employer).nth(0)).toContainText(`Average ${SHEET_1.average}`);
      await expect(listedPeople(employer).nth(0)).toContainText("Selected");
      await expect(listedPeople(employer).nth(1)).toContainText(`Average ${SHEET_2.average}`);
      await expect(listedPeople(employer).nth(1)).toContainText("Hold");
      await expect(listedPeople(employer).nth(2)).toContainText("Not scored");
    });

    await test.step("forged links and unknown candidate numbers give 404", async () => {
      expect((await employer.request.get(forged(firstLink))).status()).toBe(404);
      expect((await employer.request.get(`${forged(firstLink)}/1`)).status()).toBe(404);
      expect((await employer.request.get("/interview-scores/not-a-real-token")).status()).toBe(404);
      expect((await employer.request.get(`${firstLink}/9`)).status()).toBe(404);
      expect((await employer.request.get(`${firstLink}/0`)).status()).toBe(404);
    });

    expect(employerErrors()).toEqual([]);
    await employer.context().close();
    expect(serverErrors()).toEqual([]);
  });

  test("staff see the results, apply decisions with one click and see when the employer changes one", async ({ page, browser, baseURL }) => {
    test.skip(!firstLink, "needs the link from the first test");
    test.setTimeout(900_000);
    const s = seed!;
    const [first, second] = s.people;
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", scoresPath());

    await test.step("each person's scores, average, decision, note and interviewer", async () => {
      const row1 = resultRow(page, 1);
      await expect(row1.getByRole("definition")).toHaveText(SHEET_1.scores.map(String));
      await expect(row1.getByRole("term")).toHaveText(["Trade skill", "Safety", "Relevant experience", "Attitude and discipline", CUSTOM_LABEL]);
      await expect(row1).toContainText(SHEET_1.average);
      await expect(row1).toContainText("Selected");
      await expect(row1).toContainText(NOTE_1);
      await expect(row1).toContainText(`${PANEL} · Employer (link)`);
      const row2 = resultRow(page, 2);
      await expect(row2.getByRole("definition")).toHaveText(SHEET_2.scores.map(String));
      await expect(row2).toContainText(SHEET_2.average);
      await expect(row2).toContainText("Hold");
      await expect(resultRow(page, 3)).toContainText("Not scored");
      await expect(resultRow(page, 3)).toContainText("Not decided");
      await expect(page.getByRole("region", { name: "Results (4)" })).toContainText("Scored 2 of 4 · Selected 1 · Hold 1 · Not selected 0");
      await expect(page.getByTestId("criteria-locked")).toContainText("Scores were saved on this sheet, so the criteria cannot change.");
      await expect(page.getByTestId("criteria-editor")).toHaveCount(0);
    });

    await test.step("the alert for staff is queued with counts only: no names, scores, notes or the link", async () => {
      const sheetId = await sheetIdOf(s.slot.id);
      expect(sheetId).not.toBeNull();
      const alerts = await queuedAlerts(sheetId!);
      // One per sheet per 10 minutes: two saves a moment apart may fall either side of a boundary.
      expect(alerts.length).toBeGreaterThanOrEqual(1);
      expect(alerts.length).toBeLessThanOrEqual(2);
      const payload = JSON.stringify(alerts);
      expect(payload).toContain("interview_scores.submitted");
      expect(payload).toContain(s.slot.code);
      expect(payload).toContain(`/admin/bookings/${s.slot.id}/scores`);
      for (const p of s.people) expect(payload).not.toContain(p.name);
      expect(payload).not.toContain(NOTE_1);
      expect(payload).not.toContain(PANEL);
      expect(payload).not.toContain(firstLink.split("/").pop()!);
    });

    await test.step("Apply on Candidate 1 sets the booking result to Selected and moves the linked CV", async () => {
      const row1 = resultRow(page, 1);
      const apply = row1.getByTestId("apply-decision");
      await expect(apply).toContainText(`Also move CV ${s.cv.code} to Selected`);
      await expect(apply.getByTestId("apply-move-cv")).toBeChecked();
      const button = apply.getByTestId("apply-decision-button");
      await expect(button).toHaveText("Apply: Selected for Candidate 1");
      await hydrated(button);
      await button.click();
      await expect(page.getByText(`Booking result set to Selected. CV ${s.cv.code} moved to Selected.`)).toBeVisible();
      await expect(row1.getByText("Applied", { exact: true })).toBeVisible();
      await expect(row1.getByTestId("apply-decision")).toHaveCount(0);
      expect(await bookingResult(first.id)).toEqual({ outcome: "selected", status: "attended" });
      expect(await cvStatus(s.cv.id)).toBe("selected");
    });

    await test.step("the person's name opens the CV, which now shows the Selected stage", async () => {
      await resultRow(page, 1).getByRole("link", { name: first.name }).click();
      await page.waitForURL((u) => u.pathname === `/admin/cv-submissions/${s.cv.id}`, { timeout: 180_000 });
      await expect(page.getByTestId("stage-history")).toContainText("Selected");
      await page.goto(scoresPath());
    });

    await test.step("Apply on Candidate 2 sets the booking result to Waiting list (no CV to move)", async () => {
      const row2 = resultRow(page, 2);
      await expect(row2.getByTestId("apply-move-cv")).toHaveCount(0);
      const button = row2.getByTestId("apply-decision-button");
      await expect(button).toHaveText("Apply: Hold for Candidate 2");
      await hydrated(button);
      await button.click();
      await expect(page.getByText("Booking result set to Waiting list.")).toBeVisible();
      await expect(row2.getByText("Waiting list", { exact: true })).toBeVisible();
      await expect(row2.getByText("Applied", { exact: true })).toBeVisible();
      expect(await bookingResult(second.id)).toEqual({ outcome: "waitlisted", status: "attended" });
    });

    await test.step("the interviewer changes Candidate 2 to Not selected on the link", async () => {
      const employer = await guestPage(browser, baseURL);
      await employer.goto(`${firstLink}/2`);
      await dismissConsentBanner(employer);
      await expect(decision(employer, "Hold")).toBeChecked();
      await expect(employer.getByLabel("Your name", { exact: true })).toHaveValue(PANEL);
      await expect(scoreInput(employer, "experience", SHEET_2.scores[2]!)).toBeChecked();
      const save = employer.getByTestId("score-save");
      await hydrated(save);
      await decision(employer, "Not selected").check();
      await save.click();
      await expect(employer.getByTestId("score-saved")).toHaveText("Candidate 2 saved. You can change it while this link works.");
      await employer.context().close();
    });

    await test.step("staff see Changed since applied; the booking result stays until they apply again", async () => {
      await page.reload();
      const row2 = resultRow(page, 2);
      await expect(row2).toContainText("Not selected");
      await expect(row2).toContainText("Changed since applied");
      await expect(row2.getByTestId("apply-decision-button")).toHaveText("Apply the new decision: Not selected for Candidate 2");
      await expect(row2.getByText("Waiting list", { exact: true })).toBeVisible();
      expect((await bookingResult(second.id))?.outcome).toBe("waitlisted");
      await expectAccessible(page, MAIN_ONLY);
    });

    await test.step("the interview day's card counts the scores and the decision waiting to be applied", async () => {
      await page.goto(dayPath());
      const card = dayCard(page);
      await expect(card.getByTestId("scores-card")).toContainText("Scored 2 of 4 · Selected 1 · Hold 0 · Not selected 1");
      await expect(card).toContainText("1 decision is waiting to be applied to the results.");
      await expect(card.getByText(/^(Link: ?)?Link open$/)).toBeVisible();
      await expect(card.getByTestId("scores-open")).toHaveText("Open score sheets");
      await expect(card.getByTestId("scores-print-blank")).toBeVisible();
    });

    await test.step("the requirement page shows the day, the averages per criterion and who was scored", async () => {
      await page.goto(`/admin/requirements/${s.requirement.id}`);
      const card = requirementCard(page);
      await expect(card.getByRole("link", { name: new RegExp(s.slot.title) }).first()).toHaveAttribute("href", scoresPath());
      await expect(card).toContainText("Scored 2 of 4 · Selected 1 · Hold 0 · Not selected 1");
      await expect(card.getByRole("term")).toHaveText(["Trade skill", "Safety", "Relevant experience", "Attitude and discipline", CUSTOM_LABEL]);
      await expect(card.getByRole("definition")).toHaveText(["4.0 (2)", "3.5 (2)", "3.0 (2)", "4.5 (2)", "3.5 (2)"]);
      const people = card.getByRole("table", { name: "People scored on this requirement's interview days" }).getByRole("row");
      await expect(people.filter({ hasText: first.name })).toContainText(SHEET_1.average);
      await expect(people.filter({ hasText: second.name })).toContainText("Changed since applied");
    });

    expect(serverErrors()).toEqual([]);
  });

  test("Employer Portal members score from their requirement page, other companies get 404, staff type in a paper sheet", async ({ page, browser, baseURL }) => {
    test.skip(!firstLink, "needs the sheet from the first test");
    test.setTimeout(900_000);
    const s = seed!;
    const third = s.people[2];
    const fourth = s.people[3];
    const serverErrors = watchServerErrors(page);

    const employer = await pageAs(browser, baseURL, "employer", portalRequirementPath());
    const employerErrors = watchServerErrors(employer);

    await test.step("the requirement page lists the open score sheet", async () => {
      const card = portalCard(employer);
      await expect(card).toContainText(s.slot.title);
      await expect(card).toContainText("Scored 2 of 4");
      await expect(card).toContainText("open until");
      await card.getByTestId("portal-score-open").click();
      await employer.waitForURL(new RegExp(`/employer/requirements/${s.requirement.id}/interview-scores/${UUID}$`), { timeout: 180_000 });
      portalSheetPath = new URL(employer.url()).pathname;
    });

    await test.step("the sheet shows the people as on the link, without contact details", async () => {
      await expect(employer.getByRole("heading", { level: 1, name: s.slot.title })).toBeVisible();
      await expect(employer.getByRole("region", { name: "People (4)" })).toContainText("Scored 2 of 4 · Selected 1 · Hold 0 · Not selected 1");
      await expect(listedPeople(employer)).toHaveCount(4);
      await expectEmployerSafe(employer);
      await expect(employer.getByRole("link", { name: "Back to the requirement" })).toHaveAttribute("href", portalRequirementPath());
      await expectAccessible(employer, MAIN_ONLY);
    });

    await test.step("the member scores Candidate 3 Not selected without typing a name", async () => {
      await listedPeople(employer).nth(2).click();
      await employer.waitForURL((u) => u.pathname === `${portalSheetPath}/3`, { timeout: 180_000 });
      await expect(employer.getByRole("heading", { level: 1, name: `Candidate 3: ${third.name}` })).toBeVisible();
      await expect(employer.getByLabel("Your name (optional)")).toHaveValue("");
      const save = employer.getByTestId("score-save");
      await hydrated(save);
      await giveScores(employer, SHEET_3.scores);
      await decision(employer, "Not selected").check();
      await save.click();
      await expect(employer.getByTestId("score-saved")).toHaveText("Candidate 3 saved. You can change it while the score sheet is open.");
    });

    await test.step("another company's member gets 404 for the sheet and the person", async () => {
      const email = process.env.E2E_OTHER_EMPLOYER_EMAIL;
      const password = process.env.E2E_OTHER_EMPLOYER_PASSWORD;
      if (!email || !password) {
        test.info().annotations.push({ type: "not checked", description: "E2E_OTHER_EMPLOYER_EMAIL / _PASSWORD not set" });
        return;
      }
      const context = await browser.newContext({ baseURL, viewport: DESKTOP });
      const other = await context.newPage();
      await signInWith(other, { email, password }, { returnTo: "/employer" });
      // The portal's not-found page (the status stays 200 once the requirement's loading skeleton has streamed).
      for (const path of [portalSheetPath, `${portalSheetPath}/3`, portalRequirementPath()]) {
        await expectNotFound(other, path);
        await expect(other.getByText(third.name)).toHaveCount(0);
        await expect(other.getByText(s.slot.title)).toHaveCount(0);
      }
      await context.close();
    });

    await test.step("staff type in Candidate 4's paper sheet; the portal score shows the member's name", async () => {
      await signInAs(page, "ops", scoresPath());
      const row4 = resultRow(page, 4);
      await openDialog(page, row4.getByTestId("staff-score-open"));
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("heading", { name: `Candidate 4: ${fourth.name}` })).toBeVisible();
      await giveScores(dialog, SHEET_4.scores);
      await decision(dialog, "Hold").check();
      await dialog.getByLabel("Interviewer's name on the sheet (optional)").fill(PAPER_PANEL);
      await dialog.getByTestId("score-save").click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText("Candidate 4 saved.")).toBeVisible();
      await expect(row4).toContainText(`${PAPER_PANEL} · Typed in by staff`);
      await expect(row4).toContainText(SHEET_4.average);
      const row3 = resultRow(page, 3);
      await expect(row3).toContainText(`${PORTAL_NAME} · Employer Portal`);
      await expect(row3).toContainText(SHEET_3.average);
      await expect(page.getByRole("region", { name: "Results (4)" })).toContainText("Scored 4 of 4 · Selected 1 · Hold 1 · Not selected 2");
    });

    expect(employerErrors()).toEqual([]);
    await employer.context().close();
    expect(serverErrors()).toEqual([]);
  });

  test("print pages: blank sheets one person per page without scores, filled sheets with them; others are refused", async ({ page, browser, baseURL, playwright }) => {
    test.skip(!firstLink, "needs the sheet from the first test");
    test.setTimeout(600_000);
    const s = seed!;
    const [first, second] = s.people;
    const serverErrors = watchServerErrors(page);
    const sheets = page.getByTestId("print-score-sheet");

    await test.step("blank sheets: one per person with the name, plus two spare, and no scores", async () => {
      await signInAs(page, "ops", scoresPath());
      await page.getByRole("link", { name: "Print blank sheets" }).first().click();
      await page.waitForURL((u) => u.pathname === `${scoresPath()}/print` && u.searchParams.get("blank") === "1", { timeout: 180_000 });
      await expect(sheets).toHaveCount(6);
      for (let n = 1; n <= 4; n++) await expect(page.getByRole("article", { name: `Candidate ${n}`, exact: true })).toContainText(s.people[n - 1]!.name);
      await expect(page.getByRole("article", { name: "Spare sheet" })).toHaveCount(2);
      await expect(page.locator("#score-sheets .sr-only", { hasText: "(chosen)" })).toHaveCount(0);
      await expect(page.locator("#score-sheets")).not.toContainText("Average");
      await expect(page.locator("#score-sheets")).not.toContainText(NOTE_1);
      const digits = (await page.locator("#score-sheets").innerText()).replace(/\D/g, "");
      for (const p of s.people) expect(digits).not.toContain(p.phone.slice(-10));
      // On paper each sheet ends its page.
      await page.emulateMedia({ media: "print" });
      expect(await sheets.evaluateAll((els) => els.map((el) => getComputedStyle(el).breakAfter))).toEqual(["page", "page", "page", "page", "page", "auto"]);
      await page.emulateMedia({ media: "screen" });
      await expectAccessible(page, MAIN_ONLY);
    });

    await test.step("filled sheets show the saved scores, the decision, the note and the interviewer; the print is logged", async () => {
      const before = await printedLogs(first.id);
      await page.goto(`${scoresPath()}/print`);
      await expect(sheets).toHaveCount(4);
      const sheet1 = page.getByRole("article", { name: "Candidate 1", exact: true });
      await expect(sheet1).toContainText(`Average: ${SHEET_1.average}`);
      await expect(sheet1).toContainText(NOTE_1);
      await expect(sheet1).toContainText(`Interviewer: ${PANEL}`);
      // Five scores and the decision.
      await expect(sheet1.locator(".sr-only", { hasText: "(chosen)" })).toHaveCount(6);
      await expect(page.getByRole("article", { name: "Candidate 2", exact: true })).toContainText(`Average: ${SHEET_2.average}`);
      expect(await printedLogs(first.id)).toBeGreaterThan(before);
    });

    await test.step("the interviewer's link prints blank sheets too", async () => {
      const employer = await guestPage(browser, baseURL);
      await employer.goto(firstLink);
      await dismissConsentBanner(employer);
      await employer.getByRole("link", { name: "Print blank sheets" }).click();
      await employer.waitForURL((u) => u.pathname === `${firstLink}/print` && u.searchParams.get("blank") === "1");
      await expect(employer.getByTestId("print-score-sheet")).toHaveCount(6);
      await expect(employer.locator("#score-sheets .sr-only", { hasText: "(chosen)" })).toHaveCount(0);
      await expectEmployerSafe(employer);
      await employer.goto(`${firstLink}/print`);
      await expect(employer.getByRole("article", { name: "Candidate 2", exact: true })).toContainText(second.name);
      await expect(employer.getByTestId("print-score-sheet")).toHaveCount(4);
      await employer.context().close();
    });

    await test.step("staff without the assessments permission are refused the score pages", async () => {
      const content = await pageAs(browser, baseURL, "content", "/admin");
      for (const path of [scoresPath(), `${scoresPath()}/print`, `${scoresPath()}/print?blank=1`]) {
        const response = await content.goto(path);
        expect(response?.status(), path).toBe(403);
        await expect(content.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
        await expect(content.getByText(first.name)).toHaveCount(0);
      }
      await content.context().close();
    });

    await test.step("guests are sent to sign in", async () => {
      const anonymous = await playwright.request.newContext({ baseURL });
      const response = await anonymous.get(scoresPath(), { maxRedirects: 0 });
      expect(response.status()).toBe(307);
      expect(response.headers()["location"]).toContain(`/sign-in?returnTo=${encodeURIComponent(scoresPath())}`);
      await anonymous.dispose();
    });

    expect(serverErrors()).toEqual([]);
  });

  test("Share again and Stop link end every older copy; forged links 404", async ({ page, browser, baseURL }) => {
    test.skip(!firstLink, "needs the link from the first test");
    test.setTimeout(600_000);
    const s = seed!;
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", scoresPath());

    await test.step("Share again makes a new link and the old one stops working", async () => {
      await confirmWith(page, page.getByTestId("score-share-link"), "Share again with a new link?", "Share again");
      await expect(page.getByText("New link ready. The old link no longer works.")).toBeVisible();
      secondLink = await copyLink(page);
      expect(secondLink).not.toBe(firstLink);
    });

    const employer = await guestPage(browser, baseURL);
    const employerErrors = watchServerErrors(employer);

    await test.step("the old link says it no longer works and shows nobody", async () => {
      await employer.goto(firstLink);
      await dismissConsentBanner(employer);
      await expect(employer.getByRole("heading", { level: 1, name: "This score sheet link no longer works" })).toBeVisible();
      await expect(employer.getByText(s.people[0].name)).toHaveCount(0);
      await employer.goto(`${firstLink}/1`);
      await expect(employer.getByRole("heading", { level: 1, name: "This score sheet link no longer works" })).toBeVisible();
    });

    await test.step("the new link shows everyone's saved scores", async () => {
      await employer.goto(secondLink);
      await expect(listedPeople(employer)).toHaveCount(4);
      await expect(employer.getByTestId("score-sheet-summary")).toHaveText("Scored 4 of 4 · Selected 1 · Hold 1 · Not selected 2");
      await employer.goto(`${secondLink}/4`);
      await expect(decision(employer, "Hold")).toBeChecked();
      await hydrated(employer.getByTestId("score-save"));
    });

    await test.step("Stop link: the page and a save from a form left open are refused", async () => {
      await confirmWith(page, page.getByTestId("score-stop-link"), "Stop this link?", "Stop link");
      await expect(sharePanel(page).getByText(/^(Link: ?)?Link stopped$/)).toBeVisible();
      await expect(page.getByTestId("score-link")).toHaveCount(0);
      // The interviewer still has Candidate 4's form open.
      await decision(employer, "Selected").check();
      await employer.getByTestId("score-save").click();
      await expect(formError(employer)).toContainText("This score sheet link no longer works. Please message Venkat Sai Global for the current link.");
      await employer.reload();
      await expect(employer.getByRole("heading", { level: 1, name: "This score sheet link no longer works" })).toBeVisible();
      await expect(resultRow(page, 4)).toContainText("Hold");
      expect((await employer.request.get(forged(secondLink))).status()).toBe(404);
    });

    await test.step("the Employer Portal follows the link: the card and the sheet are gone", async () => {
      const member = await pageAs(browser, baseURL, "employer", portalRequirementPath());
      await expect(member.getByRole("heading", { level: 1, name: s.requirement.title })).toBeVisible();
      await expect(portalCard(member)).toHaveCount(0);
      await expectNotFound(member, portalSheetPath);
      await expect(member.getByText(s.people[0].name)).toHaveCount(0);
      await member.context().close();
    });

    expect(employerErrors()).toEqual([]);
    await employer.context().close();
    expect(serverErrors()).toEqual([]);
  });

  test("switching score sheets off hides the cards and the pages; switching on brings them back", async ({ page, browser, baseURL }) => {
    test.skip(!secondLink, "needs the sheet from the earlier tests");
    test.setTimeout(900_000);
    const s = seed!;
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", scoresPath());

    const liveLink = await test.step("a live link and the Employer Portal card before switching off", async () => {
      await confirmWith(page, page.getByTestId("score-share-link"), "Share again with a new link?", "Share again");
      await expect(sharePanel(page).getByText(/^(Link: ?)?Link open$/)).toBeVisible();
      const link = await copyLink(page);
      expect((await page.request.get(link)).status()).toBe(200);
      return link;
    });

    const member = await pageAs(browser, baseURL, "employer", portalRequirementPath());
    await expect(portalCard(member)).toBeVisible();

    const toggle = page.getByTestId(`toggle-${SWITCH}`);
    const setSwitch = async (on: boolean) => {
      await page.goto("/admin/settings/modules");
      await expect(toggle).toHaveAttribute("aria-label", /^Employer interviewer score sheets for interview days/);
      if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
        await hydrated(toggle);
        if (!on) switchedOff = true;
        await toggle.click();
        await expect(page.getByText(new RegExp(`^Employer interviewer score sheets for interview days .* switched ${on ? "on" : "off"}$`))).toBeVisible();
      }
      await page.reload();
      await expect(toggle).toHaveAttribute("aria-checked", String(on));
      if (on) switchedOff = false;
    };

    try {
      await setSwitch(false);
      await page.goto(dayPath());
      await expect(page.getByRole("heading", { level: 1, name: s.slot.title })).toBeVisible();
      await expect(page.getByRole("heading", { name: /^People booked/ })).toBeVisible();
      await expect(dayCard(page)).toHaveCount(0);
      // The Command Centre's not-found page (the status stays 200 once the day's loading skeleton has streamed).
      for (const path of [scoresPath(), `${scoresPath()}/print?blank=1`]) {
        await expectNotFound(page, path);
        await expect(page.getByText(s.people[0].name)).toHaveCount(0);
      }
      await page.goto(`/admin/requirements/${s.requirement.id}`);
      await expect(page.getByRole("heading", { level: 1, name: s.requirement.title })).toBeVisible();
      await expect(requirementCard(page)).toHaveCount(0);
      for (const path of [liveLink, `${liveLink}/1`, `${liveLink}/print`]) expect((await page.request.get(path)).status(), path).toBe(404);
      await member.reload();
      await expect(member.getByRole("heading", { level: 1, name: s.requirement.title })).toBeVisible();
      await expect(portalCard(member)).toHaveCount(0);
      await expectNotFound(member, portalSheetPath);
    } finally {
      await setSwitch(true);
    }

    await page.goto(dayPath());
    await expect(dayCard(page)).toBeVisible();
    expect((await page.request.get(liveLink)).status()).toBe(200);
    await member.goto(portalRequirementPath());
    await expect(portalCard(member)).toBeVisible();
    await member.context().close();
    expect(serverErrors()).toEqual([]);
  });
});

import { readFileSync } from "node:fs";
import path from "node:path";

import { expect as baseExpect, test, type Browser, type BrowserContextOptions, type Locator, type Page } from "@playwright/test";

import { chooseOption, dismissConsentBanner, openDialog, signInAs, watchServerErrors } from "./admin-ops-helpers";
import { switchFeature } from "./d2-family-contacts-helpers";
import {
  cleanupReturningData,
  organizationName,
  returnFor,
  seedReturningData,
  verifyPhoneFor,
  whatsappReveals,
  workerBackAlerts,
  type ReturningData,
  type SeededCv,
} from "./e3-returning-workers-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials, type A11yOptions, type Role } from "./support";
import { confirmDateOfBirth, expectTranslated, registerCandidate, waitForAnimations, waitForHydration } from "./talent-helpers";

/**
 * Returning workers (ops.returning_workers), desktop only:
 * - Staff (ops) record on a Departed CV that the worker is still abroad until a contract end (Coming back tab, "Ends
 *   in 20 days"), then that they are back (Available tab: placements, feedback, masked number, logged WhatsApp route,
 *   the newer application). The later CV of the same number shows "Worked with us before".
 * - The poster's matches page (admin) has the callout and the "Back · available now" badge, and lists the returning
 *   worker before a newer CV with the same score.
 * - Staff close the record as "Not looking for work" and reopen it.
 * - A worker we placed (fresh account, verified phone = the placement's number) sees the home card, reports "back" on
 *   /talent/next-job (no employer name), changes the details (prefilled), and the page works in Hindi and Telugu.
 *   Staff see the People Portal row and get the in-app alert; the worker then stops with "I do not need a job now".
 * - People without candidates.manage (Content Manager, a worker) are refused the list and the WhatsApp route.
 * - With the switch off the pages are not found and the menu item, home card, CV card and badge are gone (the switch
 *   is always turned back on). Finally "Mark redeployed" closes the record with the new application.
 * The journeys and the draft poster are seeded (e3-returning-workers-helpers.ts); afterAll removes only those rows.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const LIST = "/admin/returning-workers";
const NEXT_JOB = "/talent/next-job";
const TIMEZONE = "Asia/Kolkata";
const WANTED_COUNTRY = "Saudi Arabia";
const PLACEMENT_COUNTRY = "United Arab Emirates";
const STAFF_NOTE = "Called: he wants to rest at home for a few months.";
const WORKER_NOTE = "I can also work as a helper.";

type Catalogue = Record<string, string>;
const EN = JSON.parse(readFileSync(path.resolve(__dirname, "..", "src", "i18n", "messages", "en", "worker-return.json"), "utf8")) as Catalogue;
const t = (key: string): string => {
  const text = EN[key];
  if (!text) throw new Error(`worker-return.json has no "${key}"`);
  return text;
};

/** Today in the office time zone (YYYY-MM-DD), as the app computes it. */
const officeToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const addDays = (iso: string, days: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** The admin's date format for date-only values (rules.ts shortDate). */
const shortDate = (iso: string): string => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00.000Z`));
const masked = (phone: string): string => `${phone.slice(0, 3)} ******${phone.slice(-4)}`;

/** Portal pages are scanned inside <main>: the shared top bar (notification bell) is not this feature's markup. */
const PORTAL_MAIN: A11yOptions = { include: ["main#main-content"] };

let data: ReturningData | null = null;
let worker: { email: string; state: BrowserContextOptions["storageState"] } | null = null;
let today = officeToday();
/** The employer recorded on the People Portal worker's placement (E2E Employer Co). */
let employerName: string | null = null;

const listRow = (page: Page, cv: SeededCv): Locator => page.getByTestId("returning-row").filter({ hasText: cv.code });
const tabUrl = (tab: "available" | "coming" | "closed"): string => `${LIST}?tab=${tab}&q=${encodeURIComponent(data!.tag)}`;
const navLink = (page: Page): Locator => page.getByRole("navigation").getByRole("link", { name: "Returning workers", exact: true });

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

/** The registered worker's session (saved after sign-up) in a new context. */
async function workerPage(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP, storageState: worker!.state });
  return context.newPage();
}

/** Axe on a settled page: toasts gone (they fade over the content) and entrance animations finished. */
async function expectAccessible(page: Page, opts: A11yOptions = {}): Promise<void> {
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
  await waitForAnimations(page);
  await expectNoA11yViolations(page, opts);
}

/** Pick one option of a MultiCombobox and close its popover (Escape closes only the topmost layer, not the dialog). */
async function pickMulti(page: Page, scope: Locator, label: string, option: string): Promise<void> {
  const trigger = scope.getByRole("combobox", { name: label });
  await trigger.click();
  await page.getByRole("option", { name: option }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option", { name: option })).toHaveCount(0);
  await expect(trigger).toHaveText(option);
}

test.describe("returning workers", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(!hasCredentials("ops") || !hasCredentials("admin") || !hasCredentials("content"), `${missingCredentials("ops")} / ${missingCredentials("admin")} / ${missingCredentials("content")}`);
  test.use({ viewport: DESKTOP, actionTimeout: 60_000 });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    await switchFeature("ops.returning_workers", true);
    const employerOrgId = process.env.E2E_EMPLOYER_ORG_ID ?? null;
    data = await seedReturningData(employerOrgId);
    employerName = employerOrgId ? await organizationName(employerOrgId) : null;
  });

  test.beforeEach(() => {
    today = officeToday();
  });

  test.afterAll(async () => {
    await switchFeature("ops.returning_workers", true);
    await cleanupReturningData(data, worker?.email ?? null);
  });

  test("staff record the return on the CV page and see it in the list", async ({ page }) => {
    test.setTimeout(420_000);
    const serverErrors = watchServerErrors(page);
    const { staffWorker, newApplication } = data!;
    const endsOn = addDays(today, 20);
    await signInAs(page, "ops", `/admin/cv-submissions/${staffWorker.id}`);
    const card = page.getByTestId("cv-returning-card");

    await test.step("still abroad: the card shows the recorded contract end", async () => {
      await expect(page.getByRole("heading", { name: "Returning worker", exact: true })).toBeVisible();
      const form = card.getByTestId("cv-returning-form");
      await waitForHydration(form);
      await chooseOption(page, "Where is the worker now?", "Still abroad: contract end known", form);
      await form.getByLabel("Contract ends on").fill(endsOn);
      await form.getByRole("button", { name: "Save" }).click();
      await expect(card.getByTestId("cv-returning-state")).toHaveText(`Contract ends ${shortDate(endsOn)} · Ends in 20 days`);
      await expect(card).toContainText("Recorded by staff");
      await expectAccessible(page, { include: ['[data-testid="cv-returning-card"]'] });
    });

    await test.step("the Coming back tab lists the worker", async () => {
      await page.goto(tabUrl("coming"));
      await expect(page.getByRole("heading", { level: 1, name: "Returning workers" })).toBeVisible();
      const row = listRow(page, staffWorker);
      await expect(row).toHaveCount(1);
      await expect(row.getByTestId("returning-dates")).toContainText(`Contract ends ${shortDate(endsOn)} · Ends in 20 days`);
      await expect(row).toContainText("Abroad");
    });

    await test.step("back and looking for work: changed on the CV page", async () => {
      await page.goto(`/admin/cv-submissions/${staffWorker.id}`);
      await openDialog(page, card.getByTestId("return-edit"));
      const dialog = page.getByRole("dialog");
      const form = dialog.getByTestId("return-edit-form");
      await waitForHydration(form);
      await chooseOption(page, "Where is the worker now?", "Back and looking for work", form);
      await form.getByLabel("Can start from").fill(today);
      await pickMulti(page, form, "Countries they want", WANTED_COUNTRY);
      await form.getByRole("button", { name: "Save" }).click();
      await expect(dialog).toBeHidden();
      await expect(card.getByTestId("cv-returning-state")).toHaveText("Can start now");
      await expect(card).toContainText("Back and looking for work");
    });

    await test.step("the Available tab shows the history, a masked number and the logged WhatsApp route", async () => {
      await page.goto(tabUrl("available"));
      const row = listRow(page, staffWorker);
      await expect(row).toHaveCount(1);
      await expect(row.getByTestId("returning-dates")).toContainText("Can start now");
      await expect(row).toContainText(`Last placement: employer not recorded, ${PLACEMENT_COUNTRY}`);
      await expect(row).toContainText(`Wants: ${WANTED_COUNTRY} · ${staffWorker.trade}`);
      await expect(row).toContainText("Recorded by staff");
      const history = row.getByTestId("return-history");
      await expect(history).toContainText("Placed by us 1 time");
      await expect(history).toContainText("No employer feedback yet");
      await expect(history).toContainText("No safety check-in answers");
      await expect(row).toContainText(masked(staffWorker.phone));
      await expect(row).not.toContainText(staffWorker.phone);
      await expect(row.getByTestId("returning-new-application")).toContainText(`New application found: ${newApplication.code} (CV received)`);

      const record = await returnFor(staffWorker.id);
      expect(record).toMatchObject({ status: "available", source: "staff" });
      const whatsapp = row.getByTestId("returning-whatsapp");
      await expect(whatsapp).toHaveAttribute("href", `${LIST}/${record!.id}/whatsapp`);
      await expect(whatsapp).toHaveAttribute("target", "_blank");
      // Read the redirect without following it: no test message reaches WhatsApp.
      const before = await whatsappReveals(staffWorker.id);
      const response = await page.request.get(`${LIST}/${record!.id}/whatsapp`, { maxRedirects: 0 });
      expect([302, 303, 307, 308]).toContain(response.status());
      const location = new URL(response.headers()["location"] ?? "");
      expect(location.origin + location.pathname).toBe(`https://wa.me/${staffWorker.phone.replace(/\D/g, "")}`);
      const text = location.searchParams.get("text") ?? "";
      expect(text).toContain("Hello Ravi, this is Venkat Sai Global. Welcome back.");
      expect(text).toContain(`We placed you abroad as ${staffWorker.trade}.`);
      expect(text).not.toContain(staffWorker.phone);
      await expect.poll(() => whatsappReveals(staffWorker.id)).toBe(before + 1);
      await expectAccessible(page, PORTAL_MAIN);
    });

    await test.step("the later application of the same number shows Worked with us before", async () => {
      await page.goto(`/admin/cv-submissions/${newApplication.id}`);
      const before = page.getByTestId("cv-worked-before");
      await expect(page.getByRole("heading", { name: "Worked with us before" })).toBeVisible();
      await expect(before).toContainText(staffWorker.code);
      await expect(before).toContainText("Placed by us 1 time");
      await expect(before).toContainText(`Back and looking for work on ${staffWorker.code}`);
      await expect(page.getByTestId("cv-returning-card")).toHaveCount(0);
    });
    expect(serverErrors()).toEqual([]);
  });

  test("the poster's matches list the available returning worker first, with a badge", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    const { staffWorker, decoy, posterId } = data!;
    await signInAs(page, "admin", `/admin/requirements/posters/${posterId}/matches`);
    await expect(page.getByRole("heading", { level: 1, name: /^Matching CVs \(\d+\)$/ })).toBeVisible();
    await expect(page.getByTestId("returning-matches-callout")).toBeVisible();
    await expect(page.getByText(/^(Success: )?1 returning worker matches$/)).toBeVisible();

    const rows = page.locator("tbody tr");
    const returning = rows.filter({ hasText: `CV ${staffWorker.code}` });
    const newer = rows.filter({ hasText: `CV ${decoy.code}` });
    await expect(returning.getByTestId("returning-badge")).toHaveText("Back · available now");
    await expect(newer).toHaveCount(1);
    await expect(newer.getByTestId("returning-badge")).toHaveCount(0);
    // Same score (same trade and country); the newer CV would come first without the returning order.
    const texts = await rows.allInnerTexts();
    const at = (code: string) => texts.findIndex((text) => text.includes(`CV ${code}`));
    expect(at(staffWorker.code)).toBeGreaterThanOrEqual(0);
    expect(at(staffWorker.code)).toBeLessThan(at(decoy.code));
    await expectAccessible(page, PORTAL_MAIN);
    expect(serverErrors()).toEqual([]);
  });

  test("staff close the record as not looking and reopen it", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    const { staffWorker } = data!;
    await signInAs(page, "ops", tabUrl("available"));

    await test.step("Close with an outcome and a note: it moves to Closed", async () => {
      const row = listRow(page, staffWorker);
      await openDialog(page, row.getByTestId("return-close"));
      const dialog = page.getByRole("dialog");
      const form = dialog.getByTestId("return-close-form");
      await waitForHydration(form);
      await chooseOption(page, "What happened", "Not looking for work", form);
      await form.getByLabel("Staff note").fill(STAFF_NOTE);
      await form.getByRole("button", { name: "Close record" }).click();
      await expect(dialog).toBeHidden();
      await expect(listRow(page, staffWorker)).toHaveCount(0);

      await page.goto(tabUrl("closed"));
      const closed = listRow(page, staffWorker);
      await expect(closed.getByTestId("returning-dates")).toContainText("Not looking for work");
      await expect(closed).toContainText(`Staff note: ${STAFF_NOTE}`);
      await expect(closed.getByTestId("return-close")).toHaveCount(0);
      await expect(closed.getByTestId("return-edit")).toHaveCount(0);
      await expect(closed.getByTestId("return-reopen")).toBeVisible();
    });

    await test.step("Reopen from today: it is back in Available", async () => {
      const closed = listRow(page, staffWorker);
      await openDialog(page, closed.getByTestId("return-reopen"));
      const dialog = page.getByRole("dialog");
      const form = dialog.getByTestId("return-reopen-form");
      await waitForHydration(form);
      await expect(form.getByLabel("Can start from")).toHaveValue(today);
      await form.getByRole("button", { name: "Reopen" }).click();
      await expect(dialog).toBeHidden();
      await expect(listRow(page, staffWorker)).toHaveCount(0);
      await expect.poll(async () => (await returnFor(staffWorker.id))?.status).toBe("available");

      await page.goto(tabUrl("available"));
      await expect(listRow(page, staffWorker).getByTestId("returning-dates")).toContainText("Can start now");
    });
    expect(serverErrors()).toEqual([]);
  });

  test("a worker we placed tells us in the People Portal that they are back", async ({ page }, testInfo) => {
    test.setTimeout(420_000);
    const serverErrors = watchServerErrors(page);
    const { portalWorker } = data!;
    const account = await registerCandidate(page, testInfo, "return");
    await confirmDateOfBirth(page, 30);
    await verifyPhoneFor(account.email, portalWorker.phone);
    worker = { email: account.email, state: undefined };

    await test.step("the home card leads to Your next job", async () => {
      await page.goto("/talent");
      const card = page.getByTestId("next-job-home-card");
      await expect(page.getByRole("heading", { name: t("home.title") })).toBeVisible();
      await expect(card).toContainText(t("home.text"));
      await card.getByRole("link", { name: t("home.open") }).click();
      await expect(page).toHaveURL(new RegExp(`${NEXT_JOB}$`));
    });

    const form = page.getByTestId("next-job-form");
    await test.step("the page shows the placement without the employer", async () => {
      await expect(page.getByRole("heading", { level: 1, name: t("page.title") })).toBeVisible();
      const lastJob = page.getByTestId("next-job-last-job");
      await expect(page.getByText(t("lastJob.reference").replace("{code}", portalWorker.code))).toBeVisible();
      await expect(lastJob).toContainText(portalWorker.trade);
      await expect(lastJob).toContainText(PLACEMENT_COUNTRY);
      if (employerName) await expect(page.locator("main")).not.toContainText(employerName);
      await expect(form).toContainText(t("form.free"));
      await expect(form.getByLabel(t("form.trade"))).toHaveValue(portalWorker.trade);
    });

    await test.step("the radio group is reachable by keyboard with a visible focus", async () => {
      await waitForHydration(form);
      await page.getByRole("heading", { name: t("form.title") }).click();
      let onRadio = false;
      for (let i = 0; i < 10 && !onRadio; i++) {
        await page.keyboard.press("Tab");
        onRadio = await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name === "situation");
      }
      expect(onRadio, "Tab reaches the situation radios").toBe(true);
      const outline = await page.evaluate(() => getComputedStyle((document.activeElement as HTMLElement).closest("label")!).outlineStyle);
      expect(outline).not.toBe("none");
      // Arrow keys move within the group (native radios).
      await page.keyboard.press("ArrowRight");
      await expect(form.getByTestId("next-job-abroad")).toBeChecked();
      await expect(form.getByLabel(t("form.contractEndsOn"))).toBeVisible();
    });

    await test.step("I am back in India: sent, then the status card", async () => {
      await form.getByTestId("next-job-back").check();
      await form.getByLabel(t("form.availableFrom")).fill(today);
      await form.getByRole("checkbox", { name: WANTED_COUNTRY }).check();
      await form.getByTestId("next-job-submit").click();
      await expect(page.getByText(t("toast.saved"))).toBeVisible();
      const status = page.getByTestId("next-job-status");
      await expect(page.getByRole("heading", { name: t("status.availableTitle") })).toBeVisible();
      await expect(status).toContainText(WANTED_COUNTRY);
      await expect(status).toContainText(portalWorker.trade);
      await expect.poll(async () => (await returnFor(portalWorker.id))?.source).toBe("talent_portal");
      await expectAccessible(page, PORTAL_MAIN);
    });

    await test.step("Change my details opens the form with what was saved", async () => {
      await page.getByTestId("next-job-change").click();
      await expect(form).toBeVisible();
      await expect(form.getByTestId("next-job-back")).toBeChecked();
      await expect(form.getByLabel(t("form.availableFrom"))).toHaveValue(today);
      await expect(form.getByRole("checkbox", { name: WANTED_COUNTRY })).toBeChecked();
      await expect(form.getByRole("link", { name: t("form.cancel") })).toHaveAttribute("href", NEXT_JOB);
      await expectAccessible(page, PORTAL_MAIN);
    });

    await test.step("sending the changed details goes back to the status", async () => {
      await form.getByLabel(t("form.note")).fill(WORKER_NOTE);
      await form.getByTestId("next-job-submit").click();
      await expect(page.getByText(t("toast.saved"))).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${NEXT_JOB}$`));
      await expect(page.getByTestId("next-job-status")).toBeVisible();
      await expect(form).toHaveCount(0);
    });

    await test.step("the home card shows the saved state", async () => {
      await page.goto("/talent");
      await expect(page.getByRole("heading", { name: t("home.availableTitle") })).toBeVisible();
      await expect(page.getByTestId("next-job-home-card").getByRole("link", { name: t("home.update") })).toHaveAttribute("href", NEXT_JOB);
    });

    await test.step("Hindi and Telugu show no raw keys", async () => {
      for (const locale of ["hi", "te"] as const) {
        await page.context().addCookies([{ name: "vsg_locale", value: locale, url: new URL(page.url()).origin }]);
        await expectTranslated(page, NEXT_JOB, locale);
        await expect(page.getByTestId("next-job-status")).toBeVisible();
      }
      await page.context().addCookies([{ name: "vsg_locale", value: "en", url: new URL(page.url()).origin }]);
    });
    worker.state = await page.context().storageState();
    expect(serverErrors()).toEqual([]);
  });

  test("staff see the People Portal report and the alert; the worker then stops", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    test.skip(!worker?.state, "needs the worker from the previous test");
    const { portalWorker } = data!;
    const ops = await pageAs(browser, baseURL, "ops", tabUrl("available"));
    const serverErrors = watchServerErrors(ops);

    await test.step("the Available tab lists the People Portal row, and the team's alert is queued", async () => {
      const row = listRow(ops, portalWorker);
      await expect(row).toContainText("People Portal");
      await expect(row.getByTestId("returning-dates")).toContainText("Can start now");
      await expect(row).toContainText(`Wants: ${WANTED_COUNTRY} · ${portalWorker.trade}`);
      await expect(row).toContainText(`Worker: “${WORKER_NOTE}”`);
      // Staff see the employer of the placement (the worker page never shows it).
      await expect(row).toContainText(`Last placement: ${employerName ?? "employer not recorded"}, ${PLACEMENT_COUNTRY}`);
      // One in-app alert to candidates.manage staff (plus the business inbox copy when that address is set), not one
      // per report; never the number or the worker's note.
      const alerts = await workerBackAlerts(portalWorker.code);
      const staff = alerts.filter((a) => a.type === "notifications.dispatch_staff");
      expect(staff).toHaveLength(1);
      expect(JSON.parse(staff[0]!.payload)).toMatchObject({
        permission: "candidates.manage",
        channels: ["in_app"],
        link: LIST,
        data: { code: portalWorker.code, name: portalWorker.name, trade: portalWorker.trade, countries: WANTED_COUNTRY },
      });
      for (const alert of alerts) {
        expect(alert.payload).not.toContain(portalWorker.phone.slice(3));
        expect(alert.payload).not.toContain(WORKER_NOTE);
      }
    });

    await test.step("I do not need a job now closes the record", async () => {
      const page = await workerPage(browser, baseURL);
      const workerErrors = watchServerErrors(page);
      await page.goto(NEXT_JOB);
      await dismissConsentBanner(page);
      await page.getByRole("button", { name: t("status.withdraw") }).click();
      const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
      await expect(confirm.getByText(t("status.withdrawText"))).toBeVisible();
      await confirm.getByRole("button", { name: t("status.withdrawConfirm") }).click();
      await expect(page.getByText(t("toast.withdrawn"))).toBeVisible();
      await expect(page.getByTestId("next-job-form")).toBeVisible();
      await expect.poll(async () => (await returnFor(portalWorker.id))?.outcome).toBe("not_looking");
      expect(workerErrors()).toEqual([]);
      await page.context().close();
    });

    await ops.goto(tabUrl("closed"));
    await expect(listRow(ops, portalWorker).getByTestId("returning-dates")).toContainText("Not looking for work");
    expect(serverErrors()).toEqual([]);
    await ops.context().close();
  });

  test("people without candidates.manage are refused", async ({ browser, baseURL }) => {
    test.setTimeout(240_000);
    const record = await returnFor(data!.staffWorker.id);
    const content = await pageAs(browser, baseURL, "content", "/admin");
    await expect(navLink(content)).toHaveCount(0);
    expect((await content.goto(LIST))?.status()).toBe(403);
    expect((await content.request.get(`${LIST}/${record!.id}/whatsapp`, { maxRedirects: 0 })).status()).toBe(403);
    await content.context().close();

    if (worker?.state) {
      const page = await workerPage(browser, baseURL);
      expect((await page.goto(LIST))?.status()).toBe(403);
      expect((await page.request.get(`${LIST}/${record!.id}/whatsapp`, { maxRedirects: 0 })).status()).toBe(401);
      await page.context().close();
    }
  });

  test("switched off, the pages are not found and every entry point is gone", async ({ browser, baseURL }) => {
    test.setTimeout(420_000);
    const { staffWorker, posterId } = data!;
    const record = await returnFor(staffWorker.id);
    const ops = await pageAs(browser, baseURL, "ops", "/admin");
    const admin = await pageAs(browser, baseURL, "admin", `/admin/requirements/posters/${posterId}/matches`);
    await expect(navLink(ops)).toHaveCount(1);
    await expect(admin.locator("tbody tr").filter({ hasText: `CV ${staffWorker.code}` }).getByTestId("returning-badge")).toBeVisible();
    try {
      await switchFeature("ops.returning_workers", false);

      await test.step("Command Centre", async () => {
        expect((await ops.goto(LIST))?.status()).toBe(404);
        expect((await ops.request.get(`${LIST}/${record!.id}/whatsapp`, { maxRedirects: 0 })).status()).toBe(404);
        await ops.goto("/admin");
        await expect(ops.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(navLink(ops)).toHaveCount(0);
        await ops.goto(`/admin/cv-submissions/${staffWorker.id}`);
        await expect(ops.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(ops.getByTestId("cv-returning-card")).toHaveCount(0);
        await expect(ops.getByRole("heading", { name: "Returning worker", exact: true })).toHaveCount(0);
      });

      await test.step("matches page", async () => {
        await admin.reload();
        await expect(admin.locator("tbody tr").filter({ hasText: `CV ${staffWorker.code}` })).toHaveCount(1);
        await expect(admin.getByTestId("returning-badge")).toHaveCount(0);
        await expect(admin.getByTestId("returning-matches-callout")).toHaveCount(0);
      });

      if (worker?.state) {
        await test.step("People Portal", async () => {
          const page = await workerPage(browser, baseURL);
          // The People Portal's loading skeleton streams first, so the not-found page arrives inside a 200 response.
          await page.goto(NEXT_JOB);
          await expect(page.getByTestId("talent-not-found")).toBeVisible();
          await expect(page.getByRole("heading", { level: 1, name: t("page.title") })).toHaveCount(0);
          await page.goto("/talent");
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expect(page.getByTestId("next-job-home-card")).toHaveCount(0);
          await page.context().close();
        });
      }
    } finally {
      await switchFeature("ops.returning_workers", true);
    }

    await ops.goto(LIST);
    await expect(ops.getByRole("heading", { level: 1, name: "Returning workers" })).toBeVisible();
    await ops.context().close();
    await admin.context().close();
  });

  test("Mark redeployed closes the record with the new application", async ({ page }) => {
    test.setTimeout(240_000);
    const serverErrors = watchServerErrors(page);
    const { staffWorker, newApplication } = data!;
    await signInAs(page, "ops", tabUrl("available"));
    const hint = listRow(page, staffWorker).getByTestId("returning-new-application");
    await hint.getByTestId("returning-mark-redeployed").click();
    const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    await expect(confirm.getByText(`The record closes and links ${newApplication.code}.`, { exact: false })).toBeVisible();
    await confirm.getByRole("button", { name: "Mark redeployed" }).click();
    await expect(listRow(page, staffWorker)).toHaveCount(0);
    await expect.poll(async () => (await returnFor(staffWorker.id))?.outcome).toBe("redeployed");
    expect((await returnFor(staffWorker.id))?.new_cv_submission_id).toBe(newApplication.id);

    await page.goto(tabUrl("closed"));
    const closed = listRow(page, staffWorker).getByTestId("returning-dates");
    await expect(closed).toContainText("Redeployed: a new job through us");
    await expect(closed).toContainText(`new application ${newApplication.code}`);
    expect(serverErrors()).toEqual([]);
  });
});

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { signInAs, watchServerErrors } from "./admin-ops-helpers";
import { collectErrors } from "./public-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials, type Role } from "./support";

/**
 * Owner weekly report (reports.owner_weekly), desktop only:
 * - A Super Admin opens /admin/reports/weekly from the menu: the last completed week (Monday to Sunday, India time), the
 *   CV and money sections, previous / next week and the Month tab, a figure that links to its list, the PDF download
 *   and the print view (only the report on paper).
 * - The email page: switch the Monday email on for one person, save, send a test copy to oneself; the settings are
 *   always put back.
 * - Finance sees only the sections it may open (money, not CVs) and the email page read-only; a Content Manager sees
 *   no section at all; a worker (no staff access) and a signed-out visitor are kept out.
 * - With the switch off the report, its PDF and email pages are "not found", and the menu item and the Owner overview
 *   button are gone. The switch is always put back.
 *
 * Switches and settings change in the local database through E:\VenkatSaiGlobal-work\tmp\local-flag.mjs and
 * local-setting.mjs (override with E2E_LOCAL_FLAG_SCRIPT / E2E_LOCAL_SETTING_SCRIPT; both refuse any database that is
 * not on 127.0.0.1 / localhost).
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const PATH = "/admin/reports/weekly";
const EMAIL_PATH = `${PATH}/email`;
const PDF_PATH = `${PATH}/pdf`;
const FLAG = "reports.owner_weekly";
const SETTING_KEYS = ["owner_report.email_enabled", "owner_report.email_user_ids"];
const FLAG_SCRIPT = process.env.E2E_LOCAL_FLAG_SCRIPT ?? "E:/VenkatSaiGlobal-work/tmp/local-flag.mjs";
const SETTING_SCRIPT = process.env.E2E_LOCAL_SETTING_SCRIPT ?? "E:/VenkatSaiGlobal-work/tmp/local-setting.mjs";
/**
 * Axe scans inside <main>: the shared top bar's notification bell (badge "9+" on busy accounts) fails axe's
 * label-content-name-mismatch, which is not this feature's markup.
 */
const ADMIN_MAIN = { include: ["main#main-content"] };
const CV_SECTION = "New CVs and where they came from";
const MONEY_SECTION = "Invoices and payments";

/** "off" stores the switch as off in the local database; "reset" deletes that row, so the default (on) applies. */
function setFlag(mode: "off" | "reset"): void {
  execFileSync(process.execPath, [FLAG_SCRIPT, mode, FLAG], { stdio: "pipe", timeout: 30_000 });
}

/** Removes the stored email settings, so the defaults (off, nobody) apply. */
function clearEmailSettings(): void {
  for (const key of SETTING_KEYS) execFileSync(process.execPath, [SETTING_SCRIPT, "del", key], { stdio: "pipe", timeout: 30_000 });
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A calendar day (UTC date object at midnight) shifted by n days. */
function addDays(day: Date, n: number): Date {
  return new Date(day.getTime() + n * 86_400_000);
}

const iso = (day: Date): string => day.toISOString().slice(0, 10);

/** The Monday that starts the last completed week, in India time (UTC+05:30). */
function lastWeekStart(now = new Date()): Date {
  const today = new Date(`${new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10)}T00:00:00.000Z`);
  const monday = addDays(today, -((today.getUTCDay() + 6) % 7));
  return addDays(monday, -7);
}

/** "30 Nov to 6 Dec 2026" / "7 to 13 Dec 2026" / "29 Dec 2025 to 4 Jan 2026". */
function weekLabel(start: Date): string {
  const end = addDays(start, 6);
  const tail = `${end.getUTCDate()} ${SHORT_MONTHS[end.getUTCMonth()]} ${end.getUTCFullYear()}`;
  if (start.getUTCFullYear() !== end.getUTCFullYear()) return `${start.getUTCDate()} ${SHORT_MONTHS[start.getUTCMonth()]} ${start.getUTCFullYear()} to ${tail}`;
  if (start.getUTCMonth() !== end.getUTCMonth()) return `${start.getUTCDate()} ${SHORT_MONTHS[start.getUTCMonth()]} to ${tail}`;
  return `${start.getUTCDate()} to ${tail}`;
}

/** "November 2026" for the last completed month in India time. */
function lastMonthLabel(now = new Date()): string {
  const today = new Date(now.getTime() + 330 * 60_000);
  const month = (today.getUTCMonth() + 11) % 12;
  const year = today.getUTCMonth() === 0 ? today.getUTCFullYear() - 1 : today.getUTCFullYear();
  return `${MONTHS[month]} ${year}`;
}

/** A page in its own browser context (separate cookies) at the desktop size, signed in when a role is given. */
async function newPage(browser: Browser, baseURL: string | undefined, role?: Role, returnTo = "/admin"): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  if (role) await signInAs(page, role, returnTo);
  return page;
}

/** The Command Centre menu item (not the breadcrumb, which names the current page too). */
const navItem = (page: Page): Locator => page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Weekly report" });
const section = (page: Page, title: string): Locator => page.getByRole("table", { name: title });
const periodHeading = (page: Page): Locator => page.getByTestId("report-period");

async function openReport(page: Page, url = PATH): Promise<void> {
  const res = await page.goto(url, { timeout: 180_000 });
  expect(res?.status(), url).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Weekly report" })).toBeVisible();
}

/*
 * The report pages stream behind loading.tsx (src/app/admin/reports/weekly/loading.tsx), so a refusal or "not found"
 * arrives after the 200 status line: check the page shown instead of the status code.
 */
async function expectForbiddenPage(page: Page, path: string): Promise<void> {
  await page.goto(path, { timeout: 180_000 });
  await expect(page.getByRole("heading", { level: 1, name: "You don't have access to this page" })).toBeVisible();
}

async function expectNotFoundPage(page: Page, path: string): Promise<void> {
  await page.goto(path, { timeout: 180_000 });
  await expect(page.locator('[data-slot="not-found"]')).toBeVisible();
}

test.describe("owner weekly report", () => {
  test.skip(
    !hasCredentials("admin") || !hasCredentials("finance") || !hasCredentials("content") || !hasCredentials("candidate"),
    `${missingCredentials("admin")} / ${missingCredentials("finance")} / ${missingCredentials("content")} / ${missingCredentials("candidate")}`,
  );
  test.skip(!existsSync(FLAG_SCRIPT) || !existsSync(SETTING_SCRIPT), `Needs ${FLAG_SCRIPT} and ${SETTING_SCRIPT}`);
  test.use({ viewport: DESKTOP });
  // The email test changes shared settings and the last test switches the report off.
  test.describe.configure({ mode: "serial" });

  test.beforeAll(() => {
    setFlag("reset");
    clearEmailSettings();
  });

  test.afterAll(() => {
    setFlag("reset");
    clearEmailSettings();
  });

  test("the owner reads last week, moves between periods, follows a figure, downloads the PDF and prints", async ({ page }) => {
    test.setTimeout(480_000);
    const errors = collectErrors(page);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", "/admin/overview");

    // The Owner overview offers the report, and so does the menu.
    await expect(page.getByRole("main").getByRole("link", { name: "Weekly report" })).toHaveAttribute("href", PATH);
    await expect(navItem(page)).toHaveAttribute("href", PATH);
    await navItem(page).click();
    await expect(page).toHaveURL(new RegExp(`${PATH}$`), { timeout: 180_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Weekly report" })).toBeVisible({ timeout: 180_000 });

    const start = lastWeekStart();
    await expect(periodHeading(page)).toHaveText(weekLabel(start));
    await expect(section(page, CV_SECTION)).toBeVisible();
    await expect(section(page, MONEY_SECTION)).toBeVisible();
    await expect(section(page, CV_SECTION).getByRole("columnheader")).toHaveText(["Item", "This week", "Week before", "Change"]);
    // Every count shows a neutral change: +n, -n or Same.
    const changes = await section(page, CV_SECTION).locator("tbody tr td:last-child > span[aria-hidden]").allTextContents();
    expect(changes.length).toBeGreaterThan(0);
    for (const change of changes) expect(change).toMatch(/^(\+\d+|-\d+|Same)$/);
    // Money never shows a total across currencies: each money row names one currency.
    for (const row of await section(page, MONEY_SECTION).locator("tbody tr[data-currency]").all()) {
      await expect(row.getByRole("rowheader")).toContainText(await row.getAttribute("data-currency") ?? "?");
    }
    await expectNoA11yViolations(page, ADMIN_MAIN);

    await test.step("previous week, next week, the Month tab", async () => {
      await page.getByTestId("report-prev").click();
      await expect(page).toHaveURL(new RegExp(`period=week&start=${iso(addDays(start, -7))}$`));
      await expect(periodHeading(page)).toHaveText(weekLabel(addDays(start, -7)));
      await page.getByTestId("report-next").click();
      await expect(page).toHaveURL(new RegExp(`period=week&start=${iso(start)}$`));
      await expect(periodHeading(page)).toHaveText(weekLabel(start));
      // The week now running is shown "so far", with no later week to go to.
      await page.getByTestId("report-next").click();
      await expect(periodHeading(page)).toContainText("(so far)");
      await expect(page.getByTestId("report-next")).toHaveCount(0);

      await page.getByRole("navigation", { name: "Report period" }).getByRole("link", { name: "Month" }).click();
      await expect(page).toHaveURL(/period=month$/);
      await expect(periodHeading(page)).toHaveText(lastMonthLabel());
      await expect(section(page, CV_SECTION).getByRole("columnheader", { name: "This month" })).toBeVisible();
    });

    await test.step("a figure links to the list it comes from", async () => {
      await openReport(page);
      const link = section(page, CV_SECTION).getByRole("link", { name: "New CVs", exact: true });
      await expect(link).toHaveAttribute("href", /^\/admin\/cv-submissions/);
      await link.click();
      await expect(page).toHaveURL(/\/admin\/cv-submissions/, { timeout: 180_000 });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 180_000 });
    });

    await test.step("Download PDF gives a PDF of the same period", async () => {
      await openReport(page);
      const href = await page.getByTestId("report-pdf").getAttribute("href");
      expect(href).toBe(`${PDF_PATH}?period=week&start=${iso(start)}`);
      const res = await page.request.get(href ?? PDF_PATH, { timeout: 180_000 });
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toContain("application/pdf");
      expect(res.headers()["content-disposition"]).toContain(`venkat-sai-report-week-${iso(start)}.pdf`);
      expect((await res.body()).subarray(0, 4).toString()).toBe("%PDF");
    });

    await test.step("on paper only the report is printed", async () => {
      await expect(page.getByTestId("report-print")).toBeVisible();
      await page.emulateMedia({ media: "print" });
      try {
        await expect(page.getByTestId("report-print")).toBeHidden();
        await expect(page.getByRole("heading", { level: 1, name: "Weekly report" })).toBeHidden();
        await expect(page.getByTestId("report-prev")).toBeHidden();
        await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeHidden();
        await expect(page.getByTestId("owner-report")).toBeVisible();
        await expect(section(page, CV_SECTION)).toBeVisible();
      } finally {
        await page.emulateMedia({ media: "screen" });
      }
    });

    expect(errors, errors.join("\n")).toEqual([]);
    expect(serverErrors()).toEqual([]);
  });

  test("the Monday email: switch it on for one person, save, send a test copy; put back", async ({ page }) => {
    test.setTimeout(360_000);
    const serverErrors = watchServerErrors(page);
    try {
      await signInAs(page, "admin", "/admin/overview");
      await openReport(page);
      await page.getByRole("link", { name: "Email settings" }).click();
      await expect(page).toHaveURL(new RegExp(`${EMAIL_PATH}$`), { timeout: 180_000 });
      await expect(page.getByRole("heading", { level: 1, name: "Weekly report email" })).toBeVisible({ timeout: 180_000 });
      const state = page.getByTestId("owner-report-email-state");
      await expect(state).toContainText("Off");
      await expect(state).toContainText("Nobody is chosen yet.");

      const form = page.getByTestId("owner-report-email-form");
      const people = form.getByRole("group", { name: "Who gets it" }).getByRole("checkbox");
      await expect(people.first()).toBeVisible();
      // Only masked email addresses are listed.
      await expect(form.getByText(/\*/).first()).toBeVisible();

      await form.getByRole("switch", { name: "Email the weekly report every Monday" }).click();
      await people.first().click();
      await expect(people.first()).toBeChecked();
      await page.getByTestId("owner-report-email-save").click();
      await expect(page.getByText("Saved", { exact: true })).toBeVisible();
      await expect(state).toContainText("On");
      await expect(state).toContainText(/Next email: Monday \d{1,2} [A-Z][a-z]+ \d{4}\./);
      await expect(state.getByRole("listitem")).toHaveCount(1);
      // Scan once the toast has gone (it fades over the content).
      await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
      await expectNoA11yViolations(page, ADMIN_MAIN);

      await page.getByTestId("owner-report-test-copy").click();
      await expect(page.getByText(/^Test copy for .+ sent to you\./)).toBeVisible();
      expect(serverErrors()).toEqual([]);
    } finally {
      clearEmailSettings();
    }
  });

  test("finance sees only money, read-only email; a Content Manager sees no section; workers and visitors are kept out", async ({ browser, baseURL }) => {
    test.setTimeout(480_000);
    const finance = await newPage(browser, baseURL, "finance");
    try {
      await openReport(finance);
      await expect(section(finance, MONEY_SECTION)).toBeVisible();
      await expect(section(finance, CV_SECTION)).toHaveCount(0);
      await expect(finance.getByRole("link", { name: "Email settings" })).toHaveCount(0);
      const res = await finance.goto(EMAIL_PATH, { timeout: 180_000 });
      expect(res?.status()).toBe(200);
      await expect(finance.getByRole("heading", { level: 1, name: "Weekly report email" })).toBeVisible();
      await expect(finance.getByText("Ask an administrator to change who gets this email.")).toBeVisible();
      await expect(finance.getByTestId("owner-report-email-form")).toHaveCount(0);
    } finally {
      await finance.context().close();
    }

    const content = await newPage(browser, baseURL, "content");
    try {
      await openReport(content);
      await expect(content.getByText("Nothing to show")).toBeVisible();
      await expect(content.getByTestId("owner-report").getByRole("table")).toHaveCount(0);
    } finally {
      await content.context().close();
    }

    const worker = await newPage(browser, baseURL, "candidate", "/talent");
    try {
      await expectForbiddenPage(worker, PATH);
      await expect(worker.getByTestId("owner-report")).toHaveCount(0);
      const pdf = await worker.request.get(PDF_PATH, { timeout: 180_000, maxRedirects: 0 });
      expect(pdf.status()).toBe(401);
    } finally {
      await worker.context().close();
    }

    const visitor = await newPage(browser, baseURL);
    try {
      await visitor.goto(PATH, { timeout: 180_000 });
      await expect(visitor).toHaveURL(/\/sign-in/);
      await expect(visitor.getByTestId("owner-report")).toHaveCount(0);
    } finally {
      await visitor.context().close();
    }
  });

  test("switched off: the report, its PDF and email are not found and the links are gone; back on again", async ({ page }) => {
    test.setTimeout(360_000);
    await signInAs(page, "admin", "/admin/overview");
    setFlag("off");
    try {
      await expectNotFoundPage(page, PATH);
      await expect(page.getByTestId("owner-report")).toHaveCount(0);
      await expectNotFoundPage(page, EMAIL_PATH);
      await expect(page.getByTestId("owner-report-email-form")).toHaveCount(0);
      expect((await page.request.get(PDF_PATH, { timeout: 180_000 })).status()).toBe(404);

      await page.goto("/admin/overview", { timeout: 180_000 });
      await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
      await expect(navItem(page)).toHaveCount(0);
      await expect(page.getByRole("main").getByRole("link", { name: "Weekly report" })).toHaveCount(0);
    } finally {
      setFlag("reset");
    }
    await openReport(page);
    await expect(navItem(page)).toBeVisible();
  });
});

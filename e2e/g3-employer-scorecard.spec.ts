import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { signInAs, watchServerErrors } from "./admin-ops-helpers";
import { expectNoA11yViolations, expectNoHorizontalScroll, hasCredentials, missingCredentials, signIn, type Role } from "./support";
import { waitForHydration } from "./talent-helpers";

/**
 * Employer scorecards (ops.employer_scorecard), desktop only. Read-only: the spec never adds watch flags or invoices
 * (it cannot clash with d7-employer-watch, which flags "E2E Other Employer Co"); the only write is the switch, which
 * the last test turns back on in a finally block. Numbers depend on the seed and on other specs, so the checks are
 * about structure, links and who may see what.
 * - Operations staff open the list from the Recruitment menu: tabs with counts, sorting, search and the rule.
 * - They open one scorecard: the signal and every section, and the breadcrumb back to the list.
 * - The employer page card and the watch-list rows link to the scorecard.
 * - Finance (orgs.view + commercial.view) has no menu item, reaches the scorecard through the employer page and sees
 *   the payments per currency; a Content Manager and the employer are refused.
 * - With the switch off the menu item, the card and the watch-list links disappear and the pages are not found.
 */

// The dev server compiles routes on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const EMPLOYER_ORG_ID = process.env.E2E_EMPLOYER_ORG_ID ?? "";
const OTHER_ORG_ID = process.env.E2E_OTHER_EMPLOYER_ORG_ID ?? "";
/** Seeded by `npm run db:seed:e2e` (src/server/seed/e2e.ts, e2e-employer.ts). */
const EMPLOYER_NAME = "E2E Employer Co";
const OTHER_NAME = "E2E Other Employer Co";

const LIST_PATH = "/admin/employer-scorecard";
const scorecardPath = (id: string) => `${LIST_PATH}/${id}`;
const employerPath = (id: string) => `/admin/organizations/${id}`;
const WATCH_HISTORY_PATH = "/admin/employer-watch?tab=cleared";

const TAB_LABELS = ["All", "Concern", "Watch", "Good", "Not enough history"];
const SIGNAL_TEXT = /^Signal:\s*(Concern|Watch|Good|Not enough history)$/;
const SECTIONS = ["Signal", "Workers placed", "Employer feedback on our workers", "Help requests", "Contract checks", "Returning workers", "Watch list history", "Requirements", "Payment behaviour"];

/**
 * Shared top bar, not part of this feature: with more than nine unread notifications the bell shows "9+" while its
 * name says "Notifications, 12 unread" (axe label-content-name-mismatch). Other specs keep adding staff
 * notifications in parallel, so full-page scans leave the bell out (as d7); everything else on the page is checked.
 */
const A11Y = { exclude: ['button[data-slot="popover-trigger"][aria-label^="Notifications"]'] };

const listTable = (page: Page): Locator => page.getByRole("table", { name: "Employers and their signals" });
const scorecardCard = (page: Page): Locator => page.getByRole("region", { name: "Scorecard", exact: true });
const section = (page: Page, title: string): Locator => page.getByRole("region", { name: title, exact: true });
const menuLink = (page: Page): Locator => page.getByRole("navigation").getByRole("link", { name: "Employer scorecards", exact: true });
const rowLink = (page: Page, name: string): Locator => page.getByRole("link", { name: `Open the scorecard of ${name}`, exact: true });

/** The page has rendered with exactly one h1 and no error boundary, does not scroll sideways and passes axe. */
async function expectHealthy(page: Page, h1: string | RegExp): Promise<void> {
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveCount(1);
  await expect(heading).toHaveText(h1);
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  // After a client-side navigation the new title is streamed in after the page content; let it land before axe.
  await expect(page).toHaveTitle(/\S/);
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page, A11Y);
}

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

/** Switch ops.employer_scorecard on or off on the Modules page (needs settings access: the admin account). */
async function setScorecardSwitch(page: Page, on: boolean): Promise<void> {
  const toggle = page.getByTestId("toggle-ops.employer_scorecard");
  await page.goto("/admin/settings/modules");
  await expect(toggle).toHaveAttribute("aria-label", /^Employer scorecards/);
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
    await waitForHydration(toggle);
    await toggle.click();
    await expect(page.getByText(new RegExp(`^Employer scorecards .* switched ${on ? "on" : "off"}$`))).toBeVisible();
  }
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
}

let switchedOff = false;

test.describe("employer scorecards", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(!EMPLOYER_ORG_ID || !OTHER_ORG_ID, "E2E_EMPLOYER_ORG_ID / E2E_OTHER_EMPLOYER_ORG_ID not set");
  test.use({ viewport: DESKTOP });
  test.describe.configure({ mode: "serial" });

  test.afterAll(async ({ browser, baseURL }) => {
    if (!switchedOff || !hasCredentials("admin")) return;
    test.setTimeout(300_000);
    // The switch test failed before its finally block could run: make sure the feature is on again.
    const page = await pageAs(browser, baseURL, "admin", "/admin/settings/modules");
    await setScorecardSwitch(page, true);
    await page.context().close();
  });

  test("operations staff open the list from the Recruitment menu, sort, search and read the rule", async ({ page }) => {
    test.skip(!hasCredentials("ops"), missingCredentials("ops"));
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", "/admin");

    await test.step("the menu item opens the list", async () => {
      await expect(menuLink(page).first()).toBeVisible();
      await menuLink(page).first().click();
      await page.waitForURL((url) => url.pathname === LIST_PATH);
      await expectHealthy(page, "Employer scorecards");
    });

    await test.step("tabs per signal with counts; the table is sorted by signal, Concern first", async () => {
      const tabs = page.getByRole("navigation", { name: "Scorecard views" }).getByRole("link");
      await expect(tabs).toHaveCount(TAB_LABELS.length);
      for (const [i, label] of TAB_LABELS.entries()) await expect(tabs.nth(i)).toHaveText(new RegExp(`^${label}\\s*\\d+$`));
      await expect(tabs.first()).toHaveAttribute("aria-current", "page");
      await expect(listTable(page)).toBeVisible();
      await expect(listTable(page).getByRole("columnheader", { name: /^Signal/ })).toHaveAttribute("aria-sort", "descending");
      await expect(listTable(page).getByRole("columnheader", { name: /^Employer/ })).toHaveAttribute("aria-sort", "none");
      await expect(rowLink(page, EMPLOYER_NAME)).toHaveCount(1);
      await expect(rowLink(page, OTHER_NAME)).toHaveCount(1);
      // Every signal cell names its signal in words (not by colour alone).
      const badges = listTable(page).getByText(SIGNAL_TEXT);
      expect(await badges.count()).toBeGreaterThanOrEqual(2);
    });

    await test.step("a click on the Employer header sorts by name", async () => {
      await listTable(page).getByRole("columnheader", { name: /^Employer/ }).getByRole("link").click();
      await page.waitForURL((url) => url.searchParams.get("sort") === "name");
      await expect(listTable(page).getByRole("columnheader", { name: /^Employer/ })).toHaveAttribute("aria-sort", "ascending");
      await expect(listTable(page).getByRole("columnheader", { name: /^Signal/ })).toHaveAttribute("aria-sort", "none");
      const names = await listTable(page).locator("tbody tr td:first-child .font-medium").allInnerTexts();
      expect(names.length).toBeGreaterThanOrEqual(2);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
    });

    await test.step("the search filters to one employer", async () => {
      const search = page.getByRole("searchbox", { name: "Search employers" }).or(page.getByRole("textbox", { name: "Search employers" }));
      await waitForHydration(search.first());
      await search.first().fill(EMPLOYER_NAME);
      await page.waitForURL((url) => url.searchParams.get("q") === EMPLOYER_NAME);
      await expect(rowLink(page, OTHER_NAME)).toHaveCount(0);
      await expect(rowLink(page, EMPLOYER_NAME)).toHaveCount(1);
      await expect(listTable(page).locator("tbody tr")).toHaveCount(1);
      await page.goto(`${LIST_PATH}?q=${encodeURIComponent("No employer has this name")}`);
      await expect(page.getByText("No employers match")).toBeVisible();
    });

    await test.step("How the signal is worked out opens and shows the limits", async () => {
      await page.goto(LIST_PATH);
      const rule = page.getByTestId("scorecard-rule");
      await expect(rule.getByText("Concern, when any of these is true:")).toBeHidden();
      await rule.locator("summary", { hasText: "How the signal is worked out" }).click();
      await expect(rule.getByText("Concern, when any of these is true:")).toBeVisible();
      await expect(rule.getByText("Watch, when any of these is true:")).toBeVisible();
      await expect(rule.getByRole("listitem").filter({ hasText: /\d+ or more days past its due date/ }).first()).toBeVisible();
      await expect(rule.getByRole("listitem").filter({ hasText: /in the last \d+ months/ }).first()).toBeVisible();
      // Operations managers have no settings.view: the limits are named, not linked.
      await expect(rule.getByText("The limits are set in Settings, Recruitment.")).toBeVisible();
      await expectNoA11yViolations(page, A11Y);
    });

    expect(serverErrors()).toEqual([]);
  });

  test("operations staff open one employer's scorecard and go back to the list", async ({ page }) => {
    test.skip(!hasCredentials("ops"), missingCredentials("ops"));
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", LIST_PATH);

    await test.step("the row opens the scorecard", async () => {
      await rowLink(page, EMPLOYER_NAME).click();
      await page.waitForURL((url) => url.pathname === scorecardPath(EMPLOYER_ORG_ID));
      await expectHealthy(page, EMPLOYER_NAME);
      await expect(page).toHaveTitle(new RegExp(`Scorecard: ${EMPLOYER_NAME}`));
    });

    await test.step("the signal and every section are shown", async () => {
      const header = page.locator("header[data-slot='page-header']");
      await expect(header.getByText(SIGNAL_TEXT)).toBeVisible();
      await expect(header).toContainText("Employer · Company");
      await expect(header.getByRole("link", { name: "Employer page" })).toHaveAttribute("href", employerPath(EMPLOYER_ORG_ID));
      await expect(header.getByRole("link", { name: "Watch list", exact: true })).toBeVisible();
      for (const title of SECTIONS) await expect(section(page, title), title).toBeVisible();
      await expect(section(page, "Signal").getByTestId("scorecard-reasons")).toBeVisible();
      await expect(section(page, "Signal").getByText(/Worked out from our own records on/)).toBeVisible();
      // Operations managers have no commercial.view: no amounts, only the note.
      await expect(section(page, "Payment behaviour")).toContainText("Payment details need finance access.");
      await expect(section(page, "Payment behaviour").getByRole("table")).toHaveCount(0);
      for (const label of ["Workers placed", "Placed this year", "Workers with problems", "Oldest unpaid invoice"]) await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    });

    await test.step("the breadcrumb returns to the list", async () => {
      await page.getByRole("navigation", { name: /breadcrumb/i }).getByRole("link", { name: "Employer scorecards" }).click();
      await page.waitForURL((url) => url.pathname === LIST_PATH);
      await expect(page.getByRole("heading", { level: 1, name: "Employer scorecards" })).toBeVisible();
    });

    await test.step("an unknown or malformed id, or a non-employer organisation, is not found", async () => {
      // The scorecard streams its loading skeleton first, so the status can be 200: the not-found view is the check.
      const partnerOrg = process.env.E2E_PARTNER_ORG_ID;
      const paths = [`${LIST_PATH}/00000000-0000-4000-8000-000000000000`, `${LIST_PATH}/not-a-uuid`, ...(partnerOrg ? [scorecardPath(partnerOrg)] : [])];
      for (const path of paths) {
        expect([200, 404], path).toContain((await page.goto(path))?.status() ?? 0);
        await expect(page.getByRole("heading", { level: 1, name: "We couldn't find that page" }), path).toBeVisible();
        await expect(page.getByText(SIGNAL_TEXT), path).toHaveCount(0);
      }
    });

    expect(serverErrors()).toEqual([]);
  });

  test("the employer page card and the watch-list rows link to the scorecard", async ({ page }) => {
    test.skip(!hasCredentials("ops"), missingCredentials("ops"));
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", employerPath(OTHER_ORG_ID));

    await test.step("the employer page shows the Scorecard card", async () => {
      await expect(page.getByRole("heading", { level: 1, name: OTHER_NAME })).toBeVisible();
      const card = scorecardCard(page);
      await expect(card).toBeVisible();
      await expect(card.getByText(SIGNAL_TEXT)).toBeVisible();
      await expect(card).toContainText(/Workers placed: \d+ \(\d+ this year\)/);
      await expect(card.getByRole("link", { name: "Open the scorecard" })).toHaveAttribute("href", scorecardPath(OTHER_ORG_ID));
      await expectNoA11yViolations(page, { include: ['[data-testid="employer-scorecard-card"]'] });
    });

    await test.step("the card opens the scorecard; Add to the watch list links to the prefilled form", async () => {
      await scorecardCard(page).getByRole("link", { name: "Open the scorecard" }).click();
      await page.waitForURL((url) => url.pathname === scorecardPath(OTHER_ORG_ID));
      await expect(page.getByRole("heading", { level: 1, name: OTHER_NAME })).toBeVisible();
      const signal = (await section(page, "Signal").getByText(SIGNAL_TEXT).first().innerText()).replace(/^Signal:\s*/, "");
      const flagged = await section(page, "Signal").getByText(/On the watch list as/).count();
      const add = section(page, "Signal").getByRole("link", { name: "Add to the watch list" });
      if ((signal === "Watch" || signal === "Concern") && !flagged) {
        await expect(add).toHaveAttribute("href", `/admin/employer-watch/new?organizationId=${OTHER_ORG_ID}`);
      } else {
        await expect(add).toHaveCount(0);
      }
    });

    await test.step("each watch-list row links to that employer's scorecard", async () => {
      await page.goto(WATCH_HISTORY_PATH);
      await expect(page.getByRole("heading", { level: 1, name: "Employer watch list" })).toBeVisible();
      const rows = page.getByTestId("watch-row");
      test.skip((await rows.count()) === 0, "No watch-list history rows (d7-employer-watch has not run on this database)");
      const links = rows.getByTestId("scorecard-link");
      await expect(links).toHaveCount(await rows.count());
      const link = rows.filter({ hasText: OTHER_NAME }).first().getByRole("link", { name: `Scorecard for ${OTHER_NAME}`, exact: true });
      await expect(link).toHaveAttribute("href", scorecardPath(OTHER_ORG_ID));
      await link.click();
      await page.waitForURL((url) => url.pathname === scorecardPath(OTHER_ORG_ID));
      await expect(page.getByRole("heading", { level: 1, name: OTHER_NAME })).toBeVisible();
    });

    expect(serverErrors()).toEqual([]);
  });

  test("finance reaches the scorecard from the employer page and sees payments per currency", async ({ page }) => {
    test.skip(!hasCredentials("finance"), missingCredentials("finance"));
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "finance", employerPath(EMPLOYER_ORG_ID));

    await test.step("no menu item; the employer page card opens the scorecard", async () => {
      await expect(page.getByRole("heading", { level: 1, name: EMPLOYER_NAME })).toBeVisible();
      await expect(menuLink(page)).toHaveCount(0);
      await scorecardCard(page).getByRole("link", { name: "Open the scorecard" }).click();
      await page.waitForURL((url) => url.pathname === scorecardPath(EMPLOYER_ORG_ID));
      await expectHealthy(page, EMPLOYER_NAME);
    });

    await test.step("Payment behaviour shows each currency on its own row, never the finance-access note", async () => {
      const payments = section(page, "Payment behaviour");
      await expect(payments).toBeVisible();
      await expect(payments).not.toContainText("Payment details need finance access.");
      const table = payments.getByRole("table", { name: "Invoices to this employer, per currency" });
      if (await table.count()) {
        const currencies = await table.locator("tbody tr td:first-child").allInnerTexts();
        expect(currencies.length).toBeGreaterThan(0);
        for (const code of currencies) expect(code.trim()).toMatch(/^[A-Z]{3}$/);
        expect(new Set(currencies).size, "one row per currency").toBe(currencies.length);
        await expect(payments.getByRole("link", { name: "Open this employer’s invoices" })).toHaveAttribute("href", `/admin/commercial/invoices?org=${EMPLOYER_ORG_ID}`);
      } else {
        await expect(payments.getByText("No invoices issued")).toBeVisible();
      }
    });

    await test.step("the employer with issued invoices lists them per currency", async () => {
      const pendingOrg = process.env.E2E_ADMINOPS_PENDING_ORG_CHROMIUM_ID;
      test.skip(!pendingOrg, "E2E_ADMINOPS_PENDING_ORG_CHROMIUM_ID not set");
      await page.goto(scorecardPath(pendingOrg!));
      const payments = section(page, "Payment behaviour");
      await expect(payments).toBeVisible();
      const table = payments.getByRole("table", { name: "Invoices to this employer, per currency" });
      test.skip((await table.count()) === 0, "That employer has no issued invoices on this database");
      for (const code of await table.locator("tbody tr td:first-child").allInnerTexts()) expect(code.trim()).toMatch(/^[A-Z]{3}$/);
    });

    expect(serverErrors()).toEqual([]);
  });

  test("a Content Manager and the employer cannot open scorecards", async ({ browser, baseURL }) => {
    for (const role of ["content", "employer"] as const) test.skip(!hasCredentials(role), missingCredentials(role));
    test.setTimeout(300_000);

    await test.step("a Content Manager gets the no-access page", async () => {
      const content = await pageAs(browser, baseURL, "content", "/admin");
      for (const path of [LIST_PATH, scorecardPath(EMPLOYER_ORG_ID)]) {
        const response = await content.goto(path);
        expect(response?.status(), path).toBe(403);
        await expect(content.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
        await expect(content.getByText("Payment behaviour")).toHaveCount(0);
      }
      await expect(menuLink(content)).toHaveCount(0);
      await content.context().close();
    });

    await test.step("the employer never reaches a scorecard", async () => {
      const context = await browser.newContext({ baseURL, viewport: DESKTOP });
      const employer = await context.newPage();
      await signIn(employer, "employer", { returnTo: "/employer" });
      for (const path of [LIST_PATH, scorecardPath(EMPLOYER_ORG_ID)]) {
        const response = await employer.goto(path);
        const landed = new URL(employer.url()).pathname;
        expect(landed === path ? response?.status() : 403, `${path} (landed on ${landed})`).toBe(403);
        await expect(employer.getByRole("heading", { level: 1, name: /employer scorecard|E2E Employer Co/i })).toHaveCount(0);
        await expect(employer.getByText(SIGNAL_TEXT)).toHaveCount(0);
      }
      await context.close();
    });
  });

  test("switching the feature off hides the menu item, card and links and the pages are not found", async ({ page }) => {
    test.skip(!hasCredentials("admin"), missingCredentials("admin"));
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", employerPath(OTHER_ORG_ID));
    await expect(scorecardCard(page)).toBeVisible();
    await expect(menuLink(page).first()).toBeVisible();

    try {
      switchedOff = true;
      await setScorecardSwitch(page, false);
      await page.goto(employerPath(OTHER_ORG_ID));
      await expect(page.getByRole("heading", { level: 1, name: OTHER_NAME })).toBeVisible();
      await expect(scorecardCard(page)).toHaveCount(0);
      await expect(menuLink(page)).toHaveCount(0);
      await page.goto(WATCH_HISTORY_PATH);
      await expect(page.getByRole("heading", { level: 1, name: "Employer watch list" })).toBeVisible();
      await expect(page.getByTestId("scorecard-link")).toHaveCount(0);
      for (const path of [LIST_PATH, scorecardPath(OTHER_ORG_ID)]) {
        expect((await page.goto(path))?.status(), path).toBe(404);
        await expect(page.getByRole("heading", { level: 1, name: /couldn.t find/i })).toBeVisible();
        await expect(page.getByText(SIGNAL_TEXT)).toHaveCount(0);
      }
    } finally {
      await setScorecardSwitch(page, true);
      switchedOff = false;
    }

    await page.goto(employerPath(OTHER_ORG_ID));
    await expect(scorecardCard(page)).toBeVisible();
    expect((await page.goto(LIST_PATH))?.status()).toBeLessThan(400);
    await expect(page.getByRole("heading", { level: 1, name: "Employer scorecards" })).toBeVisible();
    expect(serverErrors()).toEqual([]);
  });
});

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { chooseOption, dismissConsentBanner, openDialog, signInAs, unique, watchServerErrors } from "./admin-ops-helpers";
import { expectNoA11yViolations, expectNoHorizontalScroll, hasCredentials, missingCredentials, signInWith, type Role } from "./support";

/**
 * Employer watch list (ops.employer_watch), desktop only. Only "E2E Other Employer Co" (unverified, a draft
 * requirement, no workers) is ever flagged, so a temporary Do not send flag cannot break other specs.
 * - Operations staff add a Watch flag and a Do not send flag from the employer page; the banner, the list tabs and the
 *   badges in the organisation and requirement lists follow.
 * - On the requirement page the Do not send banner blocks it; a manager allows it with a reason and removes the
 *   allowance again from the employer card.
 * - The add page takes the URL contract (?organizationId=&reason=) other features link with.
 * - Finance (orgs.view only) sees the list and the card read-only; a Content Manager gets the no-access page.
 * - The employer itself never sees any of it.
 * - With the switch off the menu item, banner, card and badges disappear and the page is not found.
 * - Clearing both flags keeps them as history (Cleared tab and the card's History).
 * The tests run in order in one worker (serial): each step builds on the flags the previous one added.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const ORG_ID = process.env.E2E_OTHER_EMPLOYER_ORG_ID ?? "";
const REQUIREMENT_ID = process.env.E2E_OTHER_EMPLOYER_REQUIREMENT_ID ?? "";
const OTHER_EMPLOYER = { email: process.env.E2E_OTHER_EMPLOYER_EMAIL ?? "", password: process.env.E2E_OTHER_EMPLOYER_PASSWORD ?? "" };
/** Seeded by `npm run db:seed:e2e` (src/server/seed/e2e.ts, e2e-employer.ts). */
const ORG_NAME = "E2E Other Employer Co";
const REQUIREMENT_TITLE = "E2E Other employer draft requirement (test)";
const OPS_NAME = "E2E Operations Admin";

const EMPLOYER_PATH = `/admin/organizations/${ORG_ID}`;
const REQUIREMENT_PATH = `/admin/requirements/${REQUIREMENT_ID}`;
const LIST_PATH = "/admin/employer-watch";

// Unique per run, so rows from earlier runs (kept as history) never match.
const RUN = unique();
const WATCH_DETAILS = `E2E test ${RUN}: salary paid 20 days late`;
const DNS_DETAILS = `E2E test ${RUN}: a worker reported verbal abuse by the site supervisor`;
const ALLOW_REASON = `E2E: allowed for test ${RUN}`;
const CLEAR_REASON = `E2E cleanup ${RUN}`;

const watchCard = (page: Page): Locator => page.getByRole("region", { name: "Watch list" });
const banner = (page: Page): Locator => page.getByTestId("employer-watch-banner");
const flagItems = (page: Page): Locator => watchCard(page).getByTestId("watch-flag");
const listRow = (page: Page, text: string): Locator => page.getByTestId("watch-row").filter({ hasText: text });

/**
 * Shared top bar, not part of this feature: with more than nine unread notifications the bell shows "9+" while its
 * name says "Notifications, 12 unread" (axe label-content-name-mismatch). Other specs keep adding staff
 * notifications in parallel, so full-page scans leave the bell out; everything else on the page is checked.
 */
const A11Y = { exclude: ['button[data-slot="popover-trigger"][aria-label^="Notifications"]'] };

/** Like admin-ops-helpers expectHealthyPage (renders, one h1, no sideways scroll, axe) with the bell left out. */
async function expectHealthyPage(page: Page, path: string, h1: string): Promise<void> {
  const response = await page.goto(path);
  expect(response?.status(), path).toBeLessThan(400);
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading, path).toHaveCount(1);
  await expect(heading, path).toHaveText(h1);
  await expect(page.getByText("Something went wrong"), path).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page, A11Y);
}

/** Axe on the page as it is after a save, once the success toast has gone (it fades in and out over the page). */
async function expectWatchPageA11y(page: Page): Promise<void> {
  await page.reload();
  await expect(banner(page)).toBeVisible();
  await expectNoA11yViolations(page, A11Y);
}

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

/** Clear every active flag on the employer card (keeping nothing on Watch). Returns how many were cleared. */
async function clearActiveFlags(page: Page, reason: string): Promise<number> {
  await page.goto(EMPLOYER_PATH);
  await expect(watchCard(page)).toBeVisible();
  const clear = watchCard(page).getByTestId("clear-watch-flag");
  const dialog = page.getByRole("dialog");
  let cleared = 0;
  for (let left = await clear.count(); left > 0; left--) {
    await openDialog(page, clear.first());
    await expect(dialog.getByRole("heading", { name: "Clear this flag" })).toBeVisible();
    const keep = dialog.getByRole("checkbox", { name: "Keep the employer on Watch" });
    if (await keep.count()) await expect(keep).not.toBeChecked();
    await dialog.getByLabel("Why it can be cleared").fill(reason);
    await dialog.getByRole("button", { name: "Clear flag" }).click();
    await expect(page.getByText("Flag cleared. The history is kept.").first()).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(clear).toHaveCount(left - 1);
    cleared++;
  }
  return cleared;
}

/** Switch ops.employer_watch on or off on the Modules page (needs settings access: the admin account). */
async function setWatchSwitch(page: Page, on: boolean): Promise<void> {
  const toggle = page.getByTestId("toggle-ops.employer_watch");
  await page.goto("/admin/settings/modules");
  await expect(toggle).toHaveAttribute("aria-label", /^Employer watch list/);
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
    await toggle.click();
    await expect(page.getByText(new RegExp(`^Employer watch list .* switched ${on ? "on" : "off"}$`))).toBeVisible();
  }
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
}

let finishedCleanly = false;

test.describe("employer watch list", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(!ORG_ID || !REQUIREMENT_ID, "E2E_OTHER_EMPLOYER_ORG_ID / E2E_OTHER_EMPLOYER_REQUIREMENT_ID not set");
  test.use({ viewport: DESKTOP });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async ({ browser, baseURL }) => {
    test.skip(!hasCredentials("ops"), missingCredentials("ops"));
    test.setTimeout(300_000);
    // Idempotent: clear anything an earlier, interrupted run left on the employer.
    const page = await pageAs(browser, baseURL, "ops", EMPLOYER_PATH);
    await clearActiveFlags(page, "E2E cleanup before the run");
    await page.context().close();
  });

  test.afterAll(async ({ browser, baseURL }) => {
    if (finishedCleanly || !hasCredentials("admin")) return;
    test.setTimeout(300_000);
    // A step failed part-way: make sure the switch is on and the employer carries no flags.
    const page = await pageAs(browser, baseURL, "admin", "/admin/settings/modules");
    await setWatchSwitch(page, true);
    await clearActiveFlags(page, "E2E cleanup after a failed run");
    await page.context().close();
  });

  test("operations staff open the list; the employer is not on it", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", LIST_PATH);
    await expectHealthyPage(page, `${LIST_PATH}?tab=do_not_send`, "Employer watch list");
    await expect(page.getByRole("link", { name: "Add an employer" })).toBeVisible();
    await expect(listRow(page, ORG_NAME)).toHaveCount(0);
    if (!(await page.getByTestId("watch-row").count())) await expect(page.getByText("No employer is marked Do not send")).toBeVisible();
    await expect(page.getByRole("navigation").getByRole("link", { name: "Employer watch list" }).first()).toBeVisible();
    expect(serverErrors()).toEqual([]);
  });

  test("staff add Watch and Do not send flags from the employer page", async ({ page }) => {
    test.setTimeout(420_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", EMPLOYER_PATH);
    const card = watchCard(page);
    const dialog = page.getByRole("dialog");
    const add = card.getByTestId("add-watch-flag");

    await test.step("the card says the employer is not on the watch list", async () => {
      await expect(card.getByText("Not on the watch list")).toBeVisible();
      await expect(banner(page)).toHaveCount(0);
    });

    await test.step("the add dialog opens with Enter and closes with Escape", async () => {
      await expect(async () => {
        await add.focus();
        await page.keyboard.press("Enter");
        await expect(dialog).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 20_000 });
      await expect(dialog.getByRole("heading", { name: "Add to the watch list" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(add).toBeFocused();
    });

    await test.step("staff add a Watch flag for late pay", async () => {
      await openDialog(page, add);
      await expectNoA11yViolations(page, { include: ['[role="dialog"]'] });
      await expect(dialog.getByRole("combobox", { name: "Level" })).toContainText("Watch");
      await chooseOption(page, "Reason", "Late pay", dialog);
      await dialog.getByLabel("What happened").fill(WATCH_DETAILS);
      await dialog.getByRole("button", { name: "Add to watch list" }).click();
      await expect(page.getByText("Added to the watch list.")).toBeVisible();
      await expect(dialog).toBeHidden();
      await expect(banner(page)).toContainText(`${ORG_NAME} is on the watch list`);
      await expect(banner(page)).toContainText(`Watch · Late pay · since`);
      await expect(banner(page)).toContainText(`added by ${OPS_NAME}`);
      await expect(banner(page), "banners never show the details").not.toContainText(WATCH_DETAILS);
      const item = flagItems(page).filter({ hasText: WATCH_DETAILS });
      await expect(item).toHaveCount(1);
      await expect(item).toContainText("Late pay");
      await expect(item).toContainText(`Staff report · added by ${OPS_NAME}`);
      await expectWatchPageA11y(page);
    });

    await test.step("staff add a Do not send flag for abuse", async () => {
      await openDialog(page, add);
      await chooseOption(page, "Level", "Do not send", dialog);
      await chooseOption(page, "Reason", "Abuse or harassment", dialog);
      await dialog.getByLabel("What happened").fill(DNS_DETAILS);
      await dialog.getByRole("button", { name: "Add to watch list" }).click();
      await expect(page.getByText("Marked Do not send. Staff who move workers were told.")).toBeVisible();
      await expect(dialog).toBeHidden();
      await expect(banner(page)).toContainText(`Do not send workers to ${ORG_NAME}`);
      await expect(banner(page)).toContainText("Do not send · Abuse or harassment");
      await expect(banner(page)).toContainText("Watch · Late pay");
      await expect(banner(page)).not.toContainText(DNS_DETAILS);
      await expect(flagItems(page)).toHaveCount(2);
      await expect(flagItems(page).filter({ hasText: DNS_DETAILS })).toContainText("Abuse or harassment");
    });

    await test.step("the list tabs show each flag with its details", async () => {
      await page.goto(`${LIST_PATH}?tab=do_not_send`);
      await expect(listRow(page, DNS_DETAILS)).toHaveCount(1);
      await expect(listRow(page, DNS_DETAILS)).toContainText(ORG_NAME);
      await expect(listRow(page, DNS_DETAILS)).toContainText("Abuse or harassment");
      await expect(listRow(page, WATCH_DETAILS)).toHaveCount(0);
      await page.goto(`${LIST_PATH}?tab=watch`);
      await expect(listRow(page, WATCH_DETAILS)).toHaveCount(1);
      await expect(listRow(page, WATCH_DETAILS)).toContainText("Late pay");
      await expect(listRow(page, DNS_DETAILS)).toHaveCount(0);
      await page.getByRole("link", { name: ORG_NAME }).first().click();
      await page.waitForURL(new RegExp(`${EMPLOYER_PATH}#employer-watch$`));
    });

    await test.step("the organisation and requirement lists show the Do not send badge", async () => {
      await page.goto(`/admin/organizations?type=employer&q=${encodeURIComponent(ORG_NAME)}`);
      await expect(page.getByRole("row", { name: new RegExp(ORG_NAME) })).toContainText("Do not send");
      // The seeded requirement is an employer draft, so it is listed under Draft (not in the default Open view).
      await page.goto(`/admin/requirements?status=draft&q=${encodeURIComponent("Other employer draft requirement")}`);
      await expect(page.getByRole("row", { name: new RegExp(REQUIREMENT_TITLE.replace(/[()]/g, "\\$&")) })).toContainText("Do not send");
    });

    expect(serverErrors()).toEqual([]);
  });

  test("a manager allows the blocked requirement with a reason, then removes the allowance", async ({ page }) => {
    test.setTimeout(420_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", REQUIREMENT_PATH);
    const allowForm = banner(page).getByTestId("employer-watch-allow");
    const allowSummary = banner(page).locator("summary", { hasText: "Allow this requirement" });

    await test.step("the requirement page says it is blocked", async () => {
      await expect(banner(page)).toContainText(`Do not send workers to ${ORG_NAME}`);
      await expect(banner(page)).toContainText("Moving this requirement forward is blocked until the flag is cleared or this requirement is allowed.");
      await expect(allowSummary).toBeVisible();
    });

    await test.step("an empty reason is refused next to the field", async () => {
      await allowSummary.click();
      const reason = allowForm.getByLabel("Why it is safe to go ahead");
      await expect(reason).toBeVisible();
      await allowForm.getByRole("button", { name: "Allow this requirement" }).click();
      await expect(reason).toHaveAttribute("aria-invalid", "true");
      await expect(banner(page)).toContainText("Moving this requirement forward is blocked");
    });

    await test.step("with a reason the requirement is allowed", async () => {
      await allowForm.getByLabel("Why it is safe to go ahead").fill(ALLOW_REASON);
      await allowForm.getByRole("button", { name: "Allow this requirement" }).click();
      await expect(page.getByText("Allowed. Staff can go ahead with this one.")).toBeVisible();
      await expect(banner(page)).toContainText(`Allowed for this requirement by ${OPS_NAME} on`);
      await expect(banner(page)).toContainText(ALLOW_REASON);
      await expect(allowSummary).toHaveCount(0);
      await expectWatchPageA11y(page);
    });

    await test.step("the employer card lists the allowance; removing it needs a confirmation", async () => {
      await page.goto(EMPLOYER_PATH);
      const allowance = watchCard(page).getByTestId("watch-allowance").filter({ hasText: ALLOW_REASON });
      await expect(allowance).toHaveCount(1);
      await expect(allowance).toContainText(REQUIREMENT_TITLE);
      await expect(allowance).toContainText(`by ${OPS_NAME}`);
      await allowance.getByRole("button", { name: /^Remove the allowance for / }).click();
      const confirm = page.getByRole("alertdialog");
      await expect(confirm).toContainText("Remove this allowance?");
      await confirm.getByRole("button", { name: "Remove", exact: true }).click();
      await expect(page.getByText("Allowance removed. The step is blocked again.")).toBeVisible();
      await expect(allowance).toHaveCount(0);
    });

    await test.step("the requirement is blocked again", async () => {
      await page.goto(REQUIREMENT_PATH);
      await expect(banner(page)).toContainText("Moving this requirement forward is blocked");
      await expect(allowSummary).toBeVisible();
    });

    expect(serverErrors()).toEqual([]);
  });

  test("the add page takes the employer and reason from the link", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", LIST_PATH);
    await expectHealthyPage(page, `${LIST_PATH}/new?organizationId=${ORG_ID}&reason=contract_switching`, "Add an employer to the watch list");
    const form = page.getByTestId("employer-watch-new");
    await expect(form.getByRole("combobox", { name: "Employer" })).toContainText(ORG_NAME);
    await expect(form.getByRole("combobox", { name: "Reason" })).toContainText("Contract switching (different job or pay)");
    await form.getByRole("combobox", { name: "Level" }).click();
    await expect(page.getByRole("option")).toHaveText(["Watch", "Do not send"]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("option")).toHaveCount(0);
    // Leave without saving: the employer still has exactly the two flags.
    await page.goto(EMPLOYER_PATH);
    await expect(flagItems(page)).toHaveCount(2);
    expect(serverErrors()).toEqual([]);
  });

  test("finance sees the list and the card read-only; content staff are refused", async ({ browser, baseURL }) => {
    for (const role of ["finance", "content"] as const) test.skip(!hasCredentials(role), missingCredentials(role));
    test.setTimeout(300_000);

    await test.step("finance (orgs.view) reads the list without an Add button", async () => {
      const finance = await pageAs(browser, baseURL, "finance", `${LIST_PATH}?tab=do_not_send`);
      const errors = watchServerErrors(finance);
      await expect(finance.getByRole("heading", { level: 1, name: "Employer watch list" })).toBeVisible();
      await expect(listRow(finance, DNS_DETAILS)).toHaveCount(1);
      await expect(finance.getByRole("link", { name: "Add an employer" })).toHaveCount(0);

      await finance.goto(EMPLOYER_PATH);
      await expect(banner(finance)).toContainText(`Do not send workers to ${ORG_NAME}`);
      await expect(flagItems(finance)).toHaveCount(2);
      await expect(watchCard(finance).getByTestId("add-watch-flag")).toHaveCount(0);
      await expect(watchCard(finance).getByTestId("clear-watch-flag")).toHaveCount(0);
      await expect(finance.getByTestId("employer-watch-allow")).toHaveCount(0);
      await expect(finance.getByRole("button", { name: /^Remove the allowance/ })).toHaveCount(0);

      // Adding needs orgs.manage or candidates.manage.
      const response = await finance.goto(`${LIST_PATH}/new?organizationId=${ORG_ID}`);
      expect(response?.status()).toBe(403);
      await expect(finance.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
      expect(errors()).toEqual([]);
      await finance.context().close();
    });

    await test.step("a Content Manager gets the no-access page", async () => {
      const content = await pageAs(browser, baseURL, "content", "/admin");
      for (const path of [LIST_PATH, `${LIST_PATH}/new`]) {
        const response = await content.goto(path);
        expect(response?.status(), path).toBe(403);
        await expect(content.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
        await expect(content.getByText(DNS_DETAILS)).toHaveCount(0);
      }
      await expect(content.getByRole("link", { name: "Employer watch list" })).toHaveCount(0);
      await content.context().close();
    });
  });

  test("the flagged employer never sees the watch list", async ({ page }) => {
    test.skip(!OTHER_EMPLOYER.email || !OTHER_EMPLOYER.password, "E2E_OTHER_EMPLOYER_EMAIL / _PASSWORD not set");
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInWith(page, OTHER_EMPLOYER, { returnTo: "/employer" });
    await dismissConsentBanner(page);
    for (const path of ["/employer", `/employer/requirements/${REQUIREMENT_ID}`]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBeLessThan(400);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const text = await page.locator("body").innerText();
      expect(text, path).not.toMatch(/watch list|do not send/i);
      const html = await page.content();
      for (const secret of [WATCH_DETAILS, DNS_DETAILS, ALLOW_REASON, "employer_watch"]) expect(html.includes(secret), `${path} leaks ${secret}`).toBe(false);
    }
    expect(serverErrors()).toEqual([]);
  });

  test("switching the feature off hides the menu item, banner, card and badges", async ({ page }) => {
    test.skip(!hasCredentials("admin"), missingCredentials("admin"));
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", EMPLOYER_PATH);
    await expect(banner(page)).toBeVisible();
    await expect(watchCard(page)).toBeVisible();
    const menuLink = page.getByRole("navigation").getByRole("link", { name: "Employer watch list" });
    await expect(menuLink.first()).toBeVisible();

    try {
      await setWatchSwitch(page, false);
      await page.goto(EMPLOYER_PATH);
      await expect(page.getByRole("heading", { level: 1, name: ORG_NAME })).toBeVisible();
      await expect(banner(page)).toHaveCount(0);
      await expect(watchCard(page)).toHaveCount(0);
      await expect(menuLink).toHaveCount(0);
      await page.goto(`/admin/organizations?type=employer&q=${encodeURIComponent(ORG_NAME)}`);
      await expect(page.getByRole("row", { name: new RegExp(ORG_NAME) })).toBeVisible();
      await expect(page.getByRole("row", { name: new RegExp(ORG_NAME) })).not.toContainText("Do not send");
      for (const path of [LIST_PATH, `${LIST_PATH}/new?organizationId=${ORG_ID}`]) {
        expect((await page.goto(path))?.status(), path).toBe(404);
        await expect(page.getByRole("heading", { level: 1, name: /couldn.t find/i })).toBeVisible();
        await expect(page.getByText(DNS_DETAILS)).toHaveCount(0);
      }
    } finally {
      await setWatchSwitch(page, true);
    }
    await page.goto(EMPLOYER_PATH);
    await expect(banner(page)).toContainText(`Do not send workers to ${ORG_NAME}`);
    await expect(flagItems(page)).toHaveCount(2);
    expect(serverErrors()).toEqual([]);
  });

  test("clearing both flags keeps them as history", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", EMPLOYER_PATH);
    expect(await clearActiveFlags(page, CLEAR_REASON)).toBe(2);
    await expect(watchCard(page).getByText("Not on the watch list")).toBeVisible();
    await expect(banner(page)).toHaveCount(0);

    const history = watchCard(page).getByTestId("watch-history");
    await history.locator("summary").click();
    for (const details of [WATCH_DETAILS, DNS_DETAILS]) {
      await expect(history.getByRole("listitem").filter({ hasText: details })).toContainText(`Cleared by ${OPS_NAME} on`);
      await expect(history.getByRole("listitem").filter({ hasText: details })).toContainText(CLEAR_REASON);
    }

    await expectHealthyPage(page, `${LIST_PATH}?tab=cleared`, "Employer watch list");
    for (const details of [WATCH_DETAILS, DNS_DETAILS]) {
      await expect(listRow(page, details)).toHaveCount(1);
      await expect(listRow(page, details)).toContainText(`Cleared by ${OPS_NAME} on`);
      await expect(listRow(page, details)).toContainText(CLEAR_REASON);
    }
    await page.goto(`${LIST_PATH}?tab=do_not_send`);
    await expect(listRow(page, ORG_NAME)).toHaveCount(0);
    expect(serverErrors()).toEqual([]);
    finishedCleanly = true;
  });
});

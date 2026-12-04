import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { chooseOption, dismissConsentBanner, expectHealthyPage, expectVisibleKeyboardFocus, openDialog, signInAs, unique, watchServerErrors } from "./admin-ops-helpers";
import { uploadPdf } from "./partner-institution-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials, signIn, type Role } from "./support";

/**
 * Employer papers per requirement (ops.employer_papers), desktop only:
 * - The employer submits an overseas requirement (Saudi Arabia) and operations staff approve it, so it is in delivery
 *   and the demand letter, power of attorney and employment contract are expected ("Missing papers", "3 missing").
 * - Staff add a demand letter (validation keeps the typed values), open it through the access-checked file route,
 *   edit it with a replacement file (the old file stops opening) and delete it (its file stops opening too).
 * - A Content Manager (no requirements.view) gets 403 for the file and the requirement page.
 * - With the switch off the card and the "Papers" column are gone; the switch is always turned back on.
 * The tests run in order in one worker: the switch test must not overlap the papers test.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const FILE_HREF = /^\/api\/v1\/files\/[0-9a-f-]{36}/;

/** YYYY-MM-DD `offset` days from today in the business time zone (Asia/Kolkata). */
function istDay(offset: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offset * 86_400_000));
}

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

const papersCard = (page: Page): Locator => page.getByRole("region", { name: /^Employer papers \(\d+\)$/ });
const paperList = (page: Page): Locator => papersCard(page).getByRole("list", { name: "Employer papers" });
const missingCallout = (page: Page): Locator => papersCard(page).getByText(/^Not uploaded yet:/);

/** The "Papers" cell of the requirement's row on /admin/requirements (table view). */
async function expectPapersColumn(page: Page, title: string, text: string): Promise<void> {
  await page.goto(`/admin/requirements?q=${encodeURIComponent(title)}`);
  await expect(page.getByRole("columnheader", { name: "Papers" })).toBeVisible();
  await expect(page.getByRole("row", { name: new RegExp(title) })).toContainText(text);
}

/** The paper's file link, once the upload has passed the security check (reloads while it is still being checked). */
async function paperHref(page: Page, item: Locator): Promise<string> {
  const link = item.getByRole("link").first();
  await expect(async () => {
    if (!(await link.count())) await page.reload();
    await expect(link).toHaveAttribute("href", FILE_HREF, { timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  return (await link.getAttribute("href"))!;
}

let requirementPath = "";

test.describe("employer papers per requirement", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.use({ viewport: DESKTOP });
  // In order, in one worker: the switch test turns the feature off for everyone while it runs.
  test.describe.configure({ mode: "default" });

  test("staff keep a requirement's papers; people without requirements.view are refused", async ({ page, browser, baseURL }) => {
    for (const role of ["employer", "ops", "content"] as const) test.skip(!hasCredentials(role), missingCredentials(role));
    test.setTimeout(480_000);
    const serverErrors = watchServerErrors(page);
    const title = `E2E Papers ${unique()}`;

    await test.step("the employer submits an overseas requirement", async () => {
      const employer = await pageAs(browser, baseURL, "employer", "/employer/requirements/new");
      const employerErrors = watchServerErrors(employer);
      await employer.getByLabel("Requirement title").fill(title);
      const line = employer.getByTestId("requirement-line").first();
      await line.getByLabel("Role / trade").fill("Pipe fitter");
      await line.getByLabel("Positions").fill("2");
      await chooseOption(employer, "Country of work", /Saudi Arabia/);
      await employer.getByRole("button", { name: "Submit to Venkat Sai" }).click();
      await employer.waitForURL(/\/employer\/requirements\/[0-9a-f-]{36}$/, { timeout: 90_000 });
      await expect(employer.getByRole("heading", { level: 1, name: title })).toBeVisible();
      expect(employerErrors()).toEqual([]);
      await employer.context().close();
    });

    await test.step("operations staff approve it and open the requirement", async () => {
      await signInAs(page, "ops", `/admin/approvals?q=${encodeURIComponent(title)}`);
      await page.getByRole("link", { name: new RegExp(title) }).first().click();
      await expect(page.getByRole("heading", { level: 1, name: new RegExp(title) })).toBeVisible();
      const decision = page.getByTestId("approval-decision-form");
      await chooseOption(page, "Decision", "Approve", decision);
      await decision.getByRole("button", { name: "Record decision" }).click();
      await expect(page.getByTestId("approval-decision-form")).toHaveCount(0);
      await page.getByRole("link", { name: "Open the record" }).first().click();
      await page.waitForURL(/\/admin\/requirements\/[0-9a-f-]{36}$/, { timeout: 90_000 });
      requirementPath = new URL(page.url()).pathname;
    });

    await test.step("an approved overseas requirement shows its three papers as missing", async () => {
      await expect(papersCard(page)).toBeVisible();
      await expect(papersCard(page).getByRole("heading", { name: "Employer papers (0)" })).toBeVisible();
      await expect(papersCard(page).getByText("No papers yet")).toBeVisible();
      await expect(missingCallout(page)).toHaveText("Not uploaded yet: Demand letter, Power of attorney, Employment contract.");
      await expectPapersColumn(page, title, "3 missing");
      await page.goto(requirementPath);
    });

    const dialog = page.getByRole("dialog");
    await test.step("the add form explains its errors and keeps what was typed", async () => {
      await openDialog(page, page.getByTestId("employer-paper-add"));
      await expect(dialog.getByRole("heading", { name: "Add an employer paper" })).toBeVisible();
      await expectNoA11yViolations(page, { include: ['[role="dialog"]'] });
      await chooseOption(page, "Type", "Other paper", dialog);
      await dialog.getByLabel(/^Issued on/).fill(istDay(0));
      await dialog.getByLabel(/^Expires on/).fill(istDay(-1));
      await uploadPdf(dialog, "Paper (PDF or photo)", "demand-letter.pdf");
      await dialog.getByRole("button", { name: "Add paper" }).click();
      await expect(dialog.getByLabel(/^Name/)).toHaveAttribute("aria-invalid", "true");
      await expect(dialog.getByLabel(/^Expires on/)).toHaveAttribute("aria-invalid", "true");
      await expect(dialog.getByText("Write a name for this paper").first()).toBeVisible();
      await expect(dialog.getByText("The expiry date cannot be before the issue date").first()).toBeVisible();
      await expect(dialog).toBeVisible();
      await expect(dialog.getByLabel("Type").first()).toContainText("Other paper");
      await expect(dialog.getByLabel(/^Issued on/)).toHaveValue(istDay(0));
      await expect(dialog.getByLabel(/^Expires on/)).toHaveValue(istDay(-1));
      await expect(dialog.getByRole("button", { name: "Remove demand-letter.pdf" })).toBeVisible();
    });

    await test.step("staff add the demand letter", async () => {
      await chooseOption(page, "Type", "Demand letter", dialog);
      await dialog.getByLabel(/^Reference number/).fill("DL-E2E-1");
      await dialog.getByLabel(/^Issued on/).fill(istDay(-30));
      await dialog.getByLabel(/^Expires on/).fill(istDay(1));
      await chooseOption(page, /^Attestation/, /^Attested$/, dialog);
      await dialog.getByLabel(/^Attested on/).fill(istDay(-20));
      await dialog.getByRole("button", { name: "Add paper" }).click();
      await expect(page.getByText("Paper added.")).toBeVisible();
      await expect(dialog).toBeHidden();
      await expect(papersCard(page).getByRole("heading", { name: "Employer papers (1)" })).toBeVisible();
      const item = paperList(page).getByRole("listitem").filter({ hasText: "Demand letter" });
      await expect(item).toHaveCount(1);
      await expect(item).toContainText("Ref DL-E2E-1");
      await expect(item).toContainText("Expires in 1 day");
      await expect(item).toContainText("Attested");
      await expect(missingCallout(page)).toHaveText("Not uploaded yet: Power of attorney, Employment contract.");
    });

    const item = paperList(page).getByRole("listitem").filter({ hasText: "Demand letter" });
    const firstHref = await test.step("staff open the paper through the access-checked file route", async () => {
      const href = await paperHref(page, item);
      const response = await page.request.get(href);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toBe("application/pdf");
      expect(response.headers()["cache-control"]).toContain("no-store");
      expect((await response.body()).subarray(0, 4).toString()).toBe("%PDF");
      return href;
    });

    await test.step("the requirements table counts two missing papers", async () => {
      await expectPapersColumn(page, title, "2 missing");
      await page.goto(requirementPath);
    });

    const secondHref = await test.step("staff edit the paper and replace its file", async () => {
      await openDialog(page, page.getByRole("button", { name: "Edit Demand letter" }));
      await expect(dialog.getByRole("heading", { name: "Edit Demand letter" })).toBeVisible();
      await expect(dialog.getByLabel(/^Reference number/)).toHaveValue("DL-E2E-1");
      await dialog.getByLabel(/^Expires on/).fill(istDay(200));
      await uploadPdf(dialog, "Replace the file (optional)", "demand-letter-v2.pdf");
      await dialog.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("Paper saved.")).toBeVisible();
      await expect(dialog).toBeHidden();
      await expect(item).toContainText("Valid");
      await expect(item).not.toContainText("Expires in");
      const href = await paperHref(page, item);
      expect(href).not.toBe(firstHref);
      expect((await page.request.get(firstHref)).status(), "the replaced file no longer opens").toBe(404);
      expect((await page.request.get(href)).status()).toBe(200);
      return href;
    });

    await test.step("the page with a paper is healthy and keyboard focus is visible", async () => {
      await expectHealthyPage(page, requirementPath);
      await expect(item).toHaveCount(1);
      await expectVisibleKeyboardFocus(page);
    });

    await test.step("staff without requirements.view cannot open the paper or the requirement", async () => {
      const content = await pageAs(browser, baseURL, "content", "/admin");
      expect((await content.request.get(secondHref)).status()).toBe(403);
      const response = await content.goto(requirementPath);
      expect(response?.status()).toBe(403);
      await expect(content.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
      await expect(content.getByText("DL-E2E-1")).toHaveCount(0);
      await content.context().close();
    });

    await test.step("staff delete the paper and its file stops opening", async () => {
      await page.goto(requirementPath);
      await openDialog(page, page.getByRole("button", { name: "Edit Demand letter" }));
      await dialog.getByTestId("employer-paper-delete").click();
      const confirm = page.getByRole("alertdialog");
      await expect(confirm).toContainText("Delete this paper?");
      await confirm.getByRole("button", { name: "Delete paper" }).click();
      await expect(page.getByText("Paper deleted.")).toBeVisible();
      await expect(papersCard(page).getByRole("heading", { name: "Employer papers (0)" })).toBeVisible();
      await expect(papersCard(page).getByText("No papers yet")).toBeVisible();
      await expect(missingCallout(page)).toHaveText("Not uploaded yet: Demand letter, Power of attorney, Employment contract.");
      expect((await page.request.get(secondHref)).status(), "the deleted paper's file no longer opens").toBe(404);
    });

    expect(serverErrors()).toEqual([]);
  });

  test("switching the feature off hides the card and the Papers column", async ({ page }) => {
    test.skip(!hasCredentials("admin"), missingCredentials("admin"));
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signIn(page, "admin", { returnTo: "/admin/requirements" });
    await dismissConsentBanner(page);
    if (!requirementPath) {
      // Run on its own: any requirement shows the card while the switch is on.
      const href = await page.getByRole("table").getByRole("link", { name: /.+/ }).first().getAttribute("href");
      requirementPath = new URL(href!, page.url()).pathname;
    }
    await page.goto(requirementPath);
    await expect(papersCard(page)).toBeVisible();

    const toggle = page.getByTestId("toggle-ops.employer_papers");
    const setSwitch = async (on: boolean) => {
      await page.goto("/admin/settings/modules");
      await expect(toggle).toHaveAttribute("aria-label", /^Employer papers on requirements/);
      if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
        await toggle.click();
        await expect(page.getByText(new RegExp(`^Employer papers on requirements .* switched ${on ? "on" : "off"}$`))).toBeVisible();
      }
      await page.reload();
      await expect(toggle).toHaveAttribute("aria-checked", String(on));
    };

    try {
      await setSwitch(false);
      await page.goto(requirementPath);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Details" })).toBeVisible();
      await expect(papersCard(page)).toHaveCount(0);
      await expect(page.getByTestId("employer-paper-add")).toHaveCount(0);
      await page.goto("/admin/requirements");
      await expect(page.getByRole("columnheader").first()).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Papers" })).toHaveCount(0);
    } finally {
      await setSwitch(true);
    }
    await page.goto(requirementPath);
    await expect(papersCard(page)).toBeVisible();
    expect(serverErrors()).toEqual([]);
  });
});

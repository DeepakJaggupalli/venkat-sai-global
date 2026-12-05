import { readFile } from "node:fs/promises";

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

import { chooseOption, dismissConsentBanner, expectVisibleKeyboardFocus, openDialog, signInAs, unique, watchServerErrors } from "./admin-ops-helpers";
import { query } from "./d2-family-contacts-helpers";
import { uploadPdf } from "./partner-institution-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials, type Role } from "./support";

/**
 * Shortlist links for employers (ops.employer_shortlists), desktop only:
 * - A company sends a requirement on the public form (no organisation, no papers) and operations staff approve it. A
 *   worker sends a two-page US-letter CV on Send your CV.
 * - Staff make a shortlist, add the worker from the CV search, cannot share until the worker's agreement is confirmed,
 *   upload a one-page US-letter CV copy and share with initials (full names are disabled: the employer is not trusted).
 * - The employer opens the private link without an account: initials only, no phone, the confidentiality note and the
 *   Venkat Sai assessment wording; downloads the one-page A4 profile sheet and answers Interview with a note.
 * - Staff see the answer, the note, the activity and the counts; the "answered" alert is queued for them without names,
 *   notes or the link; the preview shows the page with the form switched off. A Content Manager is refused, and forged
 *   links or unknown candidate numbers give 404.
 * - With a current demand letter the employer is trusted: Share again with full names stops the old link, the new one
 *   shows the full name and its CV pack is an A4 cover plus the one-page copy (never the two original CV pages).
 *   Stop link ends the page and its PDFs (410).
 * - With the switch off the requirement card, the builder and the employer page are gone; it is always switched back on.
 * The tests run in order in one worker and share the requirement and shortlist made by the first one.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** The shortlist's own pages (profile sheet, cover) are A4; the CVs below are US Letter, so their pages are easy to spot. */
const A4 = "595x842";
const LETTER: [number, number] = [612, 792];
/** Staff pages: the shared bell's visible "9+" is not part of its accessible name once many alerts pile up (other specs). */
const STAFF_SCAN = { exclude: ['button[aria-label^="Notifications"]'] };

/** A valid Indian mobile number, different for each run. */
const mobile = (): string => `98${String(Date.now() % 100_000_000).padStart(8, "0")}`;

async function letterPdf(pages: number, text: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= pages; i++) doc.addPage(LETTER).drawText(`${text}, page ${i}`, { x: 72, y: 700, size: 14 });
  return Buffer.from(await doc.save());
}

function pageSizes(pdf: PDFDocument): string[] {
  return pdf.getPages().map((p) => `${Math.round(p.getWidth())}x${Math.round(p.getHeight())}`);
}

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

/** The employer: a fresh browser context with no session (the link is the only credential). */
async function employerPage(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  return context.newPage();
}

/** Download a link's file and read it as a PDF. */
async function downloadPdf(page: Page, link: Locator): Promise<{ pdf: PDFDocument; filename: string }> {
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 120_000 }), link.click()]);
  return { pdf: await PDFDocument.load(await readFile(await download.path())), filename: download.suggestedFilename() };
}

const shortlistsCard = (page: Page): Locator => page.getByRole("region", { name: /^Shortlists for the employer \(\d+\)$/ });
const itemRow = (page: Page, n: number): Locator => page.getByTestId(`shortlist-item-${n}`);
const sharePanel = (page: Page): Locator => page.getByTestId("shortlist-share");

/** Issue the current link with "Copy link" and return its path (/shortlist/<token>). */
async function copyLink(page: Page): Promise<string> {
  const value = page.locator("#shortlist-link-value");
  await expect(async () => {
    await page.getByTestId("shortlist-link").click({ timeout: 5_000 });
    await expect(value).toHaveValue(/\/shortlist\/[^/\s]+$/, { timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  return new URL(await value.inputValue()).pathname;
}

/** Share (or share again) through the dialog (opened here unless it already is) with the given detail level. */
async function share(page: Page, opts: { days?: string; level: string | RegExp; again: boolean }): Promise<void> {
  const dialog = page.getByRole("dialog");
  if (!(await dialog.isVisible())) await openDialog(page, page.getByTestId("shortlist-share-open"));
  await expect(dialog.getByRole("heading", { name: opts.again ? "Share again with a new link" : "Share with the employer" })).toBeVisible();
  if (opts.days) await chooseOption(page, "The link works for", opts.days, dialog);
  await chooseOption(page, "The employer sees", opts.level, dialog);
  await dialog.getByRole("button", { name: opts.again ? "Share again" : "Share link" }).click();
  await expect(dialog).toBeHidden();
  await expect(sharePanel(page).getByText(/^(Link: ?)?Link open$/)).toBeVisible();
}

const stamp = unique();
const title = `E2E Shortlist welders ${stamp}`;
const shortlistTitle = `TIG welders, first batch ${stamp}`;
const worker = { name: `E2E Ravi Kumar ${stamp}`, initials: "E. R. K.", phone: mobile() };
const NOTE = "Strong TIG root passes; please book for the Monday interview.";

let requirementPath = "";
let builderPath = "";
let firstLink = "";

test.describe("shortlist links for employers", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.use({ viewport: DESKTOP });
  // In order, in one worker: later tests use the shortlist the first one makes, and the last turns the switch off.
  test.describe.configure({ mode: "serial" });

  test("staff share a shortlist with initials; the employer answers without an account", async ({ page, browser, baseURL, playwright }) => {
    for (const role of ["ops", "content"] as const) test.skip(!hasCredentials(role), missingCredentials(role));
    test.setTimeout(600_000);
    const serverErrors = watchServerErrors(page);

    await test.step("a company sends a requirement on the public form", async () => {
      await page.goto("/employers/request");
      await dismissConsentBanner(page);
      const form = page.locator("form").filter({ has: page.getByTestId("requirement-submit") });
      await form.getByLabel("Requirement title").fill(title);
      await form.getByLabel("Role or trade").first().fill("TIG welder");
      await form.getByLabel("Number of positions").first().fill("4");
      await form.getByLabel("Company name").fill("E2E Shortlist Refinery (test)");
      await form.getByRole("textbox", { name: "Contact person", exact: true }).fill("E2E Client Contact");
      await form.getByLabel("Email", { exact: true }).fill(`client-${stamp}@example.test`);
      await form.getByRole("checkbox", { name: /may contact me about this requirement/ }).check();
      await page.getByTestId("requirement-submit").click();
      await expect(page.getByTestId("requirement-code")).toHaveText(/REQ/, { timeout: 90_000 });
    });

    await test.step("a worker sends a two-page CV on Send your CV", async () => {
      const visitor = await playwright.request.newContext({ baseURL });
      const sent = await visitor.post("/send-cv/submit", {
        headers: { origin: new URL(baseURL!).origin, accept: "application/json" },
        multipart: {
          name: worker.name,
          phone: worker.phone,
          trade: "other",
          tradeOther: "TIG welder",
          consentToContact: "true",
          cv: { name: "cv.pdf", mimeType: "application/pdf", buffer: await letterPdf(2, `${worker.name} original CV`) },
        },
      });
      expect(sent.status(), await sent.text()).toBe(200);
      expect((await sent.json()).data.hasCv).toBe(true);
      await visitor.dispose();
    });

    await test.step("operations staff approve the requirement and open it", async () => {
      await signInAs(page, "ops", `/admin/approvals?q=${encodeURIComponent(title)}`);
      await page.getByRole("link", { name: new RegExp(title) }).first().click();
      await expect(page.getByRole("heading", { level: 1, name: new RegExp(title) })).toBeVisible();
      const decision = page.getByTestId("approval-decision-form");
      await chooseOption(page, "Decision", "Approve", decision);
      await decision.getByRole("button", { name: "Record decision" }).click();
      await expect(page.getByTestId("approval-decision-form")).toHaveCount(0);
      await page.getByRole("link", { name: "Open the record" }).first().click();
      await page.waitForURL(new RegExp(`/admin/requirements/${UUID}$`), { timeout: 90_000 });
      requirementPath = new URL(page.url()).pathname;
    });

    await test.step("the Shortlists card is empty; New shortlist opens the builder", async () => {
      await expect(shortlistsCard(page).getByRole("heading", { name: "Shortlists for the employer (0)" })).toBeVisible();
      await expect(shortlistsCard(page).getByText("No shortlists yet")).toBeVisible();
      await openDialog(page, page.getByTestId("shortlist-new"));
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Name the employer sees").fill(shortlistTitle);
      await dialog.getByRole("button", { name: "Create shortlist" }).click();
      await page.waitForURL(new RegExp(`${requirementPath}/shortlists/${UUID}$`), { timeout: 90_000 });
      builderPath = new URL(page.url()).pathname;
      await expect(page.getByRole("heading", { level: 1, name: shortlistTitle })).toBeVisible();
      await expect(page.getByRole("heading", { name: "People (0 of 25)" })).toBeVisible();
    });

    await test.step("staff find the CV, tick it and add it", async () => {
      await page.getByTestId("shortlist-search").fill(worker.name);
      await page.getByRole("search").getByRole("button", { name: "Search" }).click();
      const results = page.getByRole("group", { name: `Search results for "${worker.name}"` });
      const pick = results.getByRole("checkbox", { name: new RegExp(`^${worker.name} · VSG-CV-`) });
      await expect(pick).toHaveCount(1);
      await pick.check();
      await page.getByRole("button", { name: "Add the ticked people" }).click();
      await expect(itemRow(page, 1)).toBeVisible();
      await expect(itemRow(page, 1)).toContainText(`Candidate 1 · ${worker.name}`);
      await expect(itemRow(page, 1)).toContainText("Agreement not confirmed");
      await expect(page.getByRole("heading", { name: "People (1 of 25)" })).toBeVisible();
    });

    await test.step("the link cannot be shared until the worker's agreement is confirmed", async () => {
      await expect(sharePanel(page).getByText(/Before you share$/)).toBeVisible();
      await expect(sharePanel(page).getByRole("listitem").filter({ hasText: "Confirm that Candidate 1 agreed to be put forward to this employer." })).toBeVisible();
      await expect(page.getByTestId("shortlist-share-open")).toHaveCount(0);
    });

    await test.step("staff record the agreement", async () => {
      await openDialog(page, page.getByTestId("shortlist-consent-1"));
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("heading", { name: "Did Candidate 1 agree?" })).toBeVisible();
      await chooseOption(page, "How did they agree?", "Said yes on a call", dialog);
      await dialog.getByRole("button", { name: "Record agreement" }).click();
      await expect(dialog).toBeHidden();
      await expect(itemRow(page, 1)).toContainText("Agreed: Said yes on a call");
      await expect(sharePanel(page).getByText(/Before you share$/)).toHaveCount(0);
      await expect(page.getByTestId("shortlist-share-open")).toBeVisible();
    });

    await test.step("staff upload a CV copy without contact details", async () => {
      await openDialog(page, page.getByTestId("shortlist-cv-1"));
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("heading", { name: "CV copy for Candidate 1" })).toBeVisible();
      await dialog.getByLabel("CV copy: Choose file").setInputFiles({ name: "cv-copy.pdf", mimeType: "application/pdf", buffer: await letterPdf(1, "CV copy without contact details") });
      await expect(dialog.getByRole("button", { name: "Remove cv-copy.pdf" })).toBeVisible({ timeout: 30_000 });
      await dialog.getByRole("checkbox", { name: /I checked the copy/ }).check();
      await dialog.getByRole("button", { name: "Save CV copy" }).click();
      await expect(dialog).toBeHidden();
      await expect(itemRow(page, 1)).toContainText("cv-copy.pdf");
      // The copy goes into a PDF only once it passed the security check.
      await expect(async () => {
        await page.reload();
        await expect(itemRow(page, 1).getByText("Ready", { exact: true })).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 60_000 });
    });

    await test.step("the builder is accessible", async () => {
      await expectNoA11yViolations(page, STAFF_SCAN);
    });

    await test.step("an untrusted employer gets initials only: staff share for 7 days", async () => {
      const dialog = page.getByRole("dialog");
      await openDialog(page, page.getByTestId("shortlist-share-open"));
      await expect(dialog.getByText(/^Full names and the CV pack need a verified organisation/)).toBeVisible();
      await dialog.getByLabel("The employer sees").first().click();
      await expect(page.getByRole("option", { name: "Full names and the CV pack" })).toHaveAttribute("aria-disabled", "true");
      await page.keyboard.press("Escape");
      await expect(dialog.getByLabel("The employer sees").first()).toContainText("Initials and a profile sheet");
      await share(page, { days: "7 days", level: "Initials and a profile sheet", again: false });
      await expect(sharePanel(page)).toContainText("Shows initials and a profile sheet");
      firstLink = await copyLink(page);
    });

    const employer = await employerPage(browser, baseURL);
    const employerErrors = watchServerErrors(employer);

    await test.step("the employer sees initials, no phone, the confidentiality note and the assessment wording", async () => {
      const response = await employer.goto(firstLink);
      expect(response?.status()).toBe(200);
      await dismissConsentBanner(employer);
      await expect(employer.getByRole("heading", { level: 1, name: shortlistTitle })).toBeVisible();
      await expect(employer.getByRole("heading", { level: 2, name: `Candidate 1 · ${worker.initials}` })).toBeVisible();
      const body = (await employer.locator("body").innerText()).replace(/\s+/g, "");
      expect(body).not.toContain(worker.name.replace(/\s+/g, ""));
      expect(body).not.toContain(worker.phone);
      expect(body).not.toContain("+91");
      expect(body).not.toMatch(/VSG-CV-/);
      await expect(employer.getByText("Shared in confidence", { exact: true })).toBeVisible();
      await expect(employer.getByText("Venkat Sai assessment", { exact: true })).toBeVisible();
      await expect(employer.getByText(/Venkat Sai Global never charges workers a placement fee/).first()).toBeVisible();
      expect(response?.headers()["x-robots-tag"] ?? (await employer.locator('meta[name="robots"]').getAttribute("content"))).toMatch(/noindex/);
      await expect(employer.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
      await expectNoA11yViolations(employer);
    });

    await test.step("the profile sheet is one A4 page", async () => {
      const link = employer.getByTestId("shortlist-pdf-1");
      await expect(link).toHaveText(/Download the profile sheet \(PDF\)/);
      const { pdf, filename } = await downloadPdf(employer, link);
      expect(filename).toMatch(/\.pdf$/);
      expect(pageSizes(pdf)).toEqual([A4]);
    });

    await test.step("the employer answers Interview with a note and sends", async () => {
      await employer.getByTestId("shortlist-interview-1").check();
      await employer.getByTestId("shortlist-candidate-1").getByLabel(/^Note/).fill(NOTE);
      await employer.getByLabel("Your name (optional)").fill("E2E Site Manager");
      await employer.getByTestId("shortlist-send").click();
      await expect(employer.getByTestId("shortlist-thanks")).toContainText("Thank you. Your answers were sent to Venkat Sai Global.");
      await employer.reload();
      await expect(employer.getByTestId("shortlist-interview-1")).toBeChecked();
      await expect(employer.getByTestId("shortlist-candidate-1").getByLabel(/^Note/)).toHaveValue(NOTE);
    });

    await test.step("forged links and unknown candidate numbers give 404", async () => {
      const forged = `${firstLink.slice(0, -4)}${firstLink.endsWith("AAAA") ? "BBBB" : "AAAA"}`;
      expect((await employer.request.get(forged)).status()).toBe(404);
      expect((await employer.request.get("/shortlist/not-a-real-token")).status()).toBe(404);
      expect((await employer.request.get(`${firstLink}/pack/2`)).status()).toBe(404);
      expect((await employer.request.get(`${forged}/pack/1`)).status()).toBe(404);
    });
    expect(employerErrors()).toEqual([]);

    await test.step("staff see the answer, the note and the activity", async () => {
      await page.goto(builderPath);
      const row = itemRow(page, 1);
      await expect(row.getByText(/^(Employer answer: ?)?Interview$/)).toBeVisible();
      await expect(row).toContainText(NOTE);
      const activity = page.getByTestId("shortlist-activity");
      await expect(activity).toContainText("Opened (approximate)");
      await expect(activity).toContainText("PDF downloaded · Candidate 1");
      await expect(activity).toContainText("Answers sent");
      await expect(sharePanel(page)).toContainText("by E2E Site Manager");
    });

    await test.step("the requirement card counts the answer", async () => {
      await page.goto(requirementPath);
      const card = shortlistsCard(page);
      await expect(card.getByRole("heading", { name: "Shortlists for the employer (1)" })).toBeVisible();
      await expect(card.getByTestId("shortlist-counts")).toHaveText("Interview 1 · Maybe 0 · Not suitable 0 · Not answered 0");
      await expect(card.getByText(`Candidate 1 · ${worker.name}: Interview`)).toBeVisible();
    });

    await test.step("the answered alert is queued for staff without names, notes or the link", async () => {
      const shortlistId = builderPath.split("/").pop()!;
      const jobs = await query<{ payload: Record<string, unknown> }>("select payload from background_jobs where type = 'notifications.dispatch' and dedupe_key like $1", [`notify:employer-shortlist-answered:${shortlistId}:%`]);
      expect(jobs).toHaveLength(1);
      const payload = JSON.stringify(jobs[0]!.payload);
      expect(payload).toContain("employer_shortlist.answered");
      expect(payload).toMatch(/VSG-SHL-/);
      expect(payload).not.toContain(worker.name);
      expect(payload).not.toContain(NOTE);
      expect(payload).not.toContain(firstLink.split("/").pop()!);
    });

    await test.step("the preview shows the employer's page with the form switched off", async () => {
      await page.goto(builderPath);
      await page.getByRole("link", { name: "Preview as employer" }).click();
      await page.waitForURL(`**${builderPath}/preview`);
      await expect(page.getByText("Preview: this is what the employer sees")).toBeVisible();
      const preview = page.getByTestId("shortlist-preview");
      await expect(preview.getByRole("heading", { level: 2, name: `Candidate 1 · ${worker.initials}` })).toBeVisible();
      await expect(preview.getByRole("button", { name: "Send answers" })).toBeDisabled();
      await expect(preview.getByTestId("shortlist-interview-1")).toBeDisabled();
      await expectNoA11yViolations(page, STAFF_SCAN);
    });

    await test.step("staff without requirements.view are refused the builder and the staff PDF", async () => {
      const content = await pageAs(browser, baseURL, "content", "/admin");
      const response = await content.goto(builderPath);
      expect(response?.status()).toBe(403);
      await expect(content.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
      await expect(content.getByText(worker.name)).toHaveCount(0);
      const pdf = await content.request.get(`${builderPath}/pack/1`);
      expect(pdf.status()).toBe(403);
      expect(pdf.headers()["content-type"] ?? "").not.toContain("application/pdf");
      await content.context().close();
    });

    await employer.context().close();
    expect(serverErrors()).toEqual([]);
  });

  test("a trusted employer gets full names and the CV pack; Stop link ends the page", async ({ page, browser, baseURL }) => {
    test.skip(!builderPath || !firstLink, "needs the shortlist from the previous test");
    test.setTimeout(480_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", requirementPath);

    await test.step("staff add a current demand letter to the requirement", async () => {
      await openDialog(page, page.getByTestId("employer-paper-add"));
      const dialog = page.getByRole("dialog");
      await chooseOption(page, "Type", "Demand letter", dialog);
      await dialog.getByLabel(/^Issued on/).fill(istDay(-10));
      await uploadPdf(dialog, "Paper (PDF or photo)", "demand-letter.pdf");
      await dialog.getByRole("button", { name: "Add paper" }).click();
      await expect(page.getByText("Paper added.")).toBeVisible();
      await expect(dialog).toBeHidden();
    });

    await test.step("full names are now allowed: staff share again with them", async () => {
      await page.goto(builderPath);
      const dialog = page.getByRole("dialog");
      await openDialog(page, page.getByTestId("shortlist-share-open"));
      await expect(dialog.getByText(/^This requirement has a current demand letter or power of attorney/)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await share(page, { level: /^Full names and the CV pack$/, again: true });
      await expect(sharePanel(page)).toContainText("Shows full names and the CV pack");
    });

    const employer = await employerPage(browser, baseURL);
    const employerErrors = watchServerErrors(employer);

    await test.step("the old link no longer works and shows no candidate", async () => {
      await employer.goto(firstLink);
      await dismissConsentBanner(employer);
      await expect(employer.getByRole("heading", { level: 1, name: "This shortlist link no longer works" })).toBeVisible();
      await expect(employer.getByText("Candidate 1")).toHaveCount(0);
      await expect(employer.getByText(worker.initials)).toHaveCount(0);
    });

    const secondLink = await test.step("the new link shows the full name", async () => {
      await page.reload();
      const link = await copyLink(page);
      expect(link).not.toBe(firstLink);
      await employer.goto(link);
      await expect(employer.getByRole("heading", { level: 2, name: `Candidate 1 · ${worker.name}` })).toBeVisible();
      await expect(employer.getByTestId("shortlist-interview-1")).toBeChecked();
      return link;
    });

    await test.step("the CV pack is an A4 cover and the one-page copy, never the original CV", async () => {
      const link = employer.getByTestId("shortlist-pdf-1");
      await expect(link).toHaveText(/Download the CV pack \(PDF\)/);
      const { pdf } = await downloadPdf(employer, link);
      expect(pageSizes(pdf), "cover (A4), then the staff copy (1 Letter page); the original CV has 2 Letter pages").toEqual([A4, LETTER.join("x")]);
    });

    await test.step("keyboard users see where the focus is", async () => {
      await expectVisibleKeyboardFocus(employer);
    });

    await test.step("Stop link ends the page and its PDFs", async () => {
      await page.getByTestId("shortlist-stop").click();
      const confirm = page.getByRole("alertdialog");
      await expect(confirm).toContainText("Stop this link?");
      await confirm.getByRole("button", { name: "Stop link" }).click();
      await expect(sharePanel(page).getByText(/^(Link: ?)?Link stopped$/)).toBeVisible();
      await employer.reload();
      await expect(employer.getByRole("heading", { level: 1, name: "This shortlist link no longer works" })).toBeVisible();
      await expect(employer.getByText(worker.name)).toHaveCount(0);
      const pack = await employer.request.get(`${secondLink}/pack/1`);
      expect(pack.status()).toBe(410);
      expect(pack.headers()["content-type"] ?? "").not.toContain("application/pdf");
    });

    expect(employerErrors()).toEqual([]);
    await employer.context().close();
    expect(serverErrors()).toEqual([]);
  });

  test("switching the feature off hides the card, the builder and the employer page", async ({ page }) => {
    test.skip(!hasCredentials("admin"), missingCredentials("admin"));
    test.skip(!builderPath || !firstLink, "needs the shortlist from the first test");
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", requirementPath);
    await expect(shortlistsCard(page)).toBeVisible();

    const toggle = page.getByTestId("toggle-ops.employer_shortlists");
    const setSwitch = async (on: boolean) => {
      await page.goto("/admin/settings/modules");
      await expect(toggle).toHaveAttribute("aria-label", /^Shortlist links for employers/);
      if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
        await toggle.click();
        await expect(page.getByText(new RegExp(`^Shortlist links for employers .* switched ${on ? "on" : "off"}$`))).toBeVisible();
      }
      await page.reload();
      await expect(toggle).toHaveAttribute("aria-checked", String(on));
    };

    try {
      await setSwitch(false);
      await page.goto(requirementPath);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Details" })).toBeVisible();
      await expect(shortlistsCard(page)).toHaveCount(0);
      await expect(page.getByTestId("shortlist-new")).toHaveCount(0);
      expect((await page.goto(builderPath))?.status()).toBe(404);
      expect((await page.request.get(firstLink)).status()).toBe(404);
      expect((await page.request.get(`${firstLink}/pack/1`)).status()).toBe(404);
    } finally {
      await setSwitch(true);
    }
    await page.goto(requirementPath);
    await expect(shortlistsCard(page)).toBeVisible();
    expect(serverErrors()).toEqual([]);
  });
});

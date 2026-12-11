import { expect as baseExpect, test, type Browser, type BrowserContextOptions, type Locator, type Page } from "@playwright/test";

import { dismissConsentBanner, signInAs, watchServerErrors } from "./admin-ops-helpers";
import { cleanupFraudReports } from "./e1-verify-staff-helpers";
import { addPartnerSubmissionFor, partnerRunData, removeConductAcceptance, removePartnerCheckEntry, removePartnerSubmission, type PartnerRunData } from "./h2-partner-trust-helpers";
import { account, missing, signInAs as signInPartner } from "./partner-institution-helpers";
import { collectErrors, settleForScan } from "./public-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials, type Role } from "./support";
import { confirmDateOfBirth, registerCandidate, waitForHydration } from "./talent-helpers";

/**
 * Sourcing partner trust (ops.partner_trust; the public parts also need site.staff_check), desktop only:
 * - A Super Admin opens Partners → Trust → the seeded "E2E Recruitment Partner" and adds it to the public check with
 *   a public area, a run-unique phone and partner ID and the partner's agreement. A Content Manager is refused.
 * - A visitor checks the phone and the partner ID on /verify-staff (partner answer with the area), an unknown number
 *   (Not found), and reports a money demand from the partner result (kind and number filled in).
 * - A People Portal worker the partner submitted sees the partner safety card, opens the report form with the partner
 *   kind chosen and picks the partner from "Which partner?".
 * - Staff find both reports on the partner's trust page (High priority) and the staff-only notes on the tickets; the
 *   reporter's subject never names the partner. Hiding the entry makes the public check answer "Not found".
 * - The partner's Recruiter member is sent to the code of conduct from the submit page, accepts it and comes back
 *   to the form; a settlements-only member is refused the page.
 * - With the switch off the Trust tab, the trust pages, the conduct page, the partner answer and the home card are
 *   gone and submitting is no longer blocked. The switch is always turned back on.
 * The tests run in order in one worker; afterAll removes the entry, the submission and the reports this run created.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const CODE = /VSG-TKT-\d+/;
const PARTNER_NAME = "E2E Recruitment Partner";
const PUBLIC_AREA = "Srikakulam, Andhra Pradesh";
const PARTNER_KIND = "A Venkat Sai sourcing partner or agent asked me for money";
const PARTNER_TITLE = `${PARTNER_NAME} is a sourcing partner of Venkat Sai Global`;
/** Staff pages leave out the shell's notification bell ("9+" is not part of its name; see e1-verify-staff.spec.ts). */
const STAFF_SCAN = { exclude: ['button[aria-label^="Notifications"]'] };

const PARTNER_ORG_ID = process.env.E2E_PARTNER_ORG_ID ?? "";
const ASSIGNMENT_ID = process.env.E2E_PARTNER_ASSIGNMENT_ID ?? "";
const RECRUITER = account("PARTNER_RECRUITER");
const FINANCE = account("PARTNER_FINANCE");
const SUBMIT_PATH = `/recruiter/requirements/${ASSIGNMENT_ID}/submit`;
const TRUST_PATH = `/admin/partners/trust/${PARTNER_ORG_ID}`;

const run: PartnerRunData = partnerRunData();
let entryAdded = false;
let visitorCode = "";
let workerCode = "";
let submissionId = "";
let workerState: BrowserContextOptions["storageState"] | null = null;
let switchedOff = false;

/** "+919612345678" → "9612345678" (an Indian number typed without +91). */
const localForm = (e164: string): string => e164.replace(/^\+91/, "");
/** "VSPAB12CD" → "vsp-ab12cd" (lower case with a hyphen: the check ignores both). */
const loosePartnerId = (id: string): string => `${id.slice(0, 3)}-${id.slice(3)}`.toLowerCase();

async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

/** Open /verify-staff in English, cookie banner answered, check form hydrated. */
async function openVerifyStaff(page: Page, query = ""): Promise<void> {
  const response = await page.goto(`/verify-staff?lang=en${query}`);
  expect(response?.status()).toBe(200);
  await dismissConsentBanner(page);
  await expect(page.getByRole("heading", { level: 1, name: "Is this person really from Venkat Sai Global?" })).toBeVisible();
  await waitForHydration(page.getByTestId("staff-check-form"));
}

/** Type a value into the public check and wait for the new answer (its heading takes focus). */
async function check(page: Page, value: string): Promise<Locator> {
  const form = page.getByTestId("staff-check-form");
  await form.getByLabel("Phone number, email address or staff ID card number").fill(value);
  await form.getByRole("button", { name: "Check" }).click();
  const result = page.getByTestId("staff-check-result");
  await expect(result.getByRole("heading", { level: 3 })).toBeFocused({ timeout: 60_000 });
  return result;
}

async function expectPartnerAnswer(result: Locator): Promise<void> {
  await expect(result).toHaveAttribute("data-status", "partner");
  await expect(result.getByRole("heading", { level: 3 })).toHaveText(PARTNER_TITLE);
  await expect(result).toContainText(`Works in: ${PUBLIC_AREA}`);
  // Only the public name and area: never the other contacts.
  await expect(result).not.toContainText(run.partnerId);
}

async function expectNotFound(result: Locator): Promise<void> {
  await expect(result).toHaveAttribute("data-status", "not_found");
  await expect(result.getByRole("heading", { level: 3 })).toHaveText("Not found. Be careful.");
  await expect(result).not.toContainText(PARTNER_NAME);
}

/** Read the reference from the "report sent" panel. */
async function sentCode(page: Page): Promise<string> {
  const sent = page.getByTestId("report-sent");
  await expect(sent).toHaveAttribute("role", "status", { timeout: 90_000 });
  await expect(sent.getByRole("heading", { name: "Thank you. We have received your report" })).toBeFocused();
  const text = (await sent.getByTestId("report-code").textContent()) ?? "";
  const code = CODE.exec(text)?.[0];
  expect(code, `reference in "${text}"`).toBeTruthy();
  return code!;
}

/** Switch ops.partner_trust on or off on the Modules page (the admin account). */
async function setTrustSwitch(page: Page, on: boolean): Promise<void> {
  const toggle = page.getByTestId("toggle-ops.partner_trust");
  await page.goto("/admin/settings/modules");
  await expect(toggle).toHaveAttribute("aria-label", /^Sourcing partner trust/);
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
    await waitForHydration(toggle);
    await toggle.click();
    await expect(page.getByText(new RegExp(`^Sourcing partner trust .* switched ${on ? "on" : "off"}$`))).toBeVisible();
  }
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
}

test.describe("Sourcing partner trust", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(!hasCredentials("admin"), missingCredentials("admin"));
  test.skip(!PARTNER_ORG_ID || !ASSIGNMENT_ID, "E2E_PARTNER_ORG_ID / E2E_PARTNER_ASSIGNMENT_ID not set");
  test.use({ viewport: DESKTOP });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    // An earlier run that stopped half-way may have left the entry or the Recruiter's acceptance behind.
    await removePartnerCheckEntry(PARTNER_ORG_ID);
    if (RECRUITER) await removeConductAcceptance(PARTNER_ORG_ID, RECRUITER.email);
  });

  test.afterAll(async ({ browser, baseURL }) => {
    if (switchedOff) {
      const page = await pageAs(browser, baseURL, "admin", "/admin/settings/modules");
      await setTrustSwitch(page, true);
      await page.context().close();
    }
    await removePartnerCheckEntry(PARTNER_ORG_ID);
    if (submissionId) await removePartnerSubmission(submissionId);
    await cleanupFraudReports([run.phone, run.tag]);
  });

  test("an admin adds the partner to the public check from its trust page", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", "/admin/partners");

    await test.step("Partners → Trust lists the partner", async () => {
      await page.getByRole("link", { name: "Trust", exact: true }).click();
      await page.waitForURL(/\/admin\/partners\/trust$/, { timeout: 90_000 });
      await expect(page.getByRole("heading", { level: 1, name: "Partner trust" })).toBeVisible();
      const row = page.getByRole("row", { name: new RegExp(PARTNER_NAME) }).first();
      await expect(row).toContainText("Not on the public check");
      await expectNoA11yViolations(page, STAFF_SCAN);
      await row.getByRole("link", { name: `Open trust page of ${PARTNER_NAME}` }).click();
      await page.waitForURL(new RegExp(`${TRUST_PATH}$`), { timeout: 90_000 });
    });

    await test.step("the detail page and the add form", async () => {
      await expect(page.getByRole("heading", { level: 1, name: PARTNER_NAME })).toBeVisible();
      for (const name of ["Candidates referred", "Complaints and money reports", "Public check", "Code of conduct"]) {
        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
      }
      const form = page.getByTestId("partner-check-form");
      await waitForHydration(form);
      await expect(form.getByLabel("Public name")).toHaveValue(PARTNER_NAME);
      await form.getByRole("textbox", { name: "Area (optional)" }).fill(PUBLIC_AREA);
      await form.getByLabel("Official phone numbers").fill(localForm(run.phone));
      await form.getByLabel("Partner ID card numbers").fill(run.partnerId);
      await form.getByRole("checkbox", { name: /partner agreed that the public page may confirm/ }).check();
      await expectNoA11yViolations(page, STAFF_SCAN);
      await form.getByRole("button", { name: "Add to the public check" }).click();
    });

    await test.step("the partner is shown on the public check", async () => {
      await expect(page.getByText("Shown on the public check").first()).toBeVisible({ timeout: 90_000 });
      await expect(page.getByTestId("hide-partner")).toBeVisible();
      await page.reload();
      await expect(page.getByTestId("partner-check-form").getByLabel("Official phone numbers")).toHaveValue(run.phone);
      await expect(page.getByTestId("partner-check-form").getByLabel("Partner ID card numbers")).toHaveValue(run.partnerId);
      await expectNoA11yViolations(page, STAFF_SCAN);
    });
    entryAdded = true;
    expect(serverErrors()).toEqual([]);
  });

  test("staff without partner access are refused the trust pages", async ({ browser, baseURL }) => {
    test.skip(!hasCredentials("content"), missingCredentials("content"));
    test.setTimeout(240_000);
    const content = await pageAs(browser, baseURL, "content", "/admin");
    await expect(content.getByRole("heading", { level: 1 })).toBeVisible();
    for (const path of ["/admin/partners/trust", TRUST_PATH]) {
      // The Partners section streams its loading skeleton (admin/partners/loading.tsx) before the check, so only the content tells.
      await content.goto(path);
      await expect(content.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
      await expect(content.getByText(PARTNER_NAME)).toHaveCount(0);
    }
    await content.context().close();
  });

  test("a visitor checks the partner's contacts and reports a money demand anonymously", async ({ page }) => {
    test.setTimeout(360_000);
    test.skip(!entryAdded, "Needs the entry added by the first test");
    const errors = collectErrors(page);
    const serverErrors = watchServerErrors(page);
    await openVerifyStaff(page);
    await expect(page.getByText("You can also check a sourcing partner's phone number, email or partner ID card number.")).toBeVisible();

    await test.step("the phone typed without +91 confirms the partner and its area", async () => {
      await expectPartnerAnswer(await check(page, localForm(run.phone)));
      await settleForScan(page);
      await expectNoA11yViolations(page);
    });

    await test.step("the partner ID in lower case with a hyphen gives the same answer", async () => {
      await expectPartnerAnswer(await check(page, loosePartnerId(run.partnerId)));
    });

    await test.step("an unknown number is not found", async () => {
      await expectNotFound(await check(page, run.unknownPhone));
    });

    const form = page.getByTestId("fraud-report-form");
    await test.step("Report: this partner asked me for money fills the report form", async () => {
      const result = await check(page, localForm(run.phone));
      await expectPartnerAnswer(result);
      await result.getByRole("button", { name: "Report: this partner asked me for money" }).click();
      await expect(form.getByTestId("report-suspect")).toHaveValue(localForm(run.phone));
      await expect(form.getByTestId("report-suspect")).toBeFocused();
      await expect(form.getByRole("radio", { name: PARTNER_KIND })).toBeChecked();
      // A visitor who is not signed in has no partner list to choose from.
      await expect(form.getByTestId("report-partner-select")).toHaveCount(0);
    });

    await test.step("the report is sent (no money paid)", async () => {
      await waitForHydration(form);
      await form.getByRole("radio", { name: "No", exact: true }).check();
      await form.getByLabel("Tell us what happened").fill(`The agent asked 30,000 INR for a Saudi visa (${run.tag}).`);
      await form.getByTestId("report-submit").click();
      visitorCode = await sentCode(page);
      await expect(page.getByTestId("report-sent").getByText("If you have already paid money")).toHaveCount(0);
      await expectNoA11yViolations(page);
    });
    expect(serverErrors()).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("a worker the partner submitted sees the safety card and names the partner in a report", async ({ page }, testInfo) => {
    test.setTimeout(420_000);
    test.skip(!entryAdded, "Needs the entry added by the first test");
    const serverErrors = watchServerErrors(page);
    const worker = await registerCandidate(page, testInfo, "h2partner");
    await confirmDateOfBirth(page, 30);
    submissionId = await addPartnerSubmissionFor(worker.email, PARTNER_ORG_ID, ASSIGNMENT_ID, run.tag);

    await test.step("the home card names the partner", async () => {
      await page.goto("/talent?lang=en");
      await dismissConsentBanner(page);
      const card = page.getByTestId("partner-safety-card");
      await expect(page.getByRole("heading", { name: "Our partners must never ask you for money" })).toBeVisible({ timeout: 60_000 });
      await expect(card).toContainText(`${PARTNER_NAME} sent your profile to Venkat Sai Global.`);
      await expect(card.getByRole("link", { name: "Check an agent's number" })).toHaveAttribute("href", "/verify-staff?lang=en#check");
      await card.getByRole("link", { name: "A partner asked me for money" }).click();
      await page.waitForURL(/\/verify-staff\?lang=en&about=partner#report$/, { timeout: 90_000 });
    });

    const form = page.getByTestId("fraud-report-form");
    await test.step("the form opens with the partner kind and a Which partner? list", async () => {
      await expect(form.getByRole("radio", { name: PARTNER_KIND })).toBeChecked();
      const select = form.getByLabel(/^Which partner\?/);
      await expect(select).toBeVisible();
      await expect(select.locator("option")).toHaveText(["I am not sure, or it was someone else", PARTNER_NAME]);
      await expectNoA11yViolations(page);
    });

    await test.step("the worker picks the partner and sends the report", async () => {
      await waitForHydration(form);
      await form.getByLabel(/^Which partner\?/).selectOption({ label: PARTNER_NAME });
      await form.getByRole("radio", { name: "No", exact: true }).check();
      await form.getByLabel("Tell us what happened").fill(`Their agent wanted 15,000 INR for the trade test (${run.tag}).`);
      await form.getByTestId("report-submit").click();
      workerCode = await sentCode(page);
    });
    workerState = await page.context().storageState();
    expect(serverErrors()).toEqual([]);
  });

  test("staff find both reports on the trust page; hiding the entry stops the public check", async ({ page, browser, baseURL }) => {
    test.setTimeout(420_000);
    test.skip(!visitorCode, "Needs the report sent by the visitor test");
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", TRUST_PATH);
    await expect(page.getByRole("heading", { level: 1, name: PARTNER_NAME })).toBeVisible();

    await test.step("the open money reports callout and the reports table", async () => {
      await expect(page.getByText(/open money demand reports?$/).first()).toBeVisible();
      const table = page.getByRole("table", { name: "Complaints and money reports linked to this partner" });
      for (const code of [visitorCode, workerCode].filter(Boolean)) {
        const row = table.getByRole("row", { name: new RegExp(code) });
        await expect(row).toContainText("Money demand report");
        await expect(row).toContainText("High");
      }
      await expectNoA11yViolations(page, STAFF_SCAN);
    });

    await test.step("the visitor's ticket carries the staff-only note; its subject does not name the partner", async () => {
      await page.getByRole("link", { name: `Open ${visitorCode}` }).click();
      await page.waitForURL(/\/admin\/support\/[0-9a-f-]{36}$/, { timeout: 90_000 });
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toBeVisible();
      await expect(heading).not.toContainText(PARTNER_NAME);
      const note = page.getByRole("article", { name: /^Internal note by/ }).filter({ hasText: "sourcing partner" });
      await expect(note).toContainText(`The phone number used belongs to ${PARTNER_NAME}, a sourcing partner, on the partner check list.`);
      await expect(note).toContainText("The public check confirms this partner at the moment.");
      await expect(note).toContainText("Never tell the partner who reported.");
    });

    if (workerCode) {
      await test.step("the worker's ticket says the reporter chose the partner", async () => {
        await page.goto(TRUST_PATH);
        await page.getByRole("link", { name: `Open ${workerCode}` }).click();
        await page.waitForURL(/\/admin\/support\/[0-9a-f-]{36}$/, { timeout: 90_000 });
        await expect(page.getByRole("heading", { level: 1 })).not.toContainText(PARTNER_NAME);
        await expect(page.getByRole("article", { name: /^Internal note by/ }).filter({ hasText: "sourcing partner" })).toContainText(
          `The reporter chose ${PARTNER_NAME}, a sourcing partner that submitted their profile to us.`,
        );
      });
    }

    const visitorContext = await browser.newContext({ baseURL, viewport: DESKTOP });
    const visitor = await visitorContext.newPage();
    await openVerifyStaff(visitor);

    await test.step("Hide: the public check answers Not found", async () => {
      await page.goto(TRUST_PATH);
      const hide = page.getByTestId("hide-partner");
      await waitForHydration(hide);
      await hide.click();
      await expect(page.getByTestId("show-partner")).toBeVisible({ timeout: 60_000 });
      await expect(page.getByText("Hidden", { exact: true }).first()).toBeVisible();
      await expectNotFound(await check(visitor, run.phone));
    });

    await test.step("Show: the public check confirms the partner again", async () => {
      const show = page.getByTestId("show-partner");
      await waitForHydration(show);
      await show.click();
      await expect(page.getByTestId("hide-partner")).toBeVisible({ timeout: 60_000 });
      await expectPartnerAnswer(await check(visitor, run.partnerId));
    });
    await visitorContext.close();
    expect(serverErrors()).toEqual([]);
  });

  test("a partner member accepts the code of conduct before submitting", async ({ page, browser, baseURL }) => {
    test.skip(!RECRUITER, missing("PARTNER_RECRUITER"));
    test.setTimeout(360_000);
    const serverErrors = watchServerErrors(page);
    await signInPartner(page, RECRUITER!, SUBMIT_PATH);

    await test.step("the submit page sends the member to the code of conduct", async () => {
      await page.goto(SUBMIT_PATH);
      await expect(page.getByRole("heading", { level: 1, name: "Submit a candidate" })).toBeVisible();
      await expect(page.getByText("You must accept the code of conduct before you submit candidates.")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Candidate and consent" })).toHaveCount(0);
      await page.getByRole("link", { name: "Read and accept the code of conduct" }).click();
      await page.waitForURL(/\/recruiter\/conduct\?next=/, { timeout: 90_000 });
    });

    await test.step("the code, the warning and the agency's public contacts", async () => {
      await expect(page.getByRole("heading", { level: 1, name: "Code of conduct" })).toBeVisible();
      await expect(page.getByText("Accept the code of conduct to continue")).toBeVisible();
      await expect(page.getByTestId("conduct-text").getByRole("listitem").first()).toBeVisible();
      await expect(page.getByText(run.phone)).toBeVisible();
      await expectNoA11yViolations(page);
    });

    await test.step("the member types their name, ticks and accepts, and is back on the form", async () => {
      const form = page.getByTestId("accept-conduct-form");
      await waitForHydration(form);
      await expect(form.getByLabel("Your full name")).not.toHaveValue("");
      await form.getByRole("checkbox", { name: /I have read version .* of the code of conduct/ }).check();
      await form.getByRole("button", { name: "Accept the code of conduct" }).click();
      await page.waitForURL(new RegExp(`${SUBMIT_PATH}$`), { timeout: 90_000 });
      await expect(page.getByRole("heading", { name: "Candidate and consent" })).toBeVisible({ timeout: 60_000 });
      await expect(page.getByText("Accept the code of conduct first")).toHaveCount(0);
    });

    await test.step("the conduct page shows the acceptance", async () => {
      await page.goto("/recruiter/conduct");
      await expect(page.getByText(/You accepted version \d/)).toBeVisible();
      await expect(page.getByTestId("accept-conduct-form")).toHaveCount(0);
    });

    await test.step("staff see the acceptance on the trust page", async () => {
      const admin = await pageAs(browser, baseURL, "admin", `${TRUST_PATH}#conduct`);
      const table = admin.getByRole("table", { name: "Code of conduct acceptances" });
      await expect(table.getByRole("row")).not.toHaveCount(1);
      await expect(table).toContainText("(current)");
      await admin.context().close();
    });
    expect(serverErrors()).toEqual([]);
  });

  test("a member without submit permission is refused the code of conduct page", async ({ page }) => {
    test.skip(!FINANCE, missing("PARTNER_FINANCE"));
    test.setTimeout(180_000);
    await signInPartner(page, FINANCE!, "/recruiter");
    await page.goto("/recruiter/conduct");
    await expect(page.getByRole("heading", { level: 1, name: /don.t have access to this page/i })).toBeVisible();
    await expect(page.getByTestId("accept-conduct-form")).toHaveCount(0);
  });

  test("switching the feature off hides every part of it", async ({ page, browser, baseURL }) => {
    test.setTimeout(480_000);
    test.skip(!entryAdded, "Needs the entry added by the first test");
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", "/admin/settings/modules");

    const visitorContext = await browser.newContext({ baseURL, viewport: DESKTOP });
    const visitor = await visitorContext.newPage();
    const recruiterContext = RECRUITER ? await browser.newContext({ baseURL, viewport: DESKTOP }) : null;
    const recruiter = recruiterContext ? await recruiterContext.newPage() : null;
    const workerContext = workerState ? await browser.newContext({ baseURL, viewport: DESKTOP, storageState: workerState }) : null;
    // The Recruiter member accepted in the earlier test; take it back so the gate would show if the switch were on.
    if (RECRUITER) await removeConductAcceptance(PARTNER_ORG_ID, RECRUITER.email);
    try {
      switchedOff = true;
      await setTrustSwitch(page, false);

      await test.step("no Trust tab and no trust pages", async () => {
        await page.goto("/admin/partners");
        await expect(page.getByRole("link", { name: "Submissions", exact: true })).toBeVisible();
        await expect(page.getByRole("link", { name: "Trust", exact: true })).toHaveCount(0);
        for (const path of ["/admin/partners/trust", TRUST_PATH]) {
          await page.goto(path);
          await expect(page.getByRole("heading", { level: 1, name: /couldn.t find that page/i })).toBeVisible();
          await expect(page.getByTestId("partner-check-form")).toHaveCount(0);
        }
      });

      await test.step("the public check no longer confirms the partner", async () => {
        await openVerifyStaff(visitor);
        await expectNotFound(await check(visitor, run.phone));
      });

      if (recruiter && RECRUITER) {
        await test.step("the conduct page is gone and submitting is not blocked", async () => {
          await signInPartner(recruiter, RECRUITER, SUBMIT_PATH);
          await recruiter.goto(SUBMIT_PATH);
          await expect(recruiter.getByRole("heading", { name: "Candidate and consent" })).toBeVisible({ timeout: 60_000 });
          await expect(recruiter.getByText("Accept the code of conduct first")).toHaveCount(0);
          // The page streams its loading skeleton first, so only the content tells.
          await recruiter.goto("/recruiter/conduct");
          await expect(recruiter.getByRole("heading", { level: 1, name: /couldn.t find that page/i })).toBeVisible();
          await expect(recruiter.getByTestId("accept-conduct-form")).toHaveCount(0);
        });
      }

      if (workerContext) {
        await test.step("the People Portal card is gone", async () => {
          const worker = await workerContext.newPage();
          await worker.goto("/talent?lang=en");
          await expect(worker.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
          await expect(worker.getByTestId("partner-safety-card")).toHaveCount(0);
        });
      }
    } finally {
      await setTrustSwitch(page, true);
      switchedOff = false;
    }

    await openVerifyStaff(visitor);
    await expectPartnerAnswer(await check(visitor, run.phone));
    await visitorContext.close();
    await recruiterContext?.close();
    await workerContext?.close();
    expect(serverErrors()).toEqual([]);
  });
});

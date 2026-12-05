import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { chooseOption, dismissConsentBanner, signInAs, watchServerErrors } from "./admin-ops-helpers";
import { accountByEmail, cleanupFraudReports, removeStaffEntry, runContacts, savedFooterListsVerifyStaff, type RunContacts } from "./e1-verify-staff-helpers";
import { collectErrors, settleForScan } from "./public-helpers";
import { credentials, expectNoA11yViolations, expectNoHorizontalScroll, hasCredentials, missingCredentials, type Role } from "./support";
import { findRawKeys, waitForHydration } from "./talent-helpers";

/**
 * "Verify our staff" and "Report a fake job or agent" (site.staff_check), desktop only:
 * - A Super Admin lists the seeded Operations Manager as "E2E Ravi" with a run-unique phone, email and staff ID.
 * - The Operations Manager (users.view, not users.manage) sees the list read-only and is refused the add page; a
 *   Content Manager (no users.view) is refused the pages and has no menu item.
 * - A signed-out visitor checks the phone (local form), the staff ID (lower case, hyphen), an office number and an
 *   unknown number on /verify-staff, finds the page from the footer and the /safe-recruitment callout, and reports the
 *   unknown number with a screenshot (money paid). A signed-in People Portal user reports the staff ID and finds the
 *   report in their support list.
 * - Staff find both reports on the support desk: the urgent one with its screenshot, and the staff-only note saying
 *   whose staff ID was used.
 * - With the switch off the public page, the report endpoint, the callout, the footer link and the menu item are gone,
 *   while staff keep the list with the switched-off notice. The switch is always turned back on.
 * - Hiding the team member makes the public check answer "Not found"; removing them deletes the entry.
 * The tests run in order in one worker; afterAll removes the entry and the reports this run created.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const CODE = /VSG-TKT-\d+/;
const PUBLIC_NAME = "E2E Ravi";
const PUBLIC_ROLE = "Recruitment coordinator";
/** A 1×1 PNG: the screenshot of the anonymous report. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
/**
 * Staff page scans leave out the shell's notification bell: every report this spec sends alerts the support staff in
 * the app, and past 9 unread the bell shows "9+", which is not part of its accessible name (shared shell, not this
 * feature; see d1-help-requests.spec.ts).
 */
const STAFF_SCAN = { exclude: ['button[aria-label^="Notifications"]'] };

const contacts: RunContacts = runContacts();
let opsAccount: { id: string; displayName: string } | null = null;
let entryPath = "";
let anonymousCode = "";
let signedInCode = "";

/** "+919712345678" → "9712345678" (an Indian number typed without +91). */
const localForm = (e164: string): string => e164.replace(/^\+91/, "");
/** "E2EAB12CD" → "e2e-ab12cd" (lower case with a hyphen: the check ignores both). */
const looseStaffId = (id: string): string => `${id.slice(0, 3)}-${id.slice(3)}`.toLowerCase();

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

/** A real 403 (the layout checks before the loading skeleton streams) with the friendly access page and no data. */
async function expectRefused(page: Page, path: string): Promise<void> {
  expect((await page.goto(path))?.status(), path).toBe(403);
  await expect(page.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
  await expect(page.getByText(PUBLIC_NAME)).toHaveCount(0);
}

/** Open /verify-staff in English, cookie banner answered, check form hydrated. */
async function openVerifyStaff(page: Page): Promise<void> {
  const response = await page.goto("/verify-staff?lang=en");
  expect(response?.status()).toBe(200);
  await dismissConsentBanner(page);
  await expect(page.getByRole("heading", { level: 1, name: "Is this person really from Venkat Sai Global?" })).toBeVisible();
  await waitForHydration(page.getByTestId("staff-check-form"));
}

/** Type a value into the public check and wait for the new answer. */
async function check(page: Page, value: string): Promise<Locator> {
  const form = page.getByTestId("staff-check-form");
  await form.getByLabel("Phone number, email address or staff ID card number").fill(value);
  await form.getByRole("button", { name: "Check" }).click();
  // Each new answer moves focus to its heading (the button keeps it until then).
  const result = page.getByTestId("staff-check-result");
  await expect(result.getByRole("heading", { level: 3 })).toBeFocused({ timeout: 60_000 });
  return result;
}

async function expectStaffAnswer(result: Locator): Promise<void> {
  await expect(result).toHaveAttribute("data-status", "staff");
  await expect(result.getByRole("heading", { level: 3 })).toHaveText(`${PUBLIC_NAME} works for Venkat Sai Global`);
  await expect(result).toContainText(`Role: ${PUBLIC_ROLE}`);
}

async function expectNotFound(result: Locator): Promise<void> {
  await expect(result).toHaveAttribute("data-status", "not_found");
  await expect(result.getByRole("heading", { level: 3 })).toHaveText("Not found. Be careful.");
  // Nothing about the person: no name, no role.
  await expect(result).not.toContainText(PUBLIC_NAME);
  await expect(result).not.toContainText(PUBLIC_ROLE);
  await expect(result).not.toContainText("Role:");
}

/** Read the reference from the "report sent" panel (its heading takes focus). */
async function sentCode(page: Page): Promise<string> {
  const sent = page.getByTestId("report-sent");
  await expect(sent).toHaveAttribute("role", "status", { timeout: 90_000 });
  await expect(sent.getByRole("heading", { name: "Thank you. We have received your report" })).toBeFocused();
  const text = (await sent.getByTestId("report-code").textContent()) ?? "";
  const code = CODE.exec(text)?.[0];
  expect(code, `reference in "${text}"`).toBeTruthy();
  await expect(sent.getByTestId("report-code")).toHaveText(`Your reference number is ${code}. Quote it if you contact us about this report.`);
  return code!;
}

test.describe("Verify our staff and Report a fake job or agent", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(!hasCredentials("admin") || !hasCredentials("ops"), `${missingCredentials("admin")} / ${missingCredentials("ops")}`);
  test.use({ viewport: DESKTOP });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    opsAccount = await accountByEmail(credentials("ops")!.email);
    // An earlier run that stopped half-way may have left the seeded account listed.
    if (opsAccount) await removeStaffEntry(opsAccount.id);
  });

  test.afterAll(async () => {
    if (opsAccount) await removeStaffEntry(opsAccount.id);
    await cleanupFraudReports([contacts.phone, contacts.unknownPhone, contacts.staffId, looseStaffId(contacts.staffId)]);
  });

  test("an admin lists a team member with their contacts", async ({ page }) => {
    test.setTimeout(300_000);
    test.skip(!opsAccount, "The seeded Operations Manager account is missing");
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", "/admin/staff-check");

    await test.step("the list page, office contacts and the open report count", async () => {
      await expect(page.getByRole("heading", { level: 1, name: "Verify our staff" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Office contacts" })).toBeVisible();
      await expect(page.getByTestId("open-fraud-reports")).toHaveText(/^\d+$/);
      await expect(page.getByRole("row", { name: new RegExp(PUBLIC_NAME) })).toHaveCount(0);
      await expectNoA11yViolations(page, STAFF_SCAN);
    });

    await test.step("add the Operations Manager as E2E Ravi with their agreement", async () => {
      await page.getByRole("link", { name: "Add team member" }).click();
      await page.waitForURL(/\/admin\/staff-check\/new$/, { timeout: 90_000 });
      await expect(page.getByRole("heading", { level: 1, name: "Add a team member" })).toBeVisible();
      const form = page.getByTestId("staff-verification-form");
      await waitForHydration(form);
      await chooseOption(page, "Team member", new RegExp(`^${opsAccount!.displayName}`), form);
      await form.getByLabel("Public name").fill(PUBLIC_NAME);
      await form.getByRole("textbox", { name: "Role", exact: true }).fill(PUBLIC_ROLE);
      await form.getByLabel("Official phone numbers").fill(contacts.phone);
      await form.getByLabel("Official email addresses").fill(contacts.email);
      await form.getByLabel("Staff ID card numbers").fill(contacts.staffId);
      await form.getByRole("checkbox", { name: /agreed that the public page may confirm/ }).check();
      await expectNoA11yViolations(page, STAFF_SCAN);
      await form.getByRole("button", { name: "Add team member" }).click();
      await page.waitForURL(/\/admin\/staff-check$/, { timeout: 90_000 });
    });

    await test.step("the row shows the name, role, contacts and Shown", async () => {
      const row = page.getByRole("row", { name: new RegExp(PUBLIC_NAME) });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(PUBLIC_ROLE);
      await expect(row).toContainText(`Account: ${opsAccount!.displayName}`);
      await expect(row).toContainText("1 phone number · 1 email address · 1 staff ID");
      await expect(row).toContainText("Shown");
      entryPath = (await row.getByRole("link", { name: `Open ${PUBLIC_NAME}` }).getAttribute("href")) ?? "";
      expect(entryPath).toMatch(/^\/admin\/staff-check\/[0-9a-f-]{36}$/);
      await expectNoA11yViolations(page, STAFF_SCAN);
    });
    expect(serverErrors()).toEqual([]);
  });

  test("staff without users.manage see the list read-only; others are refused", async ({ browser, baseURL }) => {
    test.skip(!hasCredentials("content"), missingCredentials("content"));
    test.skip(!entryPath, "Needs the entry added by the first test");
    test.setTimeout(300_000);

    await test.step("the Operations Manager sees the list and entry without any change controls", async () => {
      const ops = await pageAs(browser, baseURL, "ops", "/admin/staff-check");
      const serverErrors = watchServerErrors(ops);
      await expect(ops.getByRole("heading", { level: 1, name: "Verify our staff" })).toBeVisible();
      await expect(ops.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Verify our staff" })).toBeVisible();
      await expect(ops.getByRole("row", { name: new RegExp(PUBLIC_NAME) })).toContainText("Shown");
      await expect(ops.getByRole("link", { name: "Add team member" })).toHaveCount(0);
      await expect(ops.getByText("Someone who can manage users adds team members here.")).toHaveCount(0);

      await ops.goto(entryPath);
      await expect(ops.getByRole("heading", { level: 1, name: PUBLIC_NAME })).toBeVisible();
      await expect(ops.getByText(contacts.phone)).toBeVisible();
      await expect(ops.getByText(contacts.staffId)).toBeVisible();
      await expect(ops.getByTestId("staff-verification-form")).toHaveCount(0);
      await expect(ops.getByTestId("hide-staff")).toHaveCount(0);
      await expect(ops.getByTestId("remove-staff")).toHaveCount(0);
      await expect(ops.getByRole("button", { name: /^(Save|Hide|Show|Remove)$/ })).toHaveCount(0);
      await expectNoA11yViolations(ops, STAFF_SCAN);

      expect((await ops.goto("/admin/staff-check/new"))?.status()).toBe(403);
      await expect(ops.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
      expect(serverErrors()).toEqual([]);
      await ops.context().close();
    });

    await test.step("a Content Manager has no menu item and is refused every page", async () => {
      const content = await pageAs(browser, baseURL, "content", "/admin");
      await expect(content.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(content.getByRole("link", { name: "Verify our staff" })).toHaveCount(0);
      await expectRefused(content, "/admin/staff-check");
      await expectRefused(content, entryPath);
      await expectRefused(content, "/admin/staff-check/new");
      await content.context().close();
    });
  });

  test("a visitor checks a phone number, a staff ID and an office number, then reports an unknown number", async ({ page }) => {
    test.setTimeout(360_000);
    test.skip(!entryPath, "Needs the entry added by the first test");
    const errors = collectErrors(page);
    const serverErrors = watchServerErrors(page);
    let officePhone = "";

    await test.step("the page is reachable from the /safe-recruitment callout", async () => {
      expect((await page.goto("/safe-recruitment"))?.status()).toBe(200);
      await dismissConsentBanner(page);
      const callout = page.getByTestId("staff-check-callout");
      await expect(callout.getByRole("heading", { name: "Did someone contact you in our name?" })).toBeVisible();
      await expect(callout.getByRole("link", { name: "Verify our staff" })).toHaveAttribute("href", "/verify-staff?lang=en#check");
      await expect(callout.getByRole("link", { name: "Report a fake job or agent" })).toHaveAttribute("href", "/verify-staff?lang=en#report");
      await callout.getByRole("link", { name: "Verify our staff" }).click();
      await page.waitForURL(/\/verify-staff\?lang=en#check$/, { timeout: 90_000 });
    });

    await test.step("the page, its footer link and the language links", async () => {
      await openVerifyStaff(page);
      const footer = page.getByRole("contentinfo");
      const footerListsIt = await savedFooterListsVerifyStaff();
      if (footerListsIt === false) {
        // Known gap (src/modules/staff-check/README.md): a footer saved in Content shows the link once staff add it there.
        test.info().annotations.push({ type: "note", description: "The footer saved in Content does not list /verify-staff yet; footer link not asserted." });
      } else {
        await expect(footer.getByRole("link", { name: "Verify our staff" })).toHaveAttribute("href", "/verify-staff");
      }
      const languages = page.getByRole("navigation", { name: "Read this page in" });
      await expect(languages.getByRole("link", { name: "English" })).toHaveAttribute("aria-current", "true");
      await expect(languages.getByRole("link")).toHaveCount(3);
      const tel = (await footer.locator('a[href^="tel:+91"]').first().getAttribute("href")) ?? "";
      officePhone = tel.replace(/^tel:/, "");
      expect(officePhone).toMatch(/^\+91\d{10}$/);
      await expect(page.getByTestId("office-numbers").locator(`a[href="tel:${officePhone}"]`)).toHaveCount(1);
      await settleForScan(page);
      await expectNoA11yViolations(page);
      await expectNoHorizontalScroll(page);
    });

    await test.step("the phone typed without +91 confirms E2E Ravi", async () => {
      const result = await check(page, localForm(contacts.phone));
      await expectStaffAnswer(result);
      await expect(result).not.toContainText(contacts.email);
      await expectNoA11yViolations(page);
    });

    await test.step("the staff ID in lower case with a hyphen gives the same answer", async () => {
      await page.reload();
      await waitForHydration(page.getByTestId("staff-check-form"));
      await expectStaffAnswer(await check(page, looseStaffId(contacts.staffId)));
    });

    await test.step("an office number from the footer is an official office number", async () => {
      const local = localForm(officePhone);
      const result = await check(page, `${local.slice(0, 5)} ${local.slice(5)}`);
      await expect(result).toHaveAttribute("data-status", "office");
      await expect(result.getByRole("heading", { level: 3 })).toHaveText("This is an official Venkat Sai Global office number");
      await expect(result).toContainText("We never ask candidates to pay for a job.");
      await expectNoA11yViolations(page);
    });

    const typedUnknown = `+91 ${localForm(contacts.unknownPhone)}`;
    await test.step("an unknown number is not found and says nothing else", async () => {
      const result = await check(page, typedUnknown);
      await expectNotFound(result);
      await expect(result).toContainText("Do not pay money and do not send your passport or documents.");
      await expectNoA11yViolations(page);
    });

    const form = page.getByTestId("fraud-report-form");
    await test.step("Report this number fills the report form", async () => {
      await page.getByTestId("staff-check-result").getByRole("button", { name: "Report this number" }).click();
      await expect(form.getByTestId("report-suspect")).toHaveValue(typedUnknown);
      await expect(form.getByTestId("report-suspect")).toBeFocused();
    });

    await test.step("sending without the required answers shows the errors", async () => {
      expect(errors).toEqual([]);
      await waitForHydration(form);
      await form.getByTestId("report-submit").click();
      const alert = form.getByRole("alert").first();
      await expect(alert).toContainText("We could not send your report", { timeout: 60_000 });
      await expect(form.getByText("Choose what happened.", { exact: true })).toBeVisible();
      await expect(form.getByText("Tell us whether you already paid money.", { exact: true })).toBeVisible();
      await expect(form.getByText("Write a few words about what happened (at least 10 letters).", { exact: true })).toBeVisible();
      await expectNoA11yViolations(page);
      // The browser logs the endpoint's 400 answer ("Failed to load resource"); that is this step's expected outcome.
      errors.length = 0;
    });

    await test.step("an anonymous report with a screenshot, money already paid", async () => {
      await form.getByRole("radio", { name: "Someone asked me for money for a job" }).check();
      await form.getByRole("radio", { name: "Yes, I already paid" }).check();
      await form.getByLabel("Tell us what happened").fill("A man called and asked for 25,000 INR for a welder visa in Dubai.");
      await form.locator('input[type="file"][name="evidence"]').setInputFiles({ name: "e2e-scam.png", mimeType: "image/png", buffer: PNG });
      await expect(form.getByRole("button", { name: "Remove the file" })).toBeVisible();
      await expect(form.getByLabel("Your name")).toHaveValue("");
      await form.getByTestId("report-submit").click();
      anonymousCode = await sentCode(page);
      const sent = page.getByTestId("report-sent");
      await expect(sent.getByText("If you have already paid money")).toBeVisible();
      await expect(sent.getByRole("link", { name: /^National cyber crime reporting portal/ })).toHaveAttribute("href", "https://cybercrime.gov.in/");
      await expectNoA11yViolations(page);
    });

    await test.step("the page in Hindi", async () => {
      expect((await page.goto("/verify-staff?lang=hi"))?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: "क्या यह व्यक्ति सच में वेंकट साई ग्लोबल से है?" })).toBeVisible();
      await expect(page.getByRole("navigation").filter({ has: page.getByRole("link", { name: "हिन्दी" }) }).getByRole("link", { name: "हिन्दी" })).toHaveAttribute("aria-current", "true");
      expect(findRawKeys(await page.locator("main").innerText())).toEqual([]);
    });
    expect(serverErrors()).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("a signed-in People Portal user reports a staff ID and finds the report in their account", async ({ browser, baseURL }) => {
    test.skip(!hasCredentials("candidate"), missingCredentials("candidate"));
    test.skip(!entryPath, "Needs the entry added by the first test");
    test.setTimeout(300_000);
    const page = await pageAs(browser, baseURL, "candidate", "/talent");
    const serverErrors = watchServerErrors(page);

    await test.step("the form leaves out the contact fields", async () => {
      await openVerifyStaff(page);
      const form = page.getByTestId("fraud-report-form");
      await expect(form.getByTestId("report-signed-in")).toHaveText("You are signed in. We will reply to this report in your account.");
      await expect(form.getByLabel("Your name")).toHaveCount(0);
      await expect(form.getByLabel("Your email address")).toHaveCount(0);
    });

    await test.step("the report is sent without the paid-money advice", async () => {
      const form = page.getByTestId("fraud-report-form");
      await waitForHydration(form);
      await form.getByRole("radio", { name: "Someone said they work for Venkat Sai Global" }).check();
      await form.getByRole("radio", { name: "No", exact: true }).check();
      await form.getByLabel("Number, email or link they used").fill(looseStaffId(contacts.staffId));
      await form.getByLabel("Tell us what happened").fill("Someone showed this staff ID card on WhatsApp and offered a job in Qatar.");
      await form.getByTestId("report-submit").click();
      signedInCode = await sentCode(page);
      await expect(page.getByTestId("report-sent").getByText("If you have already paid money")).toHaveCount(0);
    });

    await test.step("the report is in the People Portal support list", async () => {
      await page.goto("/talent/support");
      await expect(page.getByText(signedInCode).first()).toBeVisible();
    });
    expect(serverErrors()).toEqual([]);
    await page.context().close();
  });

  test("staff find both reports on the support desk", async ({ page }) => {
    test.setTimeout(300_000);
    test.skip(!anonymousCode || !signedInCode, "Needs the reports sent by the earlier tests");
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", "/admin/staff-check");

    await test.step("the open report count leads to the fake job report queue", async () => {
      await expect(page.getByTestId("open-fraud-reports")).toHaveText(/^\d+$/);
      expect(Number(await page.getByTestId("open-fraud-reports").textContent())).toBeGreaterThanOrEqual(2);
      await page.getByRole("link", { name: "Open the reports on the support desk" }).click();
      await page.waitForURL(/\/admin\/support\?category=fraud_report$/, { timeout: 90_000 });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });

    await test.step("the anonymous report is urgent, from a guest, with the screenshot", async () => {
      await page.goto(`/admin/support?category=fraud_report&q=${anonymousCode}`);
      const row = page.getByRole("row", { name: new RegExp(anonymousCode) });
      await expect(row).toContainText(`Fake job report: ${contacts.unknownPhone}`);
      await expect(row).toContainText("Fake job or agent report");
      await expect(row).toContainText("Urgent");
      await row.getByRole("link", { name: `Open request ${anonymousCode}` }).click();
      await page.waitForURL(/\/admin\/support\/[0-9a-f-]{36}$/, { timeout: 90_000 });
      await expect(page.getByRole("heading", { level: 1, name: `Fake job report: ${contacts.unknownPhone}` })).toBeVisible();
      const conversation = page.getByRole("list", { name: "Conversation" });
      await expect(conversation).toContainText("Money already paid: Yes");
      await expect(conversation).toContainText("Screenshot or document: Attached");
      await expect(conversation.getByRole("list", { name: "Attachments" }).getByRole("listitem")).toHaveCount(1);
      await expect(page.getByRole("article", { name: /^Internal note by/ })).toHaveCount(0);
      await expect(page.getByText("Guest (answered by email)")).toBeVisible();
      await expectNoA11yViolations(page, STAFF_SCAN);
    });

    await test.step("the signed-in report carries the staff-only note about E2E Ravi", async () => {
      await page.goto(`/admin/support?category=fraud_report&q=${signedInCode}`);
      const row = page.getByRole("row", { name: new RegExp(signedInCode) });
      await expect(row).toContainText("High");
      await row.getByRole("link", { name: `Open request ${signedInCode}` }).click();
      await page.waitForURL(/\/admin\/support\/[0-9a-f-]{36}$/, { timeout: 90_000 });
      const note = page.getByRole("article", { name: "Internal note by Verify our staff" });
      await expect(note).toContainText(`The staff ID used belongs to ${PUBLIC_NAME} (${PUBLIC_ROLE}) on the Verify our staff list. The public check confirms this person at the moment.`);
      await expect(page.getByText("Has an account")).toBeVisible();
      await expectNoA11yViolations(page, STAFF_SCAN);
    });
    expect(serverErrors()).toEqual([]);
  });

  test("switching the feature off hides the public page and links but not the staff list", async ({ page, browser, baseURL }) => {
    test.setTimeout(420_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", "/admin/settings/modules");
    const toggle = page.getByTestId("toggle-site.staff_check");
    const setSwitch = async (on: boolean) => {
      await page.goto("/admin/settings/modules");
      await expect(toggle).toHaveAttribute("aria-label", /^Verify our staff and report a fake job or agent/);
      if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
        await waitForHydration(toggle);
        await toggle.click();
        await expect(page.getByText(new RegExp(`^Verify our staff and report a fake job or agent .* switched ${on ? "on" : "off"}$`))).toBeVisible();
      }
      await page.reload();
      await expect(toggle).toHaveAttribute("aria-checked", String(on));
    };

    const visitorContext = await browser.newContext({ baseURL, viewport: DESKTOP });
    const visitor = await visitorContext.newPage();
    try {
      await setSwitch(false);

      expect((await visitor.goto("/verify-staff"))?.status()).toBe(404);
      const post = await visitor.request.post("/verify-staff/report", { multipart: { kind: "other", paidMoney: "no", details: "Switched off check." }, headers: { Origin: baseURL ?? "" } });
      expect(post.status()).toBe(404);

      expect((await visitor.goto("/safe-recruitment"))?.status()).toBe(200);
      await expect(visitor.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(visitor.getByTestId("staff-check-callout")).toHaveCount(0);
      await expect(visitor.getByRole("contentinfo").locator('a[href^="/verify-staff"]')).toHaveCount(0);

      await page.goto("/admin/staff-check");
      await expect(page.getByTestId("feature-off-notice")).toContainText("Verify our staff and report a fake job or agent");
      await expect(page.getByRole("row", { name: new RegExp(PUBLIC_NAME) })).toHaveCount(1);
      await expect(page.getByRole("link", { name: "Open the public page" })).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Verify our staff" })).toHaveCount(0);
    } finally {
      await setSwitch(true);
    }

    expect((await visitor.goto("/verify-staff"))?.status()).toBe(200);
    await expect(visitor.getByRole("heading", { level: 1, name: "Is this person really from Venkat Sai Global?" })).toBeVisible();
    await visitor.goto("/safe-recruitment");
    await expect(visitor.getByTestId("staff-check-callout")).toBeVisible();
    await visitorContext.close();
    expect(serverErrors()).toEqual([]);
  });

  test("hiding the team member stops the public check; removing deletes the entry", async ({ page, browser, baseURL }) => {
    test.setTimeout(360_000);
    test.skip(!entryPath, "Needs the entry added by the first test");
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "admin", entryPath);
    await expect(page.getByRole("heading", { level: 1, name: PUBLIC_NAME })).toBeVisible();

    const visitorContext = await browser.newContext({ baseURL, viewport: DESKTOP });
    const visitor = await visitorContext.newPage();
    await openVerifyStaff(visitor);

    await test.step("Hide: the public check answers Not found", async () => {
      const hide = page.getByTestId("hide-staff");
      await waitForHydration(hide);
      await hide.click();
      await expect(page.getByTestId("show-staff")).toBeVisible();
      await expect(page.getByText("Hidden", { exact: true }).first()).toBeVisible();
      await expectNotFound(await check(visitor, contacts.phone));
    });

    await test.step("Show: the public check confirms E2E Ravi again", async () => {
      const show = page.getByTestId("show-staff");
      await waitForHydration(show);
      await show.click();
      await expect(page.getByTestId("hide-staff")).toBeVisible();
      await expectStaffAnswer(await check(visitor, contacts.email));
    });

    await test.step("Remove, after confirming: the entry and its contacts are gone", async () => {
      const remove = page.getByTestId("remove-staff");
      await waitForHydration(remove);
      await remove.click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog.getByRole("heading", { name: `Remove ${PUBLIC_NAME}?` })).toBeVisible();
      await dialog.getByRole("button", { name: "Remove" }).click();
      await page.waitForURL(/\/admin\/staff-check$/, { timeout: 90_000 });
      await expect(page.getByRole("row", { name: new RegExp(PUBLIC_NAME) })).toHaveCount(0);
      // The entry page streams its loading skeleton first, so an unknown id shows the Command Centre's not-found view.
      await page.goto(entryPath);
      await expect(page.getByRole("heading", { level: 1, name: "We couldn't find that page" })).toBeVisible();
      await expectNotFound(await check(visitor, looseStaffId(contacts.staffId)));
    });
    await visitorContext.close();
    expect(serverErrors()).toEqual([]);
  });
});

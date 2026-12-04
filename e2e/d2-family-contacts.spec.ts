import { readFileSync } from "node:fs";
import path from "node:path";

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { dismissConsentBanner, signInAs, watchServerErrors } from "./admin-ops-helpers";
import {
  checkinAnsweredAt,
  cleanupFamilyWorker,
  countFamilyMessagesToSend,
  familyMessages,
  hasVerifiedPhone,
  indianMobile,
  query,
  seedFamilyWorker,
  switchFeature,
  type FamilyWorker,
} from "./d2-family-contacts-helpers";
import { credentials, expectNoA11yViolations, expectNoHorizontalScroll, hasCredentials, missingCredentials, type A11yOptions, type Role } from "./support";
import { waitForAnimations, waitForHydration } from "./talent-helpers";

/**
 * Family contacts for travelling workers (ops.family_contacts), desktop only:
 * - A departed worker (seeded, UAE) adds their mother on the private check-in link (consent required) and answers the
 *   check-in "safe".
 * - Operations staff see her on the CV page with the consent on record, are stopped from adding the worker's own
 *   number, and add the brother with the worker's consent (2/2, the form is replaced by a note).
 * - The staff queue lists the two welcome and two safe check-in messages; Send on WhatsApp opens wa.me with the
 *   mother's number and her private /family/ link and moves it to Sent; Done another way does the same; the Command
 *   Centre tile counts what is left.
 * - The mother's private page (Telugu, then English): first name, country, last safe check-in; "We cannot reach them"
 *   lands in the urgent help queue; Stop messages cancels her waiting message.
 * - Removing her on the check-in link kills her link. People without candidates.manage are refused the queue; the
 *   People Portal page shows its verify / not travelling state. With the switch off the family page, menu item, tile
 *   and add forms are gone (the switch is always turned back on).
 * The tests run in order in one worker and share the seeded worker; afterAll removes only what this spec created.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const QUEUE = "/admin/family-contacts";
/** Staff "Send on WhatsApp": marks the message sent and redirects to wa.me. */
const SEND_ROUTE = /\/admin\/family-contacts\/messages\/[0-9a-f-]{36}\/whatsapp$/;
const MOTHER = "Lakshmi";
const BROTHER = "Suresh";
const REPORT = "We have not heard from him for five days.";
const TIMEZONE = "Asia/Kolkata";
/** Staff wording of the add form on the CV page (src/modules/family-contacts/i18n.ts STAFF_WORDING). */
const STAFF = {
  name: "Family member's name",
  relation: "Relation to the worker",
  phone: "Family member's mobile number",
  ownNumber: "This is the worker's own number. Add a family member's number.",
} as const;

type Catalogue = Record<string, string>;
const catalogue = (locale: "en" | "te"): Catalogue => JSON.parse(readFileSync(path.resolve(__dirname, "..", "src", "i18n", "messages", locale, "worker-family.json"), "utf8")) as Catalogue;
const EN = catalogue("en");
const TE = catalogue("te");
/** A catalogue text with its {placeholders} filled. */
const fill = (text: string | undefined, values: Record<string, string> = {}): string => (text ?? "").replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? `{${k}}`);
const formatDay = (d: Date, locale: string): string => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: TIMEZONE }).format(d);

let worker: FamilyWorker | null = null;
const motherPhone = indianMobile();
const brotherPhone = indianMobile();
/** The mother's private page (path only), captured from the WhatsApp message staff send. */
let familyPath = "";

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

/** The private check-in page of the seeded worker, cookie banner answered. */
async function openCheckin(page: Page): Promise<void> {
  const response = await page.goto(`/checkin/${worker!.checkinCode}`);
  expect(response?.status()).toBe(200);
  await dismissConsentBanner(page);
  await expect(page.getByRole("heading", { level: 1, name: `Hello ${worker!.firstName}` })).toBeVisible();
}

const familySection = (page: Page): Locator => page.getByTestId("checkin-family");
const masked = (phone: string): string => `${phone.slice(0, 3)} ******${phone.slice(-4)}`;
const queueRows = (page: Page): Locator => page.getByTestId("family-message-row").filter({ hasText: `family of ${worker!.name}` });
const queueRow = (page: Page, familyName: string, kind: "Welcome message" | "Safe check-in"): Locator => queueRows(page).filter({ hasText: `${familyName} (` }).filter({ hasText: kind });
const familyTile = (page: Page): Locator => page.locator(`a[data-slot="stat-tile"][href="${QUEUE}"]`);

/**
 * Portal pages are scanned inside <main>: the shared top bar's notification bell (badge "9+" for the busy ops account)
 * fails axe's label-content-name-mismatch, which is not this feature's markup.
 */
const PORTAL_MAIN: A11yOptions = { include: ["main#main-content"] };

/** Axe on a settled page: toasts gone (they fade in and out over the content) and entrance animations finished. */
async function expectAccessible(page: Page, opts: A11yOptions = {}): Promise<void> {
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
  await waitForAnimations(page);
  await expectNoA11yViolations(page, opts);
}

test.describe("family contacts for travelling workers", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(!hasCredentials("ops") || !hasCredentials("content") || !hasCredentials("candidate"), `${missingCredentials("ops")} / ${missingCredentials("content")} / ${missingCredentials("candidate")}`);
  test.use({ viewport: DESKTOP, actionTimeout: 60_000 });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    worker = await seedFamilyWorker();
  });

  test.afterAll(async () => {
    await switchFeature("ops.family_contacts", true);
    await cleanupFamilyWorker(worker);
  });

  test("the worker adds their mother on the check-in link and checks in safe", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await openCheckin(page);
    const section = familySection(page);
    const form = section.getByTestId("checkin-family-form");

    await test.step("the Your family section asks for consent before anything is saved", async () => {
      await expect(section.getByRole("heading", { level: 2, name: EN["checkin.title"] })).toBeVisible();
      await expect(section).toHaveAttribute("lang", "en");
      await waitForHydration(form);
      await form.getByLabel(EN["form.name"]!).fill(MOTHER);
      await form.getByLabel(EN["form.relation"]!).selectOption({ label: EN["relation.mother"]! });
      await form.getByLabel(EN["form.phone"]!).fill(motherPhone);
      await form.getByLabel(EN["form.language"]!).selectOption("te");
      await expect(form.getByRole("radio", { name: EN["channel.whatsapp"] })).toBeChecked();
      await form.getByRole("button", { name: EN["form.submit"] }).click();
      const consent = form.getByTestId("family-consent");
      await expect(consent).toHaveAttribute("aria-invalid", "true");
      await expect(form.getByText(EN["errors.consent"]!)).toBeVisible();
      await expect(section.getByTestId("family-contact")).toHaveCount(0);
      // What was typed is kept after the error.
      await expect(form.getByLabel(EN["form.name"]!)).toHaveValue(MOTHER);
      await expect(form.getByLabel(EN["form.phone"]!)).toHaveValue(motherPhone);
    });

    await test.step("with consent the mother is listed with a masked number", async () => {
      await form.getByTestId("family-consent").check();
      await form.getByRole("button", { name: EN["form.submit"] }).click();
      await expect(page.getByText(EN["toast.added"]!)).toBeVisible();
      const mother = section.getByTestId("family-contact").filter({ hasText: MOTHER });
      await expect(mother).toHaveCount(1);
      await expect(mother).toContainText(`(${EN["relation.mother"]})`);
      await expect(mother).toContainText(masked(motherPhone));
      await expect(mother).not.toContainText(motherPhone);
      await expect(mother).toContainText(fill(EN["list.messagesBy"], { channel: EN["channel.whatsapp"]! }));
      await expect(mother).toContainText(fill(EN["list.messagesIn"], { language: EN["language.te"]! }));
      await expect(form.getByLabel(EN["form.name"]!)).toHaveValue("");
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
    });

    await test.step("the worker answers the check-in: safe", async () => {
      const checkin = page.getByTestId("checkin-form");
      await waitForHydration(checkin);
      const questions = checkin.locator("fieldset").filter({ has: page.getByRole("radio", { name: "Yes", exact: true }) });
      await expect(questions).toHaveCount(3);
      for (const q of await questions.all()) await q.getByRole("radio", { name: "Yes", exact: true }).check();
      const contract = checkin.getByTestId("contract-question");
      if (await contract.count()) await contract.getByRole("radio", { name: "Yes, the same" }).check();
      await checkin.getByTestId("checkin-submit").click();
      await expect(page.getByTestId("checkin-ok")).toBeVisible({ timeout: 60_000 });
      await expect.poll(() => checkinAnsweredAt(worker!)).not.toBeNull();
      await expect(section.getByTestId("family-contact").filter({ hasText: MOTHER })).toHaveCount(1);
    });
    expect(serverErrors()).toEqual([]);
  });

  test("staff see the mother on the CV page and add the brother with the worker's consent", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", `/admin/cv-submissions/${worker!.cvId}`);
    const card = page.getByTestId("cv-family-contacts");

    await test.step("the card shows the mother with the consent on record", async () => {
      await expect(page.getByRole("heading", { name: "Family contacts (1/2)" })).toBeVisible();
      const mother = card.getByTestId("family-contact").filter({ hasText: MOTHER });
      await expect(mother).toContainText("(Mother)");
      await expect(mother).toContainText("WhatsApp, Telugu");
      await expect(mother).toContainText("on the worker's check-in page");
      await expect(mother.getByTestId("family-welcome-whatsapp")).toHaveText("Send welcome on WhatsApp");
    });

    const form = card.getByTestId("cv-family-form");
    await test.step("the worker's own number is refused inline", async () => {
      await waitForHydration(form);
      await form.getByLabel(STAFF.name).fill(BROTHER);
      await form.getByLabel(STAFF.relation).selectOption({ label: "Brother" });
      await form.getByLabel(STAFF.phone).fill(worker!.phone);
      await form.getByLabel(EN["form.language"]!).selectOption("en");
      await form.getByRole("radio", { name: "SMS" }).check();
      await expect(form.getByText(/^Read this to the worker and tick the box only if they agree/)).toBeVisible();
      await form.getByTestId("family-consent").check();
      await form.getByRole("button", { name: EN["form.submit"] }).click();
      // Inline under the number (the alert above the form repeats it).
      await expect(form.locator('[id$="-error"]').filter({ hasText: STAFF.ownNumber })).toBeVisible();
      await expect(form.getByLabel(STAFF.phone)).toHaveAttribute("aria-invalid", "true");
      await expect(page.getByRole("heading", { name: "Family contacts (1/2)" })).toBeVisible();
    });

    await test.step("with the brother's number the card is full and the form is replaced by a note", async () => {
      await form.getByLabel(STAFF.phone).fill(brotherPhone);
      if (!(await form.getByTestId("family-consent").isChecked())) await form.getByTestId("family-consent").check();
      await form.getByRole("button", { name: EN["form.submit"] }).click();
      // The second contact fills the card: the form unmounts with the answer, so the card itself is the confirmation.
      await expect(page.getByRole("heading", { name: "Family contacts (2/2)" })).toBeVisible();
      const brother = card.getByTestId("family-contact").filter({ hasText: BROTHER });
      await expect(brother).toContainText("(Brother)");
      await expect(brother).toContainText("SMS, English");
      await expect(brother).toContainText(/Consent given .+ to staff \(recorded by .+\)/);
      await expect(card.getByText("Two family contacts added, the most allowed. Remove one to add someone else.")).toBeVisible();
      await expect(card.getByTestId("cv-family-form")).toHaveCount(0);
      // Only this feature's card: the rest of the CV page belongs to other features.
      await expectAccessible(page, { include: ['[data-testid="cv-family-contacts"]'] });
    });
    expect(serverErrors()).toEqual([]);
  });

  test("staff send the messages from the queue", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", QUEUE);

    await test.step("To send lists two welcome and two safe check-in messages (synced on page load)", async () => {
      await expect(page.getByRole("heading", { level: 1, name: "Family contacts" })).toBeVisible();
      await expect(page.getByRole("link", { name: /^To send/ })).toHaveAttribute("aria-current", "page");
      await expect(queueRows(page)).toHaveCount(4);
      await expect(queueRows(page).filter({ hasText: "Welcome message" })).toHaveCount(2);
      await expect(queueRows(page).filter({ hasText: "Safe check-in on" })).toHaveCount(2);
      const mother = queueRow(page, MOTHER, "Safe check-in");
      await expect(mother).toContainText(masked(motherPhone));
      await expect(mother).toContainText("Telugu · prefers WhatsApp");
      await expect(queueRow(page, BROTHER, "Welcome message")).toContainText("English · prefers SMS");
      await expectAccessible(page, PORTAL_MAIN);
    });

    await test.step("Send on WhatsApp opens wa.me with the mother's number and her private link", async () => {
      // The link opens a new tab that redirects to wa.me. The redirect is read here and never followed (routes do not
      // see redirected requests), so no test message reaches WhatsApp.
      const context = page.context();
      let location = "";
      await context.route(SEND_ROUTE, async (route) => {
        const response = await route.fetch({ maxRedirects: 0 });
        location = response.headers()["location"] ?? `${response.status()} ${await response.text()}`;
        await route.fulfill({ status: 200, contentType: "text/plain", body: "Opening WhatsApp" });
      });
      const [popup] = await Promise.all([context.waitForEvent("page"), queueRow(page, MOTHER, "Safe check-in").getByTestId("send-family-message").click()]);
      await expect.poll(() => location, { timeout: 90_000 }).toMatch(/^https:\/\/wa\.me\//);
      const wa = new URL(location);
      expect(wa.pathname).toBe(`/${motherPhone.slice(1)}`);
      const text = wa.searchParams.get("text") ?? "";
      expect(text).toContain(MOTHER);
      expect(text).toContain(worker!.firstName);
      expect(text).not.toContain(worker!.name);
      familyPath = /\/family\/[^\s]+/.exec(text)?.[0] ?? "";
      expect(familyPath, `family link in "${text}"`).toMatch(/^\/family\/.{20,}/);
      await popup.close();
      await context.unroute(SEND_ROUTE);
    });

    await test.step("after a reload the message is under Sent", async () => {
      await page.reload();
      await expect(queueRows(page)).toHaveCount(3);
      await expect(queueRow(page, MOTHER, "Safe check-in")).toHaveCount(0);
      await page.goto(`${QUEUE}?tab=sent`);
      await expect(page.getByRole("link", { name: /^Sent/ })).toHaveAttribute("aria-current", "page");
      const sent = queueRow(page, MOTHER, "Safe check-in");
      await expect(sent).toContainText(/Sent .+ by .+/);
      await expect(sent.getByTestId("send-family-message")).toHaveText("Send again");
    });

    await test.step("Done another way moves the brother's welcome to Sent", async () => {
      await page.goto(QUEUE);
      const done = queueRow(page, BROTHER, "Welcome message").getByTestId("family-message-done");
      await waitForHydration(done);
      await done.click();
      await expect(page.getByText("Moved to Sent.")).toBeVisible();
      await expect(queueRow(page, BROTHER, "Welcome message")).toHaveCount(0);
      await expect(queueRows(page)).toHaveCount(2);
      expect(await familyMessages(worker!)).toEqual(
        expect.arrayContaining([
          { name: MOTHER, kind: "checkin_safe", status: "sent", route: "staff_whatsapp" },
          { name: MOTHER, kind: "welcome", status: "to_send", route: "staff_whatsapp" },
          { name: BROTHER, kind: "checkin_safe", status: "to_send", route: "staff_whatsapp" },
          { name: BROTHER, kind: "welcome", status: "sent", route: "staff_whatsapp" },
        ]),
      );
    });

    await test.step("the Command Centre tile counts the messages left to send", async () => {
      const waiting = await countFamilyMessagesToSend();
      await page.goto("/admin");
      const tile = familyTile(page);
      await expect(tile).toContainText("Family messages to send");
      await expect(tile).toContainText(new RegExp(`(^|\\D)${waiting}Family messages to send`));
      await expectAccessible(page, PORTAL_MAIN);
    });
    expect(serverErrors()).toEqual([]);
  });

  test("the family page: status, language, cannot reach and stop messages", async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    test.skip(!familyPath, "Needs the private link captured by the queue test");
    const serverErrors = watchServerErrors(page);
    const answeredAt = (await checkinAnsweredAt(worker!))!;

    await test.step("the page opens in the mother's language (Telugu) with first name, country and last safe check-in", async () => {
      const response = await page.goto(familyPath);
      expect(response?.status()).toBe(200);
      await dismissConsentBanner(page);
      const family = page.getByTestId("family-page");
      await expect(family).toHaveAttribute("lang", "te");
      await expect(page.getByRole("heading", { level: 1, name: fill(TE["family.title"], { name: worker!.firstName }) })).toBeVisible();
      await expect(family).not.toContainText(worker!.name);
      const country = new Intl.DisplayNames(["te"], { type: "region" }).of("AE")!;
      await expect(page.getByTestId("family-status")).toContainText(fill(TE["family.country"], { country }));
      await expect(page.getByTestId("family-last-safe")).toHaveText(fill(TE["family.lastSafe"], { date: formatDay(answeredAt, "te-IN") }));
      await expectAccessible(page);
    });

    await test.step("?lang=en switches the page to English", async () => {
      await page.goto(`${familyPath}?lang=en`);
      await expect(page.getByTestId("family-page")).toHaveAttribute("lang", "en");
      await expect(page.getByRole("heading", { level: 1, name: `Updates about ${worker!.firstName}` })).toBeVisible();
      await expect(page.getByTestId("family-status")).toContainText("Working in United Arab Emirates");
      await expect(page.getByTestId("family-last-safe")).toHaveText(`Last safe check-in: ${formatDay(answeredAt, "en-IN")}`);
      await expect(page.getByTestId("family-help-lines").getByRole("link").first()).toHaveAttribute("rel", "noopener noreferrer nofollow");
      await expect(page.getByTestId("whatsapp-button").first()).toHaveAttribute("href", /wa\.me/);
      await expectAccessible(page);
      await expectNoHorizontalScroll(page);
    });

    await test.step("We cannot reach them: a confirmation, then 'you told us' after a reload", async () => {
      const form = page.getByTestId("family-report-form");
      await waitForHydration(form);
      await form.getByLabel(EN["family.report.message"]!).fill(REPORT);
      await form.getByRole("button", { name: `We cannot reach ${worker!.firstName}` }).click();
      const done = page.getByTestId("family-report-done");
      await expect(done).toHaveAttribute("role", "status");
      await expect(done).toHaveText(EN["family.report.done"]!);
      await page.reload();
      const already = page.getByTestId("family-report-already");
      await expect(already).toHaveText(fill(EN["family.report.already"], { date: formatDay(new Date(), "en-IN") }));
      await expect(page.getByTestId("family-report-form")).toHaveCount(0);
    });

    await test.step("staff see the family's report in the urgent help queue", async () => {
      const ops = await pageAs(browser, baseURL, "ops", "/admin/help-requests?status=open");
      const row = ops.getByTestId("help-request-row").filter({ hasText: worker!.name });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText("Family cannot reach them");
      await expect(row).toContainText("Family page (Mother)");
      await expect(row).not.toContainText(motherPhone);
      await ops.context().close();
    });

    await test.step("Stop messages: the page says so and offers to start again", async () => {
      const toggle = page.getByTestId("family-messages-switch");
      await waitForHydration(toggle);
      await toggle.getByRole("button", { name: EN["family.stop.submit"] }).click();
      await expect(toggle.getByTestId("family-messages-stopped")).toHaveText(EN["family.stopped"]!);
      await expect(toggle.getByRole("button", { name: EN["family.resume.submit"] })).toBeVisible();
      await page.reload();
      await expect(page.getByTestId("family-messages-stopped")).toBeVisible();
      await expect(page.getByRole("button", { name: EN["family.resume.submit"] })).toBeVisible();
    });

    await test.step("staff see 'Stopped by the family' and the mother's waiting message leaves To send", async () => {
      const ops = await pageAs(browser, baseURL, "ops", `/admin/cv-submissions/${worker!.cvId}`);
      const mother = ops.getByTestId("cv-family-contacts").getByTestId("family-contact").filter({ hasText: MOTHER });
      await expect(mother).toContainText("Stopped by the family on");
      await expect(mother.getByTestId("family-welcome-whatsapp")).toHaveCount(0);
      await ops.goto(QUEUE);
      await expect(queueRows(ops)).toHaveCount(1);
      await expect(queueRow(ops, MOTHER, "Welcome message")).toHaveCount(0);
      await expect(queueRow(ops, BROTHER, "Safe check-in")).toHaveCount(1);
      await ops.context().close();
    });
    expect(serverErrors()).toEqual([]);
  });

  test("people without candidates.manage are refused, and the People Portal shows its gate", async ({ browser, baseURL }) => {
    test.setTimeout(240_000);

    /**
     * The friendly access page and a 403. In `next dev` the first request to a route compiles it while the loading
     * shell streams with 200, so the status is read from a second request once the page has rendered.
     */
    await test.step("a Content Manager sees no menu item and is refused the queue and the send link", async () => {
      const content = await pageAs(browser, baseURL, "content", "/admin");
      await expect(content.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(content.getByRole("link", { name: "Family contacts", exact: true })).toHaveCount(0);
      await expect(familyTile(content)).toHaveCount(0);
      await content.goto(QUEUE);
      await expect(content.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
      await expect(content.getByText(worker!.name)).toHaveCount(0);
      expect((await content.request.get(QUEUE)).status()).toBe(403);
      const [message] = await query<{ id: string }>(
        "select m.id from worker_family_messages m join worker_family_contacts c on c.id = m.contact_id where c.cv_submission_id = $1 and c.name = $2 limit 1",
        [worker!.cvId, BROTHER],
      );
      const send = await content.request.get(`${QUEUE}/messages/${message!.id}/whatsapp`, { maxRedirects: 0 });
      expect(send.status()).toBe(403);
      await content.context().close();
    });

    await test.step("a People Portal user without a travelling CV gets the gate and no home card", async () => {
      const candidate = await pageAs(browser, baseURL, "candidate", "/talent");
      await expect(candidate.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(candidate.getByTestId("family-home-card")).toHaveCount(0);
      await candidate.goto("/talent/family");
      await expect(candidate.getByRole("heading", { level: 1, name: EN["page.title"] })).toBeVisible();
      const verified = await hasVerifiedPhone(credentials("candidate")!.email);
      await expect(candidate.getByTestId(verified ? "family-not-travelling" : "family-verify-phone")).toBeVisible();
      await expect(candidate.getByTestId("my-family-form")).toHaveCount(0);
      await expectAccessible(candidate, PORTAL_MAIN);
      const send = await candidate.request.get(QUEUE, { maxRedirects: 0 });
      expect(send.status()).not.toBe(200);
      await candidate.context().close();
    });
  });

  test("removing the mother on the check-in link stops her private link", async ({ page }) => {
    test.setTimeout(180_000);
    test.skip(!familyPath, "Needs the private link captured by the queue test");
    const serverErrors = watchServerErrors(page);
    await openCheckin(page);
    const section = familySection(page);
    const mother = section.getByTestId("family-contact").filter({ hasText: MOTHER });
    await expect(mother).toContainText(fill(EN["list.stopped"], { date: formatDay(new Date(), "en-IN") }));
    // Two contacts: no add form, the "full" note instead.
    await expect(section.getByTestId("checkin-family-form")).toHaveCount(0);
    await expect(section.getByText(EN["list.full"]!)).toBeVisible();

    const remove = mother.getByTestId("remove-family-contact");
    await waitForHydration(remove);
    await remove.click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByRole("heading", { name: fill(EN["list.removeTitle"], { name: MOTHER }) })).toBeVisible();
    await dialog.getByRole("button", { name: EN["list.remove"] }).click();
    await expect(page.getByText(EN["toast.removed"]!)).toBeVisible();
    await expect(section.getByTestId("family-contact").filter({ hasText: MOTHER })).toHaveCount(0);
    await expect(section.getByTestId("family-contact").filter({ hasText: BROTHER })).toHaveCount(1);
    await expect(section.getByTestId("checkin-family-form")).toBeVisible();

    await page.goto(familyPath);
    await expect(page.getByTestId("family-link-invalid")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: EN["family.invalid.title"] })).toBeVisible();
    await page.goto(`/family/not-a-real-token?lang=en`);
    await expect(page.getByRole("heading", { level: 1, name: EN["family.invalid.title"] })).toBeVisible();
    expect(serverErrors()).toEqual([]);
  });

  test("with the switch off the family page, menu item, tile and add forms are gone", async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    const ops = await pageAs(browser, baseURL, "ops", "/admin");
    await expect(ops.getByRole("link", { name: "Family contacts", exact: true }).first()).toBeAttached();
    await expect(familyTile(ops)).toHaveCount(1);
    try {
      await switchFeature("ops.family_contacts", false);

      await test.step("the worker sees the stored contact with Remove only", async () => {
        await openCheckin(page);
        const section = familySection(page);
        await expect(section).toContainText(EN["list.offNote"]!);
        await expect(section.getByTestId("family-contact").filter({ hasText: BROTHER })).toHaveCount(1);
        await expect(section.getByTestId("remove-family-contact")).toHaveCount(1);
        await expect(section.getByTestId("checkin-family-form")).toHaveCount(0);
      });

      await test.step("family links are not found", async () => {
        expect((await page.request.get(familyPath || "/family/not-a-real-token")).status()).toBe(404);
      });

      await test.step("staff lose the menu item, the tile and the send buttons", async () => {
        await ops.reload();
        await expect(ops.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(ops.getByRole("link", { name: "Family contacts", exact: true })).toHaveCount(0);
        await expect(familyTile(ops)).toHaveCount(0);
        await ops.goto(QUEUE);
        await expect(ops.getByTestId("feature-off-notice").first()).toBeVisible();
        await expect(queueRows(ops)).toHaveCount(1);
        await expect(ops.getByTestId("send-family-message")).toHaveCount(0);
        await ops.goto(`/admin/cv-submissions/${worker!.cvId}`);
        await expect(ops.getByTestId("cv-family-contacts")).toContainText("Family contacts are switched off.");
        await expect(ops.getByTestId("cv-family-form")).toHaveCount(0);
      });

      await test.step("the People Portal page is not found for a user with nothing stored", async () => {
        const candidate = await pageAs(browser, baseURL, "candidate", "/talent");
        // The People Portal's loading skeleton streams first, so the not-found page arrives inside a 200 response.
        await candidate.goto("/talent/family");
        await expect(candidate.getByRole("heading", { level: 1, name: "We could not find that page" })).toBeVisible();
        await expect(candidate.getByRole("heading", { level: 1, name: EN["page.title"] })).toHaveCount(0);
        await candidate.context().close();
      });
    } finally {
      await switchFeature("ops.family_contacts", true);
    }

    await openCheckin(page);
    await expect(familySection(page).getByTestId("checkin-family-form")).toBeVisible();
    await ops.goto("/admin");
    await expect(familyTile(ops)).toHaveCount(1);
    await ops.context().close();
    expect(serverErrors()).toEqual([]);
  });
});

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { chooseOption, dismissConsentBanner, signInAs, watchServerErrors } from "./admin-ops-helpers";
import { businessInboxEmail, cleanupHelpRequests, helpRequestIdByCode, seedDepartedWorker, userIdByEmail, type SeededWorker } from "./d1-help-requests-helpers";
import { credentials, expectNoA11yViolations, expectNoHorizontalScroll, hasCredentials, latestOutboxMessage, missingCredentials, type Role } from "./support";
import { waitForHydration } from "./talent-helpers";

/**
 * "I need help" for workers abroad and the urgent help queue (ops.help_requests), desktop only:
 * - A departed worker (seeded, UAE, E2E Employer Co) presses I need help on their private check-in link, then presses
 *   again with another problem: one request, the help numbers with official links, and the business inbox email
 *   (sent from the urgent queue right after the response; no worker process runs).
 * - Staff without candidates.manage (Content Manager) and People Portal users are refused the queue.
 * - Operations staff see the Command Centre banner, the Waiting row, then take, note and resolve the request.
 * - A People Portal user sends a request from /talent/need-help; staff see it as "People Portal" and resolve it.
 * - With the switch off the check-in section, the portal page and its menu item are gone, while staff keep the queue
 *   (with the switched-off notice) and the banner for requests already raised. The switch is always turned back on.
 * The tests run in order in one worker and share the seeded worker; afterAll removes only what this spec created.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const CODE = /VSG-HLP-\d+/;
const MESSAGE = "The company has not paid me for two months.";
/**
 * Staff page scans leave out the shell's notification bell: each request this spec raises sends the ops user an in-app
 * alert, and past 9 unread the bell shows "9+", which is not part of its accessible name ("Notifications, 12 unread").
 * axe then reports label-content-name-mismatch on the shared shell (src/components/layout/notification-bell.tsx),
 * not on this feature.
 */
const STAFF_SCAN = { exclude: ['button[aria-label^="Notifications"]'] };

let worker: SeededWorker | null = null;
let candidateUserId: string | null = null;
let testStart = new Date();
let checkinRequestCode = "";

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

const helpSection = (page: Page): Locator => page.getByTestId("help-section");

/** The private check-in page of the seeded worker, cookie banner answered. */
async function openCheckin(page: Page): Promise<void> {
  const response = await page.goto(`/checkin/${worker!.checkinCode}`);
  expect(response?.status()).toBe(200);
  await dismissConsentBanner(page);
  await expect(page.getByRole("heading", { level: 1, name: `Hello ${worker!.firstName}` })).toBeVisible();
}

/** Fill the worker's help form (hydrated first, so the answer replaces the form) and send it; returns the reference. */
async function sendHelp(form: Locator, scope: Locator, kind: string, extra: (form: Locator) => Promise<void> = async () => undefined): Promise<string> {
  await waitForHydration(form);
  await form.getByRole("radio", { name: kind }).check();
  await extra(form);
  await form.getByRole("button", { name: "Send to Venkat Sai now" }).click();
  const sent = scope.getByTestId("help-sent");
  await expect(sent).toHaveAttribute("role", "status", { timeout: 60_000 });
  await expect(sent.getByRole("heading", { name: "We have told our team" })).toBeFocused();
  const text = (await sent.getByTestId("help-sent-code").textContent()) ?? "";
  const code = CODE.exec(text)?.[0];
  expect(code, `reference in "${text}"`).toBeTruthy();
  return code!;
}

/**
 * Resolve the open help request shown on its detail page. The refreshed page replaces the form with the "Resolved"
 * card in the same render (that card is the confirmation; the form's toast never shows).
 */
async function resolveRequest(page: Page, outcome: RegExp, outcomeLabel: string, note: string): Promise<void> {
  const resolve = page.getByTestId("resolve-help-request");
  await waitForHydration(resolve);
  await chooseOption(page, "What happened", outcome, resolve);
  await resolve.getByLabel("What you did").fill(note);
  await resolve.getByRole("button", { name: "Resolve" }).click();
  await expect(page.getByTestId("resolve-help-request")).toHaveCount(0);
  const card = page.getByRole("region", { name: "Resolved" });
  await expect(card).toContainText(outcomeLabel);
  await expect(card).toContainText(note);
}

test.describe("urgent help requests", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(!hasCredentials("ops") || !hasCredentials("candidate"), `${missingCredentials("ops")} / ${missingCredentials("candidate")}`);
  test.use({ viewport: DESKTOP });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    testStart = new Date(Date.now() - 1_000);
    worker = await seedDepartedWorker();
    candidateUserId = await userIdByEmail(credentials("candidate")!.email);
  });

  test.afterAll(async () => {
    await cleanupHelpRequests(worker, candidateUserId, testStart);
  });

  test("a worker abroad asks for help from the private check-in link", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    await openCheckin(page);
    const section = helpSection(page);

    await test.step("the red button opens the form and the help numbers with official links", async () => {
      await expect(section).not.toHaveAttribute("open");
      await expect(section.locator("summary")).toHaveText("I need help");
      await section.locator("summary").click();
      await expect(section).toHaveAttribute("open", "");
      const numbers = section.getByTestId("help-numbers");
      await expect(numbers.getByRole("heading", { name: "Help numbers" })).toBeVisible();
      await expect(numbers.getByRole("link", { name: /1800 11 3090/ })).toHaveAttribute("href", "tel:1800113090");
      await expect(numbers.getByRole("link", { name: /\+91 11 2688 5021/ })).toHaveAttribute("href", "tel:+911126885021");
      await expect(numbers.getByRole("link", { name: /^madad\.gov\.in/ })).toHaveAttribute("href", "https://madad.gov.in");
      await expect(numbers.getByText(/^Indian embassy and consulate in /)).toBeVisible();
      await expect(numbers.getByRole("link", { name: /^Embassy of India/ }).first()).toHaveAttribute("href", /^https:\/\//);
      await expect(numbers.getByTestId("whatsapp-button")).toHaveAttribute("href", /wa\.me/);
    });

    await test.step("one tap on the problem, a message and the number on file (shown only as its last 4 digits)", async () => {
      const form = section.getByTestId("help-form");
      await expect(form.getByText(`Leave it empty and we will call your number ending in ${worker!.phone.slice(-4)}.`)).toBeVisible();
      await expect(form.getByText(worker!.phone)).toHaveCount(0);
      checkinRequestCode = await sendHelp(form, section, "My salary is not paid", async (f) => {
        await f.getByLabel("What happened? (optional)").fill(MESSAGE);
      });
      await expect(section.getByTestId("help-sent-code")).toHaveText(`Your reference is ${checkinRequestCode}. We will call you on your number ending in ${worker!.phone.slice(-4)}.`);
      await expect(section.getByTestId("help-sent").getByTestId("whatsapp-button")).toHaveAttribute("href", new RegExp(encodeURIComponent(checkinRequestCode)));
      await expectNoA11yViolations(page);
      await expectNoHorizontalScroll(page);
    });

    await test.step("pressing again with another problem adds to the same request", async () => {
      await section.getByRole("button", { name: "Add more or change the problem" }).click();
      const code = await sendHelp(section.getByTestId("help-form"), section, "I am not safe");
      expect(code).toBe(checkinRequestCode);
      await expect(section.getByTestId("help-sent-code")).toHaveText(`We added this to your request ${checkinRequestCode}. Our team can see it.`);
    });

    await test.step("back on the link, the section is open and shows the waiting request", async () => {
      await page.reload();
      await expect(section).toHaveAttribute("open", "");
      const open = section.getByTestId("help-open-request");
      await expect(open).toContainText(`Your request ${checkinRequestCode} is open`);
      await expect(open).toContainText("Our team has been told.");
    });

    await test.step("the business inbox gets the urgent email with the number to call, without the message", async () => {
      const email = await latestOutboxMessage(await businessInboxEmail(), { channel: "email", subjectIncludes: `Urgent help request ${checkinRequestCode}`, since: testStart, timeoutMs: 60_000 });
      expect(email.subject).toContain(worker!.name);
      expect(email.bodyText).toContain(`Reference: ${checkinRequestCode}`);
      expect(email.bodyText).toMatch(/Call: \+/);
      expect(email.bodyText).not.toContain(MESSAGE);
    });
    expect(serverErrors()).toEqual([]);
  });

  test("people without candidates.manage cannot open the queue", async ({ browser, baseURL }) => {
    test.skip(!hasCredentials("content"), missingCredentials("content"));
    test.setTimeout(240_000);
    test.skip(!checkinRequestCode, "Needs the request raised by the first test");
    const id = await helpRequestIdByCode(checkinRequestCode);

    /** A real 403 (the check runs before the loading skeleton streams) with the friendly access page and no data. */
    const expectRefused = async (page: Page, path: string) => {
      expect((await page.goto(path))?.status(), path).toBe(403);
      await expect(page.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
      await expect(page.getByText(checkinRequestCode)).toHaveCount(0);
    };

    await test.step("a Content Manager sees no banner or menu item and is refused the queue", async () => {
      const content = await pageAs(browser, baseURL, "content", "/admin");
      await expect(content.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(content.getByTestId("help-requests-alert")).toHaveCount(0);
      await expect(content.getByRole("link", { name: "Help requests" })).toHaveCount(0);
      await expectRefused(content, "/admin/help-requests");
      await expectRefused(content, `/admin/help-requests/${id}`);
      await content.context().close();
    });

    await test.step("a People Portal user is refused the request", async () => {
      const candidate = await pageAs(browser, baseURL, "candidate", "/talent");
      await expectRefused(candidate, `/admin/help-requests/${id}`);
      await candidate.context().close();
    });
  });

  test("operations staff take, note and resolve the request", async ({ page }) => {
    test.setTimeout(360_000);
    test.skip(!checkinRequestCode, "Needs the request raised by the first test");
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "ops", "/admin");

    await test.step("the Command Centre banner leads to the Waiting tab", async () => {
      const alert = page.getByTestId("help-requests-alert");
      await expect(alert).toContainText(/\d+ urgent help requests? (is|are) waiting/);
      await alert.getByRole("link", { name: "Open help requests" }).click();
      await page.waitForURL(/\/admin\/help-requests$/, { timeout: 90_000 });
      await expect(page.getByRole("heading", { level: 1, name: "Help requests" })).toBeVisible();
    });

    const row = page.getByTestId("help-request-row").filter({ hasText: checkinRequestCode });
    await test.step("the row shows the worker, the latest problem, the presses and the latest check-in", async () => {
      await expect(page.getByRole("link", { name: /^Waiting/ })).toHaveAttribute("aria-current", "page");
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(`${worker!.name} · Welder`);
      await expect(row).toContainText("Not safe");
      await expect(row).toContainText("Pressed 2 times");
      await expect(row).toContainText("Check-in link");
      await expect(row).toContainText("United Arab Emirates");
      if (worker!.employerName) await expect(row).toContainText(worker!.employerName);
      await expect(row).toContainText("Nobody has taken it yet");
      await expect(row).toContainText("Day 7 check-in:");
      await expectNoA11yViolations(page, STAFF_SCAN);
    });

    await test.step("the detail page shows how to reach the worker", async () => {
      await row.getByRole("link", { name: `Open ${checkinRequestCode}` }).click();
      await page.waitForURL(/\/admin\/help-requests\/[0-9a-f-]{36}$/, { timeout: 90_000 });
      await expect(page.getByRole("heading", { level: 1, name: `Not safe: ${worker!.name}` })).toBeVisible();
      await expect(page.getByTestId("help-call")).toHaveAttribute("href", `tel:${worker!.phone}`);
      await expect(page.getByRole("link", { name: new RegExp(`^WhatsApp \\${worker!.phone}`) })).toHaveAttribute("href", /wa\.me/);
      // The worker left the number empty: WhatsApp and the CV number are the number to call.
      await expect(page.getByRole("region", { name: "Contact the worker" }).getByText("Same number", { exact: true })).toHaveCount(2);
      await expect(page.getByTestId("help-message")).toHaveText(MESSAGE);
      await expect(page.getByText("Day 7 check-in:").first()).toBeVisible();
      await expect(page.getByRole("heading", { name: "Help numbers" })).toBeVisible();
      await expect(page.getByRole("link", { name: /1800 11 3090/ })).toHaveAttribute("href", "tel:1800113090");
    });

    await test.step("Take it moves it to In progress with the ops user as assignee", async () => {
      const take = page.getByTestId("take-help-request");
      await waitForHydration(take);
      await take.click();
      await expect(page.getByText("You are working on this request. Contact the worker now.")).toBeVisible();
      await expect(page.getByText("You are working on this request.", { exact: true })).toBeVisible();
      await expect(page.getByText(/^Taken by .+/)).toBeVisible();
      await expect(page.getByText("In progress", { exact: true }).first()).toBeVisible();
    });

    await test.step("a staff note goes on the timeline", async () => {
      const noteForm = page.getByTestId("help-note-form");
      await waitForHydration(noteForm);
      await noteForm.getByLabel("Note").fill("Called the worker");
      await noteForm.getByRole("button", { name: "Add note" }).click();
      await expect(page.getByText("Note added.")).toBeVisible();
      await expect(page.getByRole("list", { name: "Help request timeline" })).toContainText("Called the worker");
    });

    await test.step("resolving needs an outcome and what was done", async () => {
      await resolveRequest(page, /^Helped$/, "Helped", "Spoke to the worker and the employer; salary paid.");
      await expect(page.getByText("Resolved", { exact: true }).first()).toBeVisible();
      const timeline = page.getByRole("list", { name: "Help request timeline" });
      await expect(timeline).toContainText("Request sent from the Check-in link");
      await expect(timeline).toContainText("Worker pressed again: Not safe (was Salary not paid)");
      await expect(timeline).toContainText(/took it/);
      await expect(timeline).toContainText("Called the worker");
      await expect(timeline).toContainText("Resolved: Helped");
      // Toasts fade out and axe measured one mid-fade (contrast): scan once they are gone (hovering pauses them).
      await page.mouse.move(0, 0);
      await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
      await expectNoA11yViolations(page, STAFF_SCAN);
      await expectNoHorizontalScroll(page);
    });
    expect(serverErrors()).toEqual([]);
  });

  test("after it is resolved the check-in link shows the closed button again", async ({ page }) => {
    test.setTimeout(180_000);
    await openCheckin(page);
    const section = helpSection(page);
    await expect(section.locator("summary")).toHaveText("I need help");
    await expect(section).not.toHaveAttribute("open");
    await expect(section.getByTestId("help-open-request")).toHaveCount(0);
  });

  test("a People Portal user asks for help and staff see it", async ({ page, browser, baseURL }) => {
    test.setTimeout(360_000);
    const serverErrors = watchServerErrors(page);
    await signInAs(page, "candidate", "/talent");
    let portalCode = "";

    await test.step("Urgent help in the menu opens the form", async () => {
      await page.getByRole("link", { name: "Urgent help" }).first().click();
      await page.waitForURL(/\/talent\/need-help$/, { timeout: 90_000 });
      await expect(page.getByRole("heading", { level: 1, name: "I need help" })).toBeVisible();
      await expect(page.getByText("In danger right now?")).toBeVisible();
      await expect(page.getByTestId("help-numbers").getByRole("link", { name: /1800 11 3090/ })).toBeVisible();
      await expectNoA11yViolations(page);
    });

    await test.step("the user sends a request with a local number", async () => {
      const form = page.getByTestId("help-form");
      portalCode = await sendHelp(form, page.locator("main"), "Something else", async (f) => {
        await f.getByLabel(/^Number to call you now/).fill("+971501234567");
      });
      await page.reload();
      await expect(page.getByTestId("help-open-request")).toContainText(`Your request ${portalCode} is open`);
      await expectNoA11yViolations(page);
      await expectNoHorizontalScroll(page);
      await page.goto("/talent");
      await expect(page.getByTestId("urgent-help-card")).toContainText(`Your request ${portalCode} is open.`);
    });

    await test.step("staff see it as a People Portal request and resolve it", async () => {
      const ops = await pageAs(browser, baseURL, "ops", "/admin/help-requests?status=open");
      const row = ops.getByTestId("help-request-row").filter({ hasText: portalCode });
      await expect(row).toContainText("People Portal");
      await expect(row).toContainText("Something else");
      await row.getByRole("link", { name: `Open ${portalCode}` }).click();
      await ops.waitForURL(/\/admin\/help-requests\/[0-9a-f-]{36}$/, { timeout: 90_000 });
      await expect(ops.getByTestId("help-call")).toHaveAttribute("href", "tel:+971501234567");
      await resolveRequest(ops, /^No help needed$/, "No help needed", "E2E check, no help was needed.");
      await ops.context().close();
    });

    await test.step("the page follows the saved language (Telugu)", async () => {
      await page.context().addCookies([{ name: "vsg_locale", value: "te", url: page.url() }]);
      await page.goto("/talent/need-help");
      await expect(page.getByRole("heading", { level: 1, name: "నాకు సహాయం కావాలి" })).toBeVisible();
      await expect(page.getByTestId("help-open-request")).toHaveCount(0);
    });
    expect(serverErrors()).toEqual([]);
  });

  test("switching the feature off hides the button for workers but not the queue for staff", async ({ page, browser, baseURL }) => {
    test.skip(!hasCredentials("admin"), missingCredentials("admin"));
    test.setTimeout(420_000);
    const serverErrors = watchServerErrors(page);

    // An open request, so the banner has something to show while the switch is off.
    const workerContext = await browser.newContext({ baseURL, viewport: DESKTOP });
    const workerPage = await workerContext.newPage();
    await openCheckin(workerPage);
    await helpSection(workerPage).locator("summary").click();
    const openCode = await sendHelp(helpSection(workerPage).getByTestId("help-form"), helpSection(workerPage), "My passport was taken");

    await signInAs(page, "admin", "/admin/settings/modules");
    const toggle = page.getByTestId("toggle-ops.help_requests");
    const setSwitch = async (on: boolean) => {
      await page.goto("/admin/settings/modules");
      await expect(toggle).toHaveAttribute("aria-label", /^Urgent help button for workers abroad/);
      if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
        await waitForHydration(toggle);
        await toggle.click();
        await expect(page.getByText(new RegExp(`^Urgent help button for workers abroad .* switched ${on ? "on" : "off"}$`))).toBeVisible();
      }
      await page.reload();
      await expect(toggle).toHaveAttribute("aria-checked", String(on));
    };

    const candidate = await pageAs(browser, baseURL, "candidate", "/talent");
    try {
      await setSwitch(false);

      await workerPage.reload();
      await expect(workerPage.getByRole("heading", { level: 1, name: `Hello ${worker!.firstName}` })).toBeVisible();
      await expect(helpSection(workerPage)).toHaveCount(0);

      // The People Portal's loading boundary streams first, so "not found" is the portal's not-found view (as for
      // unknown ids), not a 404 status.
      await candidate.goto("/talent/need-help");
      await expect(candidate.getByTestId("talent-not-found")).toBeVisible();
      await expect(candidate.getByTestId("help-form")).toHaveCount(0);
      await candidate.goto("/talent");
      await expect(candidate.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(candidate.getByRole("link", { name: "Urgent help" })).toHaveCount(0);
      await expect(candidate.getByTestId("urgent-help-card")).toHaveCount(0);

      await page.goto("/admin");
      await expect(page.getByTestId("help-requests-alert")).toBeVisible();
      await page.goto("/admin/help-requests?status=open");
      await expect(page.getByTestId("feature-off-notice")).toContainText("Urgent help button for workers abroad");
      await expect(page.getByTestId("help-request-row").filter({ hasText: openCode })).toHaveCount(1);
    } finally {
      await setSwitch(true);
    }

    await workerPage.reload();
    await expect(helpSection(workerPage)).toBeVisible();
    await candidate.goto("/talent");
    await expect(candidate.getByRole("link", { name: "Urgent help" }).first()).toBeVisible();
    await candidate.context().close();
    await workerContext.close();
    expect(serverErrors()).toEqual([]);
  });
});

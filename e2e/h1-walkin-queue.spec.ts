import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { dismissConsentBanner, signInAs, watchServerErrors } from "./admin-ops-helpers";
import { indianMobile, switchFeature } from "./d2-family-contacts-helpers";
import { bookingStatus, cleanupQueueData, removeLeftoverQueues, seedQueueData, type QueueSeed } from "./h1-walkin-queue-helpers";
import { expectNoA11yViolations, hasCredentials, missingCredentials, signIn, type A11yOptions, type Role } from "./support";
import { waitForAnimations } from "./talent-helpers";

/**
 * Token queue for interview and trade test days (ops.walkin_queue, ops.walkin_queue_self_service), desktop only:
 * - From the booking date's page staff start a queue (date and place filled in), add counters, give a token from a
 *   booking (the booking becomes Attended) and to a walk-in at the desk (a booking is made too).
 * - The waiting-room screen shows numbers and counters only (never names or phone numbers) and follows the desk:
 *   Call next, Served, Did not come, Back to waiting (to the end of the queue).
 * - The door QR in Telugu gives a token on the person's phone; the desk sees it with a masked mobile and turns it into
 *   a booking.
 * - A new screen link stops the old one at once; closing the day gives the end-of-day counts and the screen, door and
 *   ticket pages say the queue is closed.
 * - Guests are sent to sign in and staff without recruitment.assessments are refused; switched off, the menu item,
 *   the pages and the links are gone.
 * Test data: an interview slot today with two bookings, made in the LOCAL database and deleted at the end with the
 * queue and the bookings the desk made. The tests run in order in one worker (the switch test must not overlap).
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const QUEUES = "/admin/queue";
/** The screen polls every 5 s; leave room for a slow first compile of the API route. */
const POLL_WAIT = 45_000;

let seed: QueueSeed | null = null;
/** The desk page path of the queue the main test starts (/admin/queue/<id>), for the switch test. */
let deskPath: string | null = null;
/** The screen link path in force when the day was closed. */
let displayPath: string | null = null;

/**
 * Command Centre pages are scanned inside <main>: the shared top bar's notification bell (badge "9+" for the busy ops
 * account) fails axe's label-content-name-mismatch, which is not this feature's markup.
 */
const ADMIN_MAIN: A11yOptions = { include: ["main#main-content"] };

/** Axe on a settled page: toasts gone (they fade in and out over the content) and entrance animations finished. */
async function expectAccessible(page: Page, opts: A11yOptions = {}): Promise<void> {
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
  await waitForAnimations(page);
  await expectNoA11yViolations(page, opts);
}

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

/** A guest page in its own browser context (no cookies), at the desktop size. */
async function guestPage(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  return context.newPage();
}

const menuLink = (page: Page): Locator => page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Token queue", exact: true });
const counterCard = (page: Page, name: string): Locator => page.getByTestId("counter-card").and(page.locator(`[data-counter="${name}"]`));
const tokenRow = (page: Page, list: string, n: number): Locator => page.getByTestId(list).getByTestId("token-row").and(page.locator(`[data-number="${n}"]`));
/** The path (and query) of an absolute link shown in a read-only box: the app's own origin may differ from the test server. */
const pathOf = async (box: Locator): Promise<string> => {
  const url = new URL(await box.inputValue());
  return `${url.pathname}${url.search}`;
};

/** Confirm an AlertDialog opened by a button. */
async function confirmWith(page: Page, trigger: Locator, label: string): Promise<void> {
  await trigger.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: label, exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Numbers under "Next" on the screen, in order. */
async function nextNumbers(display: Page): Promise<string[]> {
  const list = display.getByTestId("next-numbers");
  if (!(await list.isVisible())) return [];
  return (await list.getByRole("listitem").allInnerTexts()).map((t) => t.trim());
}

/** Waiting-list numbers on the desk, in queue order. */
async function waitingNumbers(page: Page): Promise<string[]> {
  const list = page.getByTestId("waiting-list");
  if (!(await list.isVisible())) return [];
  return list.getByTestId("token-row").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-number") ?? ""));
}

test.describe("token queue", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(!hasCredentials("ops") || !hasCredentials("content") || !hasCredentials("candidate"), ["ops", "content", "candidate"].map((r) => missingCredentials(r as Role)).join(" / "));
  test.use({ viewport: DESKTOP, actionTimeout: 60_000 });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    await switchFeature("ops.walkin_queue", true);
    await switchFeature("ops.walkin_queue_self_service", true);
    await removeLeftoverQueues();
    seed = await seedQueueData();
  });

  test.afterAll(async () => {
    await switchFeature("ops.walkin_queue", true);
    await switchFeature("ops.walkin_queue_self_service", true);
    await cleanupQueueData(seed);
  });

  test("guests are sent to sign in, staff without the assessments permission and workers are refused, made-up links are not found", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const guest = await guestPage(browser, baseURL);
    await guest.goto(QUEUES);
    await expect(guest).toHaveURL(/\/sign-in\?/);
    expect(new URL(guest.url()).searchParams.get("returnTo")).toBe(QUEUES);
    expect((await guest.goto("/queue-display/not-a-real-link"))?.status()).toBe(404);
    expect((await guest.goto("/queue/not-a-real-link"))?.status()).toBe(404);
    expect((await guest.goto("/queue/ticket/not-a-real-link"))?.status()).toBe(404);
    expect((await guest.request.get("/api/v1/queue/display/not-a-real-link")).status()).toBe(404);
    expect((await guest.request.get("/api/v1/queue/ticket/not-a-real-link")).status()).toBe(404);
    await guest.context().close();

    // The content manager is staff but has no recruitment.assessments.
    const content = await pageAs(browser, baseURL, "content", "/admin");
    await expect(menuLink(content)).toHaveCount(0);
    expect((await content.goto(QUEUES))?.status()).toBe(403);
    await expect(content.getByRole("heading", { level: 1, name: "Token queue" })).toHaveCount(0);
    expect((await content.goto(`${QUEUES}/new`))?.status()).toBe(403);
    await content.context().close();

    const worker = await (await browser.newContext({ baseURL, viewport: DESKTOP })).newPage();
    await signIn(worker, "candidate");
    expect((await worker.goto(QUEUES))?.status()).toBe(403);
    await worker.context().close();
  });

  test("a whole day: start from the booking date, give tokens, call to counters, door QR in Telugu, new screen link, close the day", async ({ browser, baseURL }) => {
    test.setTimeout(900_000);
    const s = seed!;
    const desk = await pageAs(browser, baseURL, "ops", QUEUES);
    const errors = watchServerErrors(desk);
    const walkinName = `Lakshmi Walkin ${s.tag}`;
    const walkinPhone = indianMobile();
    const doorName = "Ramu";
    const doorPhone = indianMobile();

    await test.step("the menu item and the list page", async () => {
      await expect(desk.getByRole("heading", { level: 1, name: "Token queue" })).toBeVisible();
      await expect(menuLink(desk)).toHaveCount(1);
    });

    await test.step("start the queue from the booking date's page, date and place filled in", async () => {
      await desk.goto(`/admin/bookings/${s.slot.id}`);
      const start = desk.getByTestId("slot-queue-link");
      await expect(start).toHaveText(/Start token queue/);
      await start.click();
      await expect(desk).toHaveURL(new RegExp(`/admin/queue/new\\?slot=${s.slot.id}`));
      const form = desk.getByTestId("queue-new-form");
      await expect(form.getByLabel("Date")).toHaveValue(s.today);
      await expect(form.getByLabel("Place")).toHaveValue(s.slot.venue);
      await form.getByLabel(/Heading on the screen/).fill(`Interview day ${s.tag}`);
      await form.getByTestId("queue-counters").fill("Desk 1\nRoom A");
      await form.getByRole("button", { name: "Start the queue" }).click();
      await expect(desk).toHaveURL(/\/admin\/queue\/[0-9a-f-]{36}$/, { timeout: 60_000 });
      deskPath = new URL(desk.url()).pathname;
      await expect(desk.getByRole("heading", { level: 1, name: `Interview day ${s.tag}` })).toBeVisible();
      await expect(counterCard(desk, "Desk 1")).toBeVisible();
      await expect(counterCard(desk, "Room A")).toBeVisible();
    });

    await test.step("token 1 from booking 1: the booking becomes Attended", async () => {
      await desk.getByTestId("give-tab-booking").click();
      const form = desk.getByTestId("give-from-booking");
      await form.getByLabel("Booking").click();
      await desk.locator("[cmdk-input]").last().fill(s.booking1.code);
      await desk.getByRole("option", { name: new RegExp(s.booking1.name) }).first().click();
      await form.getByRole("button", { name: "Give token" }).click();
      await expect(tokenRow(desk, "waiting-list", 1)).toContainText(s.booking1.name.split(" ")[0]!);
      await expect(tokenRow(desk, "waiting-list", 1)).toContainText(s.booking1.code);
      await expect.poll(() => bookingStatus(s.booking1.id)).toBe("attended");
    });

    await test.step("token 2 to a walk-in at the desk: a booking is made too", async () => {
      await desk.getByTestId("give-tab-walkin").click();
      const form = desk.getByTestId("give-walkin");
      await form.getByLabel("Name").fill(walkinName);
      await form.getByLabel("Mobile / WhatsApp number").fill(walkinPhone);
      await expect(form.getByLabel("Trade")).toHaveValue(s.slot.trade);
      await form.getByRole("checkbox").check();
      await form.getByRole("button", { name: "Book and give token" }).click();
      await expect(tokenRow(desk, "waiting-list", 2)).toBeVisible({ timeout: 60_000 });
      await expect(tokenRow(desk, "waiting-list", 2)).toContainText(/VSG-BKG-/);
      expect(await waitingNumbers(desk)).toEqual(["1", "2"]);
    });

    await test.step("the booking date's page: booking 1 Attended, the walk-in booked, the link opens this queue", async () => {
      await desk.goto(`/admin/bookings/${s.slot.id}`);
      const row1 = desk.getByRole("row").filter({ hasText: s.booking1.name });
      await expect(row1).toContainText("Attended");
      await expect(desk.getByRole("row").filter({ hasText: walkinName })).toBeVisible();
      await expect(desk.getByTestId("slot-queue-link")).toHaveText(/^\s*Token queue\s*$/);
      await desk.getByTestId("slot-queue-link").click();
      await expect(desk).toHaveURL(new RegExp(`${deskPath}$`));
      await expectAccessible(desk, ADMIN_MAIN);
    });

    const displayLinkBox = desk.getByTestId("display-url");
    const firstDisplay = await pathOf(displayLinkBox);
    expect(firstDisplay).toMatch(/^\/queue-display\//);
    const screen = await guestPage(browser, baseURL);

    await test.step("the screen shows the next numbers, never names or phone numbers", async () => {
      expect((await screen.goto(firstDisplay))?.status()).toBe(200);
      await dismissConsentBanner(screen);
      await screen.getByTestId("start-display").click();
      await expect(screen.getByTestId("start-display")).toHaveCount(0);
      await expect.poll(() => nextNumbers(screen)).toEqual(["1", "2"]);
      await expect(screen.getByRole("heading", { level: 1, name: `Interview day ${s.tag}` })).toBeVisible();
      const text = await screen.locator("body").innerText();
      for (const secret of [s.booking1.name, "Ravi", "Lakshmi", s.booking1.code, s.booking1.phone.slice(-6), walkinPhone.slice(-6)]) expect(text, secret).not.toContain(secret);
      await expectAccessible(screen);
    });

    await test.step("Call next to Room A: 1 under Now serving; Served", async () => {
      await counterCard(desk, "Room A").getByTestId("call-next").click();
      await expect(counterCard(desk, "Room A").getByTestId("counter-current")).toHaveText("1");
      const serving = screen.getByTestId("serving-row");
      await expect(serving).toHaveCount(1, { timeout: POLL_WAIT });
      await expect(serving).toContainText("1");
      await expect(serving).toContainText("Room A");
      await expect.poll(() => nextNumbers(screen), { timeout: POLL_WAIT }).toEqual(["2"]);
      await expect(screen.getByTestId("display-announcement")).toContainText("Token 1, go to Room A");

      await counterCard(desk, "Room A").getByTestId("token-served").click();
      await expect(counterCard(desk, "Room A").getByTestId("call-next")).toBeVisible();
      await expect(screen.getByTestId("serving-row")).toHaveCount(0, { timeout: POLL_WAIT });
    });

    await test.step("Call next to Desk 1: 2; Did not come sets it aside", async () => {
      await counterCard(desk, "Desk 1").getByTestId("call-next").click();
      await expect(counterCard(desk, "Desk 1").getByTestId("counter-current")).toHaveText("2");
      await expect(screen.getByTestId("serving-row")).toContainText("Desk 1", { timeout: POLL_WAIT });
      await counterCard(desk, "Desk 1").getByTestId("token-no_show").click();
      await expect(tokenRow(desk, "set-aside-list", 2)).toHaveAttribute("data-status", "no_show");
      await expect(desk.getByTestId("waiting-list")).toHaveCount(0);
    });

    let ticketPath = "";
    const phone = await guestPage(browser, baseURL);

    await test.step("door QR on: a person takes token 3 in Telugu", async () => {
      const toggle = desk.getByTestId("door-toggle");
      await expect(toggle).toHaveText(/Turn door QR on/);
      await toggle.click();
      await expect(desk.getByTestId("door-panel")).toHaveAttribute("data-door", "open");
      const doorPath = await pathOf(desk.getByTestId("door-url"));
      expect(doorPath).toMatch(/^\/queue\//);

      expect((await phone.goto(`${doorPath}?lang=te`))?.status()).toBe(200);
      await dismissConsentBanner(phone);
      await expect(phone.getByRole("heading", { level: 1, name: "టోకెన్ తీసుకోండి" })).toBeVisible();
      await expect(phone.locator("[lang=te]").first()).toBeVisible();
      await expectAccessible(phone);
      const form = phone.getByTestId("door-form");
      await form.getByLabel("మొదటి పేరు").fill(doorName);
      await form.getByLabel("మొబైల్ నంబర్").fill(doorPhone);
      await form.getByRole("checkbox").check();
      await form.getByTestId("door-submit").click();
      await expect(phone).toHaveURL(/\/queue\/ticket\/[^?]+\?lang=te$/, { timeout: 60_000 });
      ticketPath = new URL(phone.url()).pathname;
      await expect(phone.getByTestId("ticket-number")).toHaveText("3");
      await expect(phone.getByText("టోకెన్ నంబర్")).toBeVisible();
      await expect(phone.getByRole("heading", { level: 1, name: `నమస్తే ${doorName}` })).toBeVisible();
      await expect(phone.getByTestId("ticket-status")).toHaveText("తర్వాత మీ వంతు. దయచేసి డెస్క్ దగ్గర ఉండండి.");
      await expectAccessible(phone);
    });

    await test.step("the desk sees the door walk-in with a masked mobile; Back to waiting puts 2 after 3", async () => {
      await desk.reload();
      const row3 = tokenRow(desk, "waiting-list", 3);
      await expect(row3).toContainText(doorName);
      await expect(row3).toContainText("Door QR");
      await expect(row3).toContainText(`${doorPhone.slice(0, 3)} ******${doorPhone.slice(-4)}`);
      await expect(row3).not.toContainText(doorPhone);

      await tokenRow(desk, "set-aside-list", 2).getByTestId("row-back_to_waiting").click();
      await expect.poll(() => waitingNumbers(desk)).toEqual(["3", "2"]);
      await expect.poll(() => nextNumbers(screen), { timeout: POLL_WAIT }).toEqual(["3", "2"]);
      const text = await screen.locator("body").innerText();
      expect(text).not.toContain(doorName);
      expect(text).not.toContain(doorPhone.slice(-6));
    });

    await test.step("Make booking turns the door walk-in into a booking", async () => {
      const row3 = tokenRow(desk, "waiting-list", 3);
      await row3.getByTestId("link-door-token").click();
      const dialog = desk.getByRole("dialog", { name: "Make a booking for token 3" });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByLabel("Trade")).toHaveValue(s.slot.trade);
      await dialog.getByRole("button", { name: "Make booking" }).click();
      await expect(dialog).toBeHidden({ timeout: 60_000 });
      await expect(row3).toContainText(/VSG-BKG-/);
      await expect(row3.getByTestId("link-door-token")).toHaveCount(0);
      await expect(row3).not.toContainText("******");
      await expectAccessible(desk, ADMIN_MAIN);
    });

    let secondDisplay = "";
    await test.step("a new screen link stops the open screen and the old link; the new one works", async () => {
      await confirmWith(desk, desk.getByTestId("display-new-link"), "New link");
      await expect.poll(() => pathOf(displayLinkBox)).not.toBe(firstDisplay);
      secondDisplay = await pathOf(displayLinkBox);
      await expect(screen.getByTestId("display-stopped")).toBeVisible({ timeout: POLL_WAIT });
      await expect(screen.getByTestId("display-stopped")).toContainText("This screen link was stopped.");
      expect((await screen.goto(firstDisplay))?.status()).toBe(404);
      expect((await screen.goto(secondDisplay))?.status()).toBe(200);
      await expect.poll(() => nextNumbers(screen)).toEqual(["3", "2"]);
      displayPath = secondDisplay;
    });

    await test.step("close the day: end-of-day counts; screen, door and ticket say closed", async () => {
      const doorPath = await pathOf(desk.getByTestId("door-url"));
      await confirmWith(desk, desk.getByTestId("close-day"), "Close the day");
      const summary = desk.getByTestId("day-summary");
      await expect(desk.getByText("Closed for the day", { exact: true })).toBeVisible();
      await expect(desk.getByTestId("close-day")).toHaveCount(0);
      const stats = summary.locator('[data-slot="stat-card"]');
      await expect(stats.filter({ hasText: "Tokens given" })).toHaveText(/^\s*Tokens given\s*3\s*$/);
      await expect(stats.filter({ hasText: "Served" })).toHaveText(/^\s*Served\s*1\s*$/);
      await expect(stats.filter({ hasText: "Did not come" })).toHaveText(/^\s*Did not come\s*0\s*$/);
      await expect(summary).toContainText(/Given from a booking\s*1(?!\d)/);
      await expect(summary).toContainText(/Walk-ins at the desk\s*1(?!\d)/);
      await expect(summary).toContainText(/Taken with the door QR\s*1(?!\d)/);
      await expect(summary).toContainText(/Not seen\s*2(?!\d)/);
      await expect(desk.getByTestId("display-url")).toHaveCount(0);

      await expect(screen.getByTestId("display-closed")).toBeVisible({ timeout: POLL_WAIT });
      expect((await phone.goto(`${doorPath}?lang=te`))?.status()).toBe(200);
      await expect(phone.getByTestId("door-closed")).toBeVisible();
      await expect(phone.getByTestId("door-form")).toHaveCount(0);
      expect((await phone.goto(`${ticketPath}?lang=en`))?.status()).toBe(200);
      await expect(phone.getByTestId("ticket")).toHaveAttribute("data-status", "not_seen");
      await expect(phone.getByTestId("ticket-status")).toHaveText("The queue closed for today. Please contact the office.");
    });

    await test.step("the list shows the closed queue with its counts", async () => {
      await desk.goto(QUEUES);
      const row = desk.getByRole("row").filter({ hasText: s.slot.venue });
      await expect(row).toContainText("Closed");
    });

    await screen.context().close();
    await phone.context().close();
    expect(errors(), "server errors").toEqual([]);
    await desk.context().close();
  });

  test("switched off: the menu item, the pages and the links are gone; on again, they are back", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    test.skip(!deskPath || !displayPath, "Needs the queue of the previous test");
    const desk = await pageAs(browser, baseURL, "ops", deskPath!);
    await expect(menuLink(desk)).toHaveCount(1);
    try {
      await switchFeature("ops.walkin_queue", false);
      expect((await desk.goto(QUEUES))?.status()).toBe(404);
      expect((await desk.goto(deskPath!))?.status()).toBe(404);
      expect((await desk.goto(displayPath!))?.status()).toBe(404);
      expect((await desk.request.get(displayPath!.replace("/queue-display/", "/api/v1/queue/display/"))).status()).toBe(404);
      await desk.goto("/admin");
      await expect(desk.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(menuLink(desk)).toHaveCount(0);
      await desk.goto(`/admin/bookings/${seed!.slot.id}`);
      await expect(desk.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(desk.getByTestId("slot-queue-link")).toHaveCount(0);
    } finally {
      await switchFeature("ops.walkin_queue", true);
    }
    expect((await desk.goto(deskPath!))?.status()).toBe(200);
    await expect(menuLink(desk)).toHaveCount(1);
    await desk.context().close();
  });
});

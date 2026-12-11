import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { signInAs, watchServerErrors } from "./admin-ops-helpers";
import { query, switchFeature } from "./d2-family-contacts-helpers";
import { addDays, cleanupOfficeCalendarData, overdueTaskCount, seedOfficeCalendarData, type CalendarSeed } from "./g4-office-calendar-helpers";
import { credentials, expectNoA11yViolations, hasCredentials, missingCredentials, signIn, type Role } from "./support";
import { waitForAnimations, waitForHydration } from "./talent-helpers";

/**
 * Office calendar (ops.office_calendar, ops.office_calendar_feed), desktop only:
 * - The admin's month view puts every seeded date (trade test day, passport expiry, contract end, lead follow-up,
 *   own tasks, draft event) in its day cell with its kind in words, counts the overdue task under "Still open from
 *   earlier", and an item opens its own page.
 * - The kind filter hides and brings back a kind (kept in the URL); the week and agenda views and Previous, Today and
 *   Next work.
 * - Each person sees only the dates their role can open: the content manager events and own tasks, finance only
 *   follow-ups and tasks, operations everything but events and other people's tasks.
 * - The calendar link: made with chosen kinds, read as an .ics file with reference codes only (never names, phone
 *   numbers or task titles), changed without a new URL, replaced (the old URL stops) and stopped; an admin with
 *   users.security stops another person's link and that person sees who stopped it.
 * - Switched off, the pages, the feed, the menu item, the header button and the guide section are gone; switched on
 *   again, the link works again. Guests are sent to sign-in and a worker account is refused.
 * Test data: one row per source, made straight in the LOCAL database and deleted at the end (with the calendar links
 * of the staff accounts used). The tests run in order in one worker: the switch test must not overlap the others.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const CALENDAR = "/admin/calendar";
const LINK = "/admin/calendar/link";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const parts = (iso: string) => {
  const d = new Date(`${iso}T00:00:00.000Z`);
  return { weekday: WEEKDAYS[d.getUTCDay()]!, day: d.getUTCDate(), month: MONTHS[d.getUTCMonth()]!, year: d.getUTCFullYear() };
};
/** "December 2026" (the month view's range title). */
const monthTitle = (iso: string): string => `${parts(iso).month} ${parts(iso).year}`;
/** "Friday 11 December 2026" (an agenda day heading). */
const dayHeading = (iso: string): string => {
  const p = parts(iso);
  return `${p.weekday} ${p.day} ${p.month} ${p.year}`;
};
const firstOfMonth = (iso: string, shift: number): string => {
  const d = new Date(`${iso.slice(0, 7)}-01T00:00:00.000Z`);
  d.setUTCMonth(d.getUTCMonth() + shift);
  return d.toISOString().slice(0, 10);
};

/** The kind said before each item's title (screen readers) and its data-type. */
const KIND_WORDS = { trade_test: "Trade test", passport: "Passport expiry", contract_end: "Contract end", follow_up: "Follow-up", event: "Event" } as const;
type Kind = keyof typeof KIND_WORDS;
type Expected = { title: string; date: string; type: Kind };

/** Kinds offered by the filter and the link form, in display order. */
const ALL_KINDS = ["Interviews", "Trade tests", "Training", "Travel", "Requirements", "Contract ends", "Passport expiries", "Help requests", "Follow-ups and tasks", "Events"];
const ADMIN_LINK_KINDS = ALL_KINDS.filter((k) => k !== "Help requests");
const OPS_LINK_KINDS = ADMIN_LINK_KINDS.filter((k) => k !== "Events");

let seed: CalendarSeed | null = null;
/** The email of a seeded account (the describe block is skipped when one is missing). */
function emailOf(role: Role): string {
  const found = credentials(role);
  if (!found) throw new Error(missingCredentials(role));
  return found.email;
}

const staffEmails = (): string[] => (["admin", "ops", "content", "finance"] as const).map((role) => emailOf(role));

/** A signed-in page in its own browser context (separate cookies), at the desktop size. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

/**
 * Axe on a settled page (toasts gone, entrance animations finished), inside <main>: the shared top bar (the
 * notification bell with its unread count) is not this feature's markup.
 */
async function expectAccessible(page: Page): Promise<void> {
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
  await waitForAnimations(page);
  await expectNoA11yViolations(page, { include: ["main#main-content"] });
}

const items = (scope: Page | Locator, title: string): Locator => scope.getByTestId("calendar-item").filter({ hasText: title });
const dayBox = (page: Page, date: string): Locator => page.getByTestId(`calendar-day-${date}`);
const agendaUrl = (date: string): string => `${CALENDAR}?view=agenda&date=${date}`;
const menuLink = (page: Page): Locator => page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Office calendar", exact: true });
const filterKinds = (page: Page): Locator => page.getByTestId("calendar-type-filter").getByRole("button");

/** The item is in its day box, says its kind in words and carries the kind. */
async function expectItemInDay(page: Page, item: Expected): Promise<void> {
  const link = items(dayBox(page, item.date), item.title);
  await expect(link, item.title).toHaveCount(1);
  await expect(link).toHaveAttribute("data-type", item.type);
  await expect(link).toContainText(`${KIND_WORDS[item.type]}:`);
}

/**
 * Month view: each item in its day cell. A busy day (other rows of the shared database) shows three items and
 * "+N more"; the agenda for that day, which the cell links to, lists every item.
 */
async function expectInMonth(page: Page, list: readonly Expected[], shownMonth: string): Promise<void> {
  const crowded: Expected[] = [];
  for (const item of list) {
    if (item.date.slice(0, 7) !== shownMonth) continue;
    const cell = dayBox(page, item.date);
    await expect(cell).toBeVisible();
    if ((await items(cell, item.title).count()) === 1) await expectItemInDay(page, item);
    else {
      await expect(cell.getByRole("link", { name: /^\+\d+ more on / })).toBeVisible();
      crowded.push(item);
    }
  }
  for (const item of crowded) {
    await page.goto(`${CALENDAR}?view=agenda&date=${item.date}`);
    await expectItemInDay(page, item);
  }
}

/** The calendar file with folded lines joined again (RFC 5545 folds at 75 octets). */
async function readFeed(page: Page, path: string): Promise<{ status: number; body: string; headers: Record<string, string> }> {
  const response = await page.request.get(path);
  return { status: response.status(), body: (await response.text()).replace(/\r\n[ \t]/g, ""), headers: response.headers() };
}

async function feedPath(page: Page): Promise<string> {
  const input = page.getByTestId("feed-url");
  await expect(input).toHaveValue(/\/api\/v1\/calendar\/[^/]+\.ics$/);
  return new URL(await input.inputValue()).pathname;
}

/** Press a confirmed button and its confirm button in the dialog, then wait for the toast. */
async function confirmAction(page: Page, trigger: Locator, confirmLabel: string, toast: string | RegExp): Promise<void> {
  await trigger.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: confirmLabel, exact: true }).click();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: toast })).toBeVisible();
  await expect(dialog).toBeHidden();
}

async function displayName(email: string): Promise<string> {
  const [row] = await query<{ name: string }>("select display_name as name from users where lower(email) = lower($1)", [email]);
  return row!.name;
}

test.describe("office calendar", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.skip(
    !hasCredentials("admin") || !hasCredentials("ops") || !hasCredentials("content") || !hasCredentials("finance") || !hasCredentials("candidate"),
    ["admin", "ops", "content", "finance", "candidate"].map((r) => missingCredentials(r as Role)).join(" / "),
  );
  test.use({ viewport: DESKTOP, actionTimeout: 60_000 });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    await switchFeature("ops.office_calendar", true);
    await switchFeature("ops.office_calendar_feed", true);
    await cleanupOfficeCalendarData(null, staffEmails());
    seed = await seedOfficeCalendarData({ admin: emailOf("admin"), content: emailOf("content") });
  });

  test.afterAll(async () => {
    await switchFeature("ops.office_calendar", true);
    await switchFeature("ops.office_calendar_feed", true);
    await cleanupOfficeCalendarData(seed, staffEmails());
  });

  /** Every seeded date the admin sees, with its kind. */
  const adminItems = (): Expected[] => {
    const s = seed!;
    return [
      { title: s.slot.title, date: s.slot.date, type: "trade_test" },
      { title: s.passportCv.title, date: s.passportCv.date, type: "passport" },
      { title: s.abroadCv.title, date: s.abroadCv.date, type: "contract_end" },
      { title: s.lead.title, date: s.lead.date, type: "follow_up" },
      { title: s.adminTask.title, date: s.adminTask.date, type: "follow_up" },
      { title: s.adminOverdueTask.title, date: s.adminOverdueTask.date, type: "follow_up" },
      { title: s.event.title, date: s.event.date, type: "event" },
    ];
  };

  test("the admin's month view shows every date in its day, the overdue task, and items open their page", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    const s = seed!;
    await signInAs(page, "admin", CALENDAR);

    await test.step("heading, menu item and month title", async () => {
      await expect(page.getByRole("heading", { level: 1, name: "Office calendar" })).toBeVisible();
      await expect(menuLink(page)).toHaveAttribute("aria-current", "page");
      await expect(page.locator("#calendar-range-title")).toHaveText(monthTitle(s.today));
      await expect(page.getByTestId("calendar-month")).toBeVisible();
      await expectAccessible(page);
    });

    await test.step("still open from earlier: the overdue task count links to My tasks", async () => {
      const overdue = await overdueTaskCount(emailOf("admin"));
      expect(overdue).toBeGreaterThanOrEqual(1);
      const link = page.getByTestId("calendar-still-open").getByRole("link", { name: `${overdue} overdue task${overdue === 1 ? "" : "s"}`, exact: true });
      await expect(link).toHaveAttribute("href", "/admin/tasks?view=overdue");
    });

    await test.step("each seeded date is in its day cell", async () => {
      const list = adminItems();
      for (const month of [...new Set(list.map((i) => i.date.slice(0, 7)))]) {
        if (month !== s.today.slice(0, 7)) await page.goto(`${CALENDAR}?date=${month}-01`);
        else await page.goto(CALENDAR);
        await expectInMonth(page, list, month);
      }
    });

    await test.step("an item opens its page; Back returns to the calendar", async () => {
      await page.goto(agendaUrl(s.today));
      await items(page, s.slot.title).click();
      await expect(page).toHaveURL(new RegExp(`/admin/bookings/${s.slot.id}$`));
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/\/admin\/calendar\?view=agenda/);
      await expect(items(page, s.slot.title)).toBeVisible();
    });

    expect(serverErrors()).toEqual([]);
  });

  test("the kind filter, the week and agenda views and Previous, Today and Next", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    const s = seed!;
    await signInAs(page, "admin", agendaUrl(s.today));

    await test.step("hide trade tests, then show all", async () => {
      const filter = page.getByTestId("calendar-type-filter");
      await expect(filterKinds(page)).toHaveText(ALL_KINDS);
      await expect(items(page, s.slot.title)).toHaveCount(1);
      await waitForHydration(filter.getByRole("button", { name: "Trade tests" }));
      await filter.getByRole("button", { name: "Trade tests" }).click();
      await expect(page).toHaveURL(/[?&]types=/);
      const types = new URL(page.url()).searchParams.get("types") ?? "";
      expect(types.split(",")).not.toContain("trade_test");
      expect(types.split(",")).toContain("passport");
      await expect(items(page, s.slot.title)).toHaveCount(0);
      await expect(items(page, s.passportCv.title)).toHaveCount(1);
      await expect(filter.getByRole("button", { name: "Trade tests" })).toHaveAttribute("aria-pressed", "false");

      await page.getByTestId("calendar-show-all").click();
      await expect(page).not.toHaveURL(/types=/);
      await expect(items(page, s.slot.title)).toHaveCount(1);
      await expect(page.getByTestId("calendar-show-all")).toHaveCount(0);
    });

    await test.step("week view: the slot at 10:00 am on its day", async () => {
      await page.goto(`${CALENDAR}?view=week&date=${s.slot.date}`);
      await expect(page.getByTestId("calendar-week")).toBeVisible();
      const slot = items(dayBox(page, s.slot.date), s.slot.title);
      await expect(slot).toHaveCount(1);
      await expect(slot).toContainText("10:00 am");
      await expect(page.getByRole("link", { name: "Week", exact: true })).toHaveAttribute("aria-current", "page");
      await expectAccessible(page);
    });

    await test.step("agenda view: items under their day headings in date order", async () => {
      await page.goto(agendaUrl(addDays(s.today, -1)));
      await expect(page.getByTestId("calendar-agenda")).toBeVisible();
      const dates = await page.getByTestId("calendar-agenda").locator("section[data-date]").evaluateAll((els) => els.map((el) => el.getAttribute("data-date") ?? ""));
      expect(dates.length).toBeGreaterThan(0);
      expect(dates).toEqual([...new Set(dates)].sort());
      for (const item of adminItems()) {
        await expectItemInDay(page, item);
        await expect(dayBox(page, item.date).getByRole("heading", { level: 3 })).toContainText(dayHeading(item.date));
      }
      await expectAccessible(page);
    });

    await test.step("Next, Previous and Today", async () => {
      await page.goto(CALENDAR);
      const title = page.locator("#calendar-range-title");
      await expect(title).toHaveText(monthTitle(s.today));
      await page.getByTestId("calendar-next").click();
      await expect(page).toHaveURL(new RegExp(`date=${firstOfMonth(s.today, 1)}`));
      await expect(title).toHaveText(monthTitle(firstOfMonth(s.today, 1)));
      await page.getByTestId("calendar-prev").click();
      await expect(title).toHaveText(monthTitle(s.today));
      await page.getByTestId("calendar-prev").click();
      await expect(page).toHaveURL(new RegExp(`date=${firstOfMonth(s.today, -1)}`));
      await expect(title).toHaveText(monthTitle(firstOfMonth(s.today, -1)));
      await page.getByTestId("calendar-today").click();
      await expect(page).toHaveURL(/\/admin\/calendar$/);
      await expect(title).toHaveText(monthTitle(s.today));
    });

    expect(serverErrors()).toEqual([]);
  });

  test("each person sees only the dates their role can open", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const s = seed!;
    const from = agendaUrl(addDays(s.today, -1));

    await test.step("content manager: the draft event and their own task only", async () => {
      const page = await pageAs(browser, baseURL, "content", from);
      const serverErrors = watchServerErrors(page);
      await expect(page.getByTestId("calendar-agenda")).toBeVisible();
      await expect(filterKinds(page)).toHaveText(["Follow-ups and tasks", "Events"]);
      await expectItemInDay(page, { title: s.event.title, date: s.event.date, type: "event" });
      await expect(items(page, s.event.title)).toContainText("Draft");
      await expectItemInDay(page, { title: s.contentTask.title, date: s.contentTask.date, type: "follow_up" });
      for (const hidden of [s.slot.title, s.passportCv.name, s.abroadCv.name, s.lead.name, s.adminTask.title, s.adminOverdueTask.title]) {
        await expect(page.getByText(hidden), hidden).toHaveCount(0);
      }
      expect(serverErrors()).toEqual([]);
      await page.context().close();
    });

    await test.step("finance: only follow-ups and tasks", async () => {
      const page = await pageAs(browser, baseURL, "finance", from);
      await expect(page.getByRole("heading", { level: 1, name: "Office calendar" })).toBeVisible();
      await expect(filterKinds(page)).toHaveText(["Follow-ups and tasks"]);
      for (const hidden of [s.slot.title, s.passportCv.name, s.abroadCv.name, s.lead.name, s.event.title, s.adminTask.title, s.contentTask.title]) {
        await expect(page.getByText(hidden), hidden).toHaveCount(0);
      }
      await page.context().close();
    });

    await test.step("operations: slot, passport, contract end and lead, not the event or the admin's tasks", async () => {
      const page = await pageAs(browser, baseURL, "ops", from);
      await expect(page.getByTestId("calendar-agenda")).toBeVisible();
      await expect(filterKinds(page)).toHaveText(ALL_KINDS.filter((k) => k !== "Events"));
      for (const item of adminItems().filter((i) => i.type !== "event" && i.title !== s.adminTask.title && i.title !== s.adminOverdueTask.title)) {
        await expectItemInDay(page, item);
      }
      for (const hidden of [s.event.title, s.adminTask.title, s.adminOverdueTask.title, s.contentTask.title]) {
        await expect(page.getByText(hidden), hidden).toHaveCount(0);
      }
      await page.context().close();
    });
  });

  test("calendar link: make it, read the file, change the kinds, replace it and stop it", async ({ page }) => {
    test.setTimeout(300_000);
    const serverErrors = watchServerErrors(page);
    const s = seed!;
    await signInAs(page, "admin", LINK);
    const panel = page.getByTestId("feed-link-panel");
    const form = page.getByTestId("feed-types-form");

    await test.step("no link yet: every allowed kind is ticked, help requests are not offered", async () => {
      await expect(page.getByRole("heading", { level: 1, name: "Calendar link" })).toBeVisible();
      await expect(panel).toHaveAttribute("data-state", "none");
      await expect(form.getByRole("checkbox")).toHaveCount(ADMIN_LINK_KINDS.length);
      for (const kind of ADMIN_LINK_KINDS) await expect(form.getByRole("checkbox", { name: kind, exact: true })).toBeChecked();
      await expect(form.getByRole("checkbox", { name: "Help requests" })).toHaveCount(0);
      await expect(page.getByTestId("feed-links-admin")).toBeVisible();
      await expectAccessible(page);
    });

    let first = "";
    await test.step("make a link without events: codes only in the file", async () => {
      await waitForHydration(form.getByRole("checkbox", { name: "Events", exact: true }));
      await form.getByRole("checkbox", { name: "Events", exact: true }).click();
      await expect(form.getByRole("checkbox", { name: "Events", exact: true })).not.toBeChecked();
      await form.getByRole("button", { name: "Make my link" }).click();
      await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Calendar link saved" })).toBeVisible();
      await expect(panel).toHaveAttribute("data-state", "active");
      await expect(page.getByRole("button", { name: "Copy calendar link" })).toBeVisible();
      first = await feedPath(page);

      const feed = await readFeed(page, first);
      expect(feed.status).toBe(200);
      expect(feed.headers["content-type"]).toContain("text/calendar");
      expect(feed.headers["cache-control"]).toBe("private, no-store");
      expect(feed.headers["x-robots-tag"]).toBe("noindex");
      expect(feed.body).toContain("BEGIN:VCALENDAR");
      expect(feed.body).toContain(`UID:booking_slot-${s.slot.id}@venkatsaiglobal`);
      expect(feed.body).toContain(`SUMMARY:Passport expires: CV ${s.passportCv.code}`);
      expect(feed.body).toContain(`SUMMARY:Contract ends: CV ${s.abroadCv.code}`);
      expect(feed.body).toContain(`SUMMARY:Follow up lead ${s.lead.code}`);
      for (const secret of [s.passportCv.name, s.abroadCv.name, s.lead.name, s.passportCv.phone.slice(3), s.abroadCv.phone.slice(3), s.adminTask.title, s.event.title]) {
        expect(feed.body, `the file must not hold "${secret}"`).not.toContain(secret);
      }
    });

    await test.step("tick events and save: the same link, now with the draft event", async () => {
      await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
      const events = form.getByRole("checkbox", { name: "Events", exact: true });
      await expect(events).not.toBeChecked();
      await events.click();
      await form.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Calendar link saved" })).toBeVisible();
      await expect(form.getByRole("checkbox", { name: "Events", exact: true })).toBeChecked();
      expect(await feedPath(page)).toBe(first);
      const feed = await readFeed(page, first);
      expect(feed.status).toBe(200);
      expect(feed.body).toContain(`SUMMARY:${s.event.title} (draft)`);
    });

    let second = "";
    await test.step("New link: the old link stops, the new one works", async () => {
      await confirmAction(page, page.getByTestId("feed-new"), "New link", /New link made/);
      await expect.poll(() => feedPath(page)).not.toBe(first);
      second = await feedPath(page);
      expect((await readFeed(page, first)).status).toBe(404);
      expect((await readFeed(page, second)).status).toBe(200);
    });

    await test.step("no kind ticked: the form says so and the link keeps working", async () => {
      await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
      for (const kind of ADMIN_LINK_KINDS) await form.getByRole("checkbox", { name: kind, exact: true }).click();
      await expect(form.getByRole("checkbox", { checked: true })).toHaveCount(0);
      await form.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.locator("#feed-types-error")).toHaveText("Choose at least one kind of date");
      expect(await feedPath(page)).toBe(second);
      expect((await readFeed(page, second)).status).toBe(200);
    });

    await test.step("Stop link: the link stops and the page says so", async () => {
      await confirmAction(page, page.getByTestId("feed-stop"), "Stop link", "Calendar link stopped");
      await expect(panel).toHaveAttribute("data-state", "stopped");
      // The form starts again from the saved kinds, without the earlier error.
      await expect(page.locator("#feed-types-error")).toHaveCount(0);
      await expect(form.getByRole("checkbox", { checked: true })).toHaveCount(ADMIN_LINK_KINDS.length);
      await expect(page.getByTestId("feed-stopped")).toContainText("Your link was stopped on");
      await expect(page.getByTestId("feed-url")).toHaveCount(0);
      expect((await readFeed(page, second)).status).toBe(404);
      await expect(form.getByRole("button", { name: "Make my link" })).toBeVisible();
    });

    expect(serverErrors()).toEqual([]);
  });

  test("an admin with Security stops another staff member's link", async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const opsName = await displayName(emailOf("ops"));
    const adminName = await displayName(emailOf("admin"));
    const ops = await pageAs(browser, baseURL, "ops", LINK);
    const opsErrors = watchServerErrors(ops);

    let path = "";
    await test.step("operations makes a link and has no list of everyone's links", async () => {
      const form = ops.getByTestId("feed-types-form");
      await expect(ops.getByTestId("feed-link-panel")).toHaveAttribute("data-state", "none");
      await expect(form.getByRole("checkbox")).toHaveCount(OPS_LINK_KINDS.length);
      for (const kind of OPS_LINK_KINDS) await expect(form.getByRole("checkbox", { name: kind, exact: true })).toBeChecked();
      await expect(ops.getByTestId("feed-links-admin")).toHaveCount(0);
      await expect(ops.getByText("Calendar links in use")).toHaveCount(0);
      await waitForHydration(form.getByRole("button", { name: "Make my link" }));
      await form.getByRole("button", { name: "Make my link" }).click();
      await expect(ops.getByTestId("feed-link-panel")).toHaveAttribute("data-state", "active");
      path = await feedPath(ops);
      const feed = await readFeed(ops, path);
      expect(feed.status).toBe(200);
      expect(feed.body).toContain(`UID:booking_slot-${seed!.slot.id}@venkatsaiglobal`);
      expect(feed.body).not.toContain(seed!.event.title);
    });

    await test.step("the admin stops it from the list", async () => {
      const admin = await pageAs(browser, baseURL, "admin", LINK);
      const row = admin.getByTestId("feed-admin-row").filter({ hasText: opsName });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(`${OPS_LINK_KINDS.length} kinds`);
      await confirmAction(admin, row.getByTestId("feed-admin-stop"), "Stop", "Link stopped");
      await expect(row).toHaveCount(0);
      await admin.context().close();
    });

    await test.step("the link stops and its owner sees who stopped it", async () => {
      expect((await readFeed(ops, path)).status).toBe(404);
      await ops.reload();
      await expect(ops.getByTestId("feed-link-panel")).toHaveAttribute("data-state", "stopped");
      await expect(ops.getByTestId("feed-stopped")).toContainText(`by ${adminName}`);
    });

    expect(opsErrors()).toEqual([]);
    await ops.context().close();
  });

  test("switched off, the pages, the link, the menu item and the guide section are gone", async ({ page }) => {
    test.setTimeout(360_000);
    await signInAs(page, "admin", LINK);
    const form = page.getByTestId("feed-types-form");
    await waitForHydration(form.getByRole("button", { name: "Make my link" }));
    await form.getByRole("button", { name: "Make my link" }).click();
    await expect(page.getByTestId("feed-link-panel")).toHaveAttribute("data-state", "active");
    const path = await feedPath(page);
    expect((await readFeed(page, path)).status).toBe(200);

    await page.goto(CALENDAR);
    await expect(page.getByRole("link", { name: "Calendar link", exact: true })).toHaveCount(1);
    await page.goto("/admin/help");
    await expect(page.locator("section#office-calendar")).toHaveCount(1);
    await expect(menuLink(page)).toHaveCount(1);

    try {
      await test.step("calendar links off", async () => {
        await switchFeature("ops.office_calendar_feed", false);
        expect((await page.goto(LINK))?.status()).toBe(404);
        expect((await readFeed(page, path)).status).toBe(404);
        await page.goto(CALENDAR);
        await expect(page.getByRole("heading", { level: 1, name: "Office calendar" })).toBeVisible();
        await expect(page.getByRole("link", { name: "Calendar link", exact: true })).toHaveCount(0);
        await switchFeature("ops.office_calendar_feed", true);
      });

      await test.step("office calendar off", async () => {
        await switchFeature("ops.office_calendar", false);
        expect((await page.goto(CALENDAR))?.status()).toBe(404);
        expect((await page.goto(LINK))?.status()).toBe(404);
        expect((await readFeed(page, path)).status).toBe(404);
        await page.goto("/admin/help");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("section#office-calendar")).toHaveCount(0);
        await expect(menuLink(page)).toHaveCount(0);
      });
    } finally {
      await switchFeature("ops.office_calendar", true);
      await switchFeature("ops.office_calendar_feed", true);
    }

    await test.step("on again: the same link works again", async () => {
      expect((await readFeed(page, path)).status).toBe(200);
      await page.goto(CALENDAR);
      await expect(page.getByRole("heading", { level: 1, name: "Office calendar" })).toBeVisible();
      await expect(menuLink(page)).toHaveCount(1);
    });
  });

  test("guests are sent to sign in, a worker account is refused and a made-up link is not found", async ({ browser, baseURL }) => {
    test.setTimeout(180_000);
    const guest = await (await browser.newContext({ baseURL, viewport: DESKTOP })).newPage();
    await guest.goto(CALENDAR);
    await expect(guest).toHaveURL(/\/sign-in\?/);
    expect(new URL(guest.url()).searchParams.get("returnTo")).toBe(CALENDAR);
    expect((await readFeed(guest, "/api/v1/calendar/not-a-real-link.ics")).status).toBe(404);
    await guest.context().close();

    const worker = await (await browser.newContext({ baseURL, viewport: DESKTOP })).newPage();
    await signIn(worker, "candidate");
    expect((await worker.goto(CALENDAR))?.status()).toBe(403);
    await expect(worker.getByRole("heading", { level: 1, name: "Office calendar" })).toHaveCount(0);
    expect((await worker.goto(LINK))?.status()).toBe(403);
    await worker.context().close();
  });
});

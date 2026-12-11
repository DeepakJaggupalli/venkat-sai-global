import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { chooseOption, openDialog, signInAs, watchServerErrors } from "./admin-ops-helpers";
import { switchFeature } from "./d2-family-contacts-helpers";
import {
  addDays,
  cleanupTasksData,
  OFFICE_TIME_ZONE,
  officeDateTime,
  officeInstant,
  officeToday,
  seedTasksData,
  taskById,
  tasksOn,
  tasksTitled,
  type TasksSeed,
} from "./i5-staff-tasks-helpers";
import { credentials, expectNoA11yViolations, hasCredentials, missingCredentials, type A11yOptions, type Role } from "./support";
import { waitForAnimations } from "./talent-helpers";

/**
 * Staff tasks and follow-ups (ops.staff_tasks), desktop only:
 * - A Super Admin adds a one-click follow-up on a CV page (due tomorrow at the morning hour) and finds it under Upcoming,
 *   linked back to the CV; makes a weekly task on a requirement with "More options" (due yesterday, so overdue), marks it
 *   done and gets the next one a week on; snoozes a task from Today for an hour (the detail panel counts the snooze) and
 *   is told that a picked time in the past is not allowed.
 * - The help request and trade test day pages show the card; the organisation page lists the task made on its
 *   requirement (the organisation is worked out by the server) and links to every task on the organisation.
 * - A Content Manager (no CV permission, no team view) has no Team tab, falls back to Today for ?view=team, and cannot
 *   see the admin's CV follow-up in any list or by its id. Finance (can open organisations, not requirements) sees the
 *   admin's task on the organisation read-only and not the one on its requirement. An Operations Manager (tasks.team)
 *   sees the Team view with the workload strip and the assignee filter, and reassigns a colleague's task.
 * - Switched off, the record cards, Snooze and Repeat are gone while New task keeps working. The switch is always put
 *   back.
 * Test data: an employer with a requirement, a CV with a help request, a trade test day and two staff tasks, made in the
 * LOCAL database and deleted at the end with every task the run made. The tests run in order in one worker.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const FLAG = "ops.staff_tasks";
const TASKS = "/admin/tasks";
const HOUR_MS = 3_600_000;
/**
 * Axe scans inside <main>: the shared top bar's notification bell (badge "9+" on busy accounts) fails axe's
 * label-content-name-mismatch, which is not this feature's markup.
 */
const ADMIN_MAIN: A11yOptions = { include: ["main#main-content"] };

let seed: TasksSeed | null = null;

const s = (): TasksSeed => {
  if (!seed) throw new Error("The staff tasks test data was not seeded.");
  return seed;
};
const weeklyTitle = (): string => `E2E Weekly call to the employer ${s().tag} (test)`;
const cvPath = (): string => `/admin/cv-submissions/${s().cv.id}`;
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const morning = (): string => `${String(s().morningHour).padStart(2, "0")}:00`;

/** A signed-in page in its own browser context (separate cookies), at the desktop size and in the office time zone. */
async function pageAs(browser: Browser, baseURL: string | undefined, role: Role, returnTo: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP, timezoneId: OFFICE_TIME_ZONE });
  const page = await context.newPage();
  await signInAs(page, role, returnTo);
  return page;
}

async function expectToast(page: Page, text: string | RegExp): Promise<void> {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
}

/** Axe on a settled page: toasts gone (they fade in and out over the content) and entrance animations finished. */
async function expectAccessible(page: Page, opts: A11yOptions): Promise<void> {
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 20_000 });
  await waitForAnimations(page);
  await expectNoA11yViolations(page, opts);
}

const card = (page: Page): Locator => page.getByRole("region", { name: "Tasks and follow-ups" });
const cardItem = (page: Page, title: string): Locator => card(page).getByRole("listitem").filter({ hasText: title });
const views = (page: Page): Locator => page.getByRole("navigation", { name: "Task views" });
const viewTab = (page: Page, label: string): Locator => views(page).getByRole("link", { name: new RegExp(`^${escape(label)}`) });
const detail = (page: Page): Locator => page.locator("section#task-detail");
/** One fact ("Assigned to", "Repeats"…) of the task detail panel. */
const fact = (panel: Locator, label: string): Locator => panel.locator('[data-slot="key-value-list"] > div').filter({ has: panel.page().locator("dt", { hasText: label }) });
const tableRow = (page: Page, caption: string, title: string): Locator => page.getByRole("table", { name: caption }).getByRole("row").filter({ hasText: title });

/** A task list view, ready once its tab is marked as the current one. */
async function openView(page: Page, view: string, label: string): Promise<void> {
  await page.goto(view === "today" ? TASKS : `${TASKS}?view=${view}`);
  await expect(page.getByRole("heading", { level: 1, name: "My tasks" })).toBeVisible();
  await expect(viewTab(page, label)).toHaveAttribute("aria-current", "page");
}

async function openRecord(page: Page, path: string): Promise<void> {
  const response = await page.goto(path);
  expect(response?.status(), path).toBeLessThan(400);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

test.describe("staff tasks and follow-ups", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  const roles: Role[] = ["admin", "ops", "finance", "content"];
  test.skip(!roles.every((r) => hasCredentials(r)), roles.map((r) => missingCredentials(r)).join(" / "));
  test.use({ viewport: DESKTOP, timezoneId: OFFICE_TIME_ZONE, actionTimeout: 60_000, navigationTimeout: 180_000 });
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    await switchFeature(FLAG, true);
    seed = await seedTasksData({ admin: credentials("admin")!.email, ops: credentials("ops")!.email, content: credentials("content")!.email });
  });

  test.afterAll(async () => {
    await switchFeature(FLAG, true);
    await cleanupTasksData(seed);
  });

  test("a one-click follow-up on a CV page is due tomorrow morning, listed on the card and under Upcoming", async ({ browser, baseURL }) => {
    test.setTimeout(420_000);
    const page = await pageAs(browser, baseURL, "admin", cvPath());
    const errors = watchServerErrors(page);
    await openRecord(page, cvPath());
    await expect(card(page).getByText("No open tasks on this record.")).toBeVisible();
    await expect(card(page).getByRole("group", { name: "Remind me to follow up:" }).getByRole("button")).toHaveText(["Tomorrow", "In 3 days", "Next week"]);

    await card(page).getByRole("button", { name: "Tomorrow", exact: true }).click();
    const due = officeInstant(addDays(officeToday(), 1), morning());
    await expectToast(page, `Follow-up added for ${officeDateTime(due)}`);
    const title = `Follow up: CV ${s().cv.code}`;
    const item = cardItem(page, title);
    await expect(item.getByRole("link", { name: title })).toBeVisible();
    await expect(item.locator("time")).toHaveAttribute("datetime", due.toISOString());
    await expect(item).toContainText(`For ${s().admin.name}`);
    await expect(card(page).getByRole("link", { name: "See all" })).toHaveAttribute("href", `${TASKS}?view=record&type=cv_submission&id=${s().cv.id}`);

    const [row] = await tasksOn("cv_submission", s().cv.id);
    expect(row).toMatchObject({ title, status: "todo", recurrence: "none", assigned_to_user_id: s().admin.id, created_by_user_id: s().admin.id, organization_id: null });
    expect(row!.due_at?.toISOString()).toBe(due.toISOString());
    await expectAccessible(page, { include: ["section#record-tasks"] });

    // My tasks > Upcoming lists it with a link to the CV.
    await openView(page, "upcoming", "Upcoming");
    const listed = tableRow(page, "Tasks: Upcoming", title);
    await expect(listed.locator("time")).toHaveAttribute("datetime", due.toISOString());
    await listed.getByRole("link", { name: `CV ${s().cv.code}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${escape(cvPath())}$`));
    await expect(cardItem(page, title)).toBeVisible();
    expect(errors(), "server errors").toEqual([]);
    await page.context().close();
  });

  test("a weekly task made on a requirement with More options is overdue; marking it done makes the next one", async ({ browser, baseURL }) => {
    test.setTimeout(420_000);
    const title = weeklyTitle();
    const requirementPath = `/admin/requirements/${s().requirement.id}`;
    const page = await pageAs(browser, baseURL, "admin", requirementPath);
    const errors = watchServerErrors(page);
    await openRecord(page, requirementPath);

    await openDialog(page, card(page).getByRole("button", { name: "More options" }));
    const dialog = page.getByRole("dialog", { name: "New task on this record" });
    const form = dialog.getByTestId("record-task-form");
    await form.getByLabel("Task").fill(title);
    const yesterday = addDays(officeToday(), -1);
    await form.getByLabel("Due").fill(`${yesterday}T10:00`);
    await chooseOption(page, "Repeat", "Every week", form);
    await expect(form.getByRole("combobox", { name: "Assign to" })).toContainText(s().admin.name);
    await form.getByRole("button", { name: "Create task" }).click();
    await expectToast(page, "Task created");
    await expect(dialog).toBeHidden();

    const item = cardItem(page, title);
    await expect(item.getByText("Overdue", { exact: true })).toBeVisible();
    await expect(item.getByText("Every week", { exact: true })).toBeVisible();
    const firstDue = officeInstant(yesterday, "10:00");
    const [first] = await tasksTitled(title);
    expect(first).toMatchObject({ status: "todo", recurrence: "weekly", related_type: "requirement", related_id: s().requirement.id, organization_id: s().org.id, assigned_to_user_id: s().admin.id });
    expect(first!.due_at?.toISOString()).toBe(firstDue.toISOString());

    // Overdue (the "Overdue" badge is text, not only colour) > Mark done: the next task is due a week after the first.
    await openView(page, "overdue", "Overdue");
    const overdueRow = tableRow(page, "Tasks: Overdue", title);
    await expect(overdueRow.getByText("Overdue", { exact: true })).toBeVisible();
    await overdueRow.getByRole("button", { name: /^Mark done/ }).click();
    const nextDue = officeInstant(addDays(yesterday, 7), "10:00");
    await expectToast(page, `Task completed. The next one is due ${officeDateTime(nextDue)}`);

    await expect.poll(async () => (await tasksTitled(title)).length).toBe(2);
    const [done, next] = await tasksTitled(title);
    expect(done).toMatchObject({ id: first!.id, status: "done", completed_by_user_id: s().admin.id });
    expect(next).toMatchObject({ status: "todo", recurrence: "weekly", repeated_from_task_id: first!.id, related_type: "requirement", related_id: s().requirement.id, organization_id: s().org.id, assigned_to_user_id: s().admin.id });
    expect(next!.due_at?.toISOString()).toBe(nextDue.toISOString());

    await openView(page, "upcoming", "Upcoming");
    const upcomingRow = tableRow(page, "Tasks: Upcoming", title);
    await expect(upcomingRow).toHaveCount(1);
    await expect(upcomingRow.locator("time")).toHaveAttribute("datetime", nextDue.toISOString());
    await expect(upcomingRow.getByText("Every week", { exact: true })).toBeVisible();
    await expect(upcomingRow.getByRole("link", { name: `Requirement ${s().requirement.code}`, exact: true })).toHaveAttribute("href", `/admin/requirements/${s().requirement.id}`);

    await openView(page, "done", "Done");
    const doneRow = tableRow(page, "Tasks: Done", title);
    await expect(doneRow).toHaveCount(1);
    await expect(doneRow.getByText("Done", { exact: true })).toBeVisible();
    expect(errors(), "server errors").toEqual([]);
    await page.context().close();
  });

  test("snoozing a task from Today moves it an hour on and the detail panel counts it; a past time is refused", async ({ browser, baseURL }) => {
    test.setTimeout(420_000);
    const { id, title, dueAt } = s().adminTask;
    const page = await pageAs(browser, baseURL, "admin", TASKS);
    const errors = watchServerErrors(page);
    await openView(page, "today", "Today");
    // The old "mine" link and the overdue link of the office calendar keep working.
    await expect(page.getByTestId("new-task")).toBeVisible();
    const todayRow = tableRow(page, "Tasks: Today", title);
    await expect(todayRow.getByText("Overdue", { exact: true })).toBeVisible();

    await todayRow.getByRole("button", { name: `Snooze: ${title}` }).click();
    await expect(page.getByRole("menuitem")).toHaveCount(4);
    const clickedAt = Date.now();
    await page.getByRole("menuitem", { name: /^In 1 hour/ }).click();
    await expectToast(page, /Task snoozed until /);
    await expect.poll(async () => (await taskById(id))?.snooze_count).toBe(1);
    const snoozed = (await taskById(id))!;
    expect(snoozed.first_due_at?.toISOString()).toBe(dueAt.toISOString());
    expect(snoozed.due_at!.getTime()).toBeGreaterThanOrEqual(clickedAt + HOUR_MS - 5_000);
    expect(snoozed.due_at!.getTime()).toBeLessThanOrEqual(Date.now() + HOUR_MS + 5_000);

    await page.goto(`${TASKS}?task=${id}`);
    const panel = detail(page);
    await expect(panel.getByRole("heading", { name: title })).toBeVisible();
    await expect(panel).toContainText(`Snoozed 1 time, first due ${officeDateTime(dueAt)}`);
    await expect(panel.getByText("Snoozed 1 time", { exact: true })).toBeVisible();
    await expect(panel.locator("time").first()).toHaveAttribute("datetime", snoozed.due_at!.toISOString());
    // The person who may change the task sees the assignee once, in the picker.
    await expect(fact(panel, "Assigned to")).toHaveCount(0);
    await expect(panel.getByRole("combobox", { name: "Assigned to" })).toContainText(s().admin.name);

    // Pick a time: a time in the past is refused next to the field and nothing changes.
    await panel.getByRole("button", { name: `Snooze: ${title}` }).click();
    await page.getByRole("menuitem", { name: "Pick a time…" }).click();
    const dialog = page.getByRole("dialog", { name: "Snooze until" });
    const field = dialog.getByLabel("New due time");
    await field.fill(`${addDays(officeToday(), -1)}T10:00`);
    await dialog.getByRole("button", { name: "Snooze", exact: true }).click();
    await expect(field).toHaveAttribute("aria-invalid", "true");
    const describedBy = (await field.getAttribute("aria-describedby")) ?? "";
    const errorId = describedBy.split(" ").find((part) => part.endsWith("-error"));
    expect(errorId, "the field names its error").toBeTruthy();
    await expect(dialog.locator(`[id="${errorId}"]`)).toHaveText("Choose a time in the future, at most 90 days ahead");
    expect((await taskById(id))?.snooze_count).toBe(1);

    // A time tomorrow afternoon is accepted: the first due time stays, the count goes up.
    const picked = officeInstant(addDays(officeToday(), 1), "15:00");
    await field.fill(`${addDays(officeToday(), 1)}T15:00`);
    await dialog.getByRole("button", { name: "Snooze", exact: true }).click();
    await expectToast(page, `Task snoozed until ${officeDateTime(picked)}`);
    await expect(dialog).toBeHidden();
    await expect(panel).toContainText(`Snoozed 2 times, first due ${officeDateTime(dueAt)}`);
    const again = (await taskById(id))!;
    expect(again).toMatchObject({ snooze_count: 2 });
    expect(again.due_at?.toISOString()).toBe(picked.toISOString());
    expect(again.first_due_at?.toISOString()).toBe(dueAt.toISOString());

    await expectAccessible(page, ADMIN_MAIN);
    expect(errors(), "server errors").toEqual([]);
    await page.context().close();
  });

  test("help request and trade test day pages show the card; the organisation lists the task made on its requirement", async ({ browser, baseURL }) => {
    test.setTimeout(420_000);
    const helpPath = `/admin/help-requests/${s().helpRequest.id}`;
    const page = await pageAs(browser, baseURL, "admin", helpPath);
    const errors = watchServerErrors(page);

    await openRecord(page, helpPath);
    await card(page).getByRole("button", { name: "In 3 days", exact: true }).click();
    const due = officeInstant(addDays(officeToday(), 3), morning());
    await expectToast(page, `Follow-up added for ${officeDateTime(due)}`);
    const helpTitle = `Follow up: Help request ${s().helpRequest.code}`;
    await expect(cardItem(page, helpTitle).locator("time")).toHaveAttribute("datetime", due.toISOString());
    const [helpTask] = await tasksOn("help_request", s().helpRequest.id);
    expect(helpTask).toMatchObject({ title: helpTitle, assigned_to_user_id: s().admin.id, organization_id: null });

    await openRecord(page, `/admin/bookings/${s().slot.id}`);
    await expect(card(page).getByText("No open tasks on this record.")).toBeVisible();
    await expect(card(page).getByRole("button", { name: "Next week", exact: true })).toBeVisible();
    await expect(card(page).getByRole("button", { name: "More options" })).toBeVisible();

    // The weekly task was made on the requirement: its organisation was worked out by the server.
    await openRecord(page, `/admin/organizations/${s().org.id}`);
    const title = weeklyTitle();
    await expect(cardItem(page, title)).toHaveCount(1);
    await expect(cardItem(page, title).getByText("Every week", { exact: true })).toBeVisible();
    await card(page).getByRole("link", { name: "See all" }).click();
    await expect(page).toHaveURL(new RegExp(`view=record&type=organization&id=${s().org.id}`));
    await expect(page.getByRole("heading", { level: 2, name: `Tasks on ${s().org.name}` })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to the record" })).toHaveAttribute("href", `/admin/organizations/${s().org.id}`);
    // The finished first task and the open next one.
    await expect(page.getByRole("table", { name: `Tasks on ${s().org.name}` }).getByRole("row").filter({ hasText: title })).toHaveCount(2);
    expect(errors(), "server errors").toEqual([]);
    await page.context().close();
  });

  test("a content manager has no Team tab and cannot see the admin's CV follow-up anywhere", async ({ browser, baseURL }) => {
    test.setTimeout(420_000);
    const guestContext = await browser.newContext({ baseURL, viewport: DESKTOP, timezoneId: OFFICE_TIME_ZONE });
    const guest = await guestContext.newPage();
    await guest.goto(TASKS);
    await expect(guest).toHaveURL(/\/sign-in\?/);
    expect(new URL(guest.url()).searchParams.get("returnTo")).toBe(TASKS);
    await guestContext.close();

    const [cvTask] = await tasksOn("cv_submission", s().cv.id);
    expect(cvTask, "the CV follow-up of the first test").toBeTruthy();
    const page = await pageAs(browser, baseURL, "content", TASKS);
    const errors = watchServerErrors(page);
    await openView(page, "today", "Today");
    await expect(views(page).getByRole("link")).toHaveText([/^Today/, /^Overdue/, "Upcoming", "Done", "Created by me"]);

    // A Team link without the team permission shows Today.
    await page.goto(`${TASKS}?view=team`);
    await expect(viewTab(page, "Today")).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("team-load")).toHaveCount(0);

    // The CV follow-up is hidden: no detail panel by its id, not in any list, no record view of the CV.
    await page.goto(`${TASKS}?task=${cvTask!.id}`);
    await expect(page.getByRole("heading", { level: 1, name: "My tasks" })).toBeVisible();
    await expect(detail(page)).toHaveCount(0);
    await expect(page.getByText(cvTask!.title)).toHaveCount(0);
    for (const [view, label] of [
      ["today", "Today"],
      ["overdue", "Overdue"],
      ["upcoming", "Upcoming"],
      ["done", "Done"],
      ["created", "Created by me"],
    ] as const) {
      await openView(page, view, label);
      await expect(page.getByText(cvTask!.title), view).toHaveCount(0);
    }
    await page.goto(`${TASKS}?view=record&type=cv_submission&id=${s().cv.id}`);
    await expect(viewTab(page, "Today")).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: /^Tasks on / })).toHaveCount(0);

    // Their own task is listed.
    await openView(page, "upcoming", "Upcoming");
    await expect(tableRow(page, "Tasks: Upcoming", s().contentTask.title).locator("time")).toHaveAttribute("datetime", s().contentTask.dueAt.toISOString());

    // The CV page itself stays closed to them.
    await page.goto(cvPath());
    await expect(page.getByRole("heading", { level: 1, name: "You don't have access to this page" })).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    expect(errors(), "server errors").toEqual([]);
    await page.context().close();
  });

  test("finance sees a task on an organisation read-only, and not the tasks on its requirement", async ({ browser, baseURL }) => {
    test.setTimeout(420_000);
    const { title } = s().orgTask;
    const orgPath = `/admin/organizations/${s().org.id}`;
    const page = await pageAs(browser, baseURL, "finance", orgPath);
    const errors = watchServerErrors(page);
    await openRecord(page, orgPath);
    // Finance can open organisations, not requirements: the weekly task made on the requirement stays hidden.
    await expect(cardItem(page, title)).toBeVisible();
    await expect(cardItem(page, weeklyTitle())).toHaveCount(0);

    await card(page).getByRole("link", { name: "See all" }).click();
    await expect(page.getByRole("heading", { level: 2, name: `Tasks on ${s().org.name}` })).toBeVisible();
    const table = page.getByRole("table", { name: `Tasks on ${s().org.name}` });
    const row = table.getByRole("row").filter({ hasText: title });
    await expect(row.getByText("View only", { exact: true })).toBeVisible();
    await expect(row.getByRole("button")).toHaveCount(0);
    await expect(table.getByRole("row").filter({ hasText: weeklyTitle() })).toHaveCount(0);

    await row.getByRole("link", { name: title }).click();
    const panel = detail(page);
    await expect(panel.getByRole("heading", { name: title })).toBeVisible();
    await expect(panel).toContainText("You can see this task because you can open the record it is about.");
    await expect(panel.getByRole("button")).toHaveCount(0);
    await expect(panel.getByRole("textbox")).toHaveCount(0);
    await expect(fact(panel, "Assigned to").locator("dd")).toHaveText(s().admin.name);
    await expectAccessible(page, ADMIN_MAIN);
    expect(errors(), "server errors").toEqual([]);
    await page.context().close();
  });

  test("an operations manager sees the team's workload and reassigns a colleague's task", async ({ browser, baseURL }) => {
    test.setTimeout(420_000);
    const { id, title } = s().contentTask;
    const page = await pageAs(browser, baseURL, "ops", TASKS);
    const errors = watchServerErrors(page);
    await openView(page, "today", "Today");
    await viewTab(page, "Team").click();
    await expect(page).toHaveURL(/[?&]view=team/);
    await expect(viewTab(page, "Team")).toHaveAttribute("aria-current", "page");

    const workload = page.getByRole("region", { name: "Workload" });
    const person = workload.getByRole("link", { name: new RegExp(`^${escape(s().content.name)}`) });
    await expect(person).toContainText("open");
    await expect(page.getByRole("combobox", { name: "Assigned to" })).toBeVisible();
    await person.click();
    await expect(page).toHaveURL(new RegExp(`assignee=${s().content.id}`));
    await expect(person).toHaveAttribute("aria-current", "true");
    const row = tableRow(page, "Tasks: Team", title);
    await expect(row).toContainText(s().content.name);

    await row.getByRole("link", { name: title }).click();
    const panel = detail(page);
    await expect(panel.getByRole("heading", { name: title })).toBeVisible();
    await panel.getByRole("combobox", { name: "Assigned to" }).click();
    await page.getByRole("option", { name: new RegExp(`^${escape(s().admin.name)}`) }).click();
    await expectToast(page, "Task assigned");
    await expect.poll(async () => (await taskById(id))?.assigned_to_user_id).toBe(s().admin.id);
    await expect(panel).toContainText(s().admin.name);
    await expectAccessible(page, ADMIN_MAIN);
    expect(errors(), "server errors").toEqual([]);
    await page.context().close();
  });

  test("switched off: no cards, no Snooze or Repeat, and New task still works", async ({ browser, baseURL }) => {
    test.setTimeout(420_000);
    const [, next] = await tasksTitled(weeklyTitle());
    expect(next, "the next weekly task of the second test").toBeTruthy();
    await switchFeature(FLAG, false);
    try {
      const page = await pageAs(browser, baseURL, "admin", cvPath());
      const errors = watchServerErrors(page);
      await openRecord(page, cvPath());
      await expect(page.getByText(s().cv.code).first()).toBeVisible();
      await expect(card(page)).toHaveCount(0);
      await expect(page.locator("section#record-tasks")).toHaveCount(0);

      // The repeating task still opens, without Snooze or Repeat, and says no next task will be made.
      await page.goto(`${TASKS}?task=${next!.id}`);
      const panel = detail(page);
      await expect(panel.getByRole("heading", { name: weeklyTitle() })).toBeVisible();
      await expect(panel).toContainText("Every week (repeats are switched off, so no next task is made)");
      await expect(panel.getByRole("button", { name: /^Mark done/ })).toBeVisible();
      await expect(page.getByTestId("task-snooze")).toHaveCount(0);
      await expect(panel.getByLabel("Repeat")).toHaveCount(0);

      await openDialog(page, page.getByTestId("new-task"));
      const form = page.getByTestId("new-task-form");
      await expect(form.getByLabel("Task")).toBeVisible();
      await expect(form.getByLabel("Repeat")).toHaveCount(0);
      const title = `E2E Switched off task ${s().tag} (test)`;
      await form.getByLabel("Task").fill(title);
      await form.getByRole("button", { name: "Create task" }).click();
      await expectToast(page, "Task created");
      await expect(page.getByRole("dialog")).toBeHidden();
      await expect(tableRow(page, "Tasks: Today", title)).toBeVisible();
      await expect(page.getByTestId("task-snooze")).toHaveCount(0);
      expect(errors(), "server errors").toEqual([]);
      await page.context().close();
    } finally {
      await switchFeature(FLAG, true);
    }

    // Back on: the card is back on the CV page.
    const page = await pageAs(browser, baseURL, "admin", cvPath());
    await openRecord(page, cvPath());
    await expect(cardItem(page, `Follow up: CV ${s().cv.code}`)).toBeVisible();
    await page.context().close();
  });
});

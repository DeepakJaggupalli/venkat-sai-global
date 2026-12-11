import { readFileSync } from "node:fs";
import path from "node:path";

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";

import { chooseOption, signInAs, unique, watchServerErrors } from "./admin-ops-helpers";
import { credentials, expectNoA11yViolations, hasCredentials, missingCredentials, type Role } from "./support";
import { waitForHydration } from "./talent-helpers";

/**
 * Monthly salary check for workers abroad (ops.salary_checks), desktop only:
 * - A worker opens the private salary link in Telugu, switches to English and answers "No, not paid yet" with a
 *   note: thank-you with WhatsApp, MADAD and "I need help"; on reload the follow-up. Staff get one alert (with the
 *   "months in a row" count) without the note or the phone. The check-in page links to a waiting month only.
 * - Operations staff see the home tiles and the tab card, resolve the problem in the queue (history, watch-list
 *   link), send another worker's question on WhatsApp (logged, link in the worker's last language), record a
 *   "Paid late" from a call on the CV page (no alert) and see the By employer counts (numbers only).
 * - A People Portal worker whose verified phone matches a departed CV answers "Yes, full salary on time" on the
 *   portal home; another person's CV id is refused like a missing one.
 * - Switched off: the link is not found, the portal card, the check-in card and the home tiles are gone, the queue
 *   shows the off notice and an open item can still be resolved.
 * - Staff without candidates.manage (Content Manager) are refused the queue and the WhatsApp route.
 * Test data: an employer, four Departed CVs with answered check-ins and one waiting month each (plus an older month
 * for two of them), made straight in the LOCAL database and deleted at the end. The tests run in order in one
 * worker: the switch test must not overlap the others.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const QUEUE = "/admin/checkins/salary";
const MADAD = "https://madad.gov.in";
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

type Catalogue = Record<string, string>;
const catalogue = (locale: "en" | "te"): Catalogue => JSON.parse(readFileSync(path.resolve(__dirname, "..", "src", "i18n", "messages", locale, "worker-salary.json"), "utf8")) as Catalogue;
const en = catalogue("en");
const te = catalogue("te");
const fill = (text: string, vars: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? `{${key}}`);

// ---------------------------------------------------------------------------------------------------------------
// Months: the month before today in the office time zone (the month the daily task asks about), and the one before.
// ---------------------------------------------------------------------------------------------------------------

function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const index = y * 12 + (m - 1) + n;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-01`;
}
const todayInOffice = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const MONTH = addMonths(`${todayInOffice.slice(0, 7)}-01`, -1);
const EARLIER = addMonths(MONTH, -1);
const monthText = (month: string, locale = "en-IN", style: "long" | "short" = "long"): string =>
  new Intl.DateTimeFormat(locale, { month: style, year: "numeric", timeZone: "UTC" }).format(new Date(`${month}T00:00:00.000Z`));
const MONTH_EN = monthText(MONTH);
const MONTH_TE = monthText(MONTH, "te-IN");

// ---------------------------------------------------------------------------------------------------------------
// Local database (test data and checks). Only 127.0.0.1 / localhost are accepted.
// ---------------------------------------------------------------------------------------------------------------

function databaseUrl(): string {
  let url = process.env.E2E_DATABASE_URL;
  if (!url) {
    const line = readFileSync(path.resolve(__dirname, "..", ".env.local"), "utf8")
      .split(/\r?\n/)
      .find((l) => /^\s*DATABASE_URL\s*=/.test(l));
    url = line?.replace(/^\s*DATABASE_URL\s*=\s*/, "").trim().replace(/^(['"])(.*)\1$/, "$2");
  }
  if (!url) throw new Error("Set E2E_DATABASE_URL or DATABASE_URL in .env.local.");
  const host = new URL(url).hostname.toLowerCase();
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`Refusing to use the database on host "${host}" (local databases only).`);
  return url;
}

async function query<T extends Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const client = new Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    return (await client.query<T>(text, params)).rows;
  } finally {
    await client.end();
  }
}

type SalaryRow = {
  id: string;
  status: string;
  answer: string | null;
  source: string | null;
  locale: string | null;
  comment: string | null;
  sent_at: Date | null;
  outcome: string | null;
  staff_note: string | null;
  organization_id: string | null;
  answered_by_user_id: string | null;
};

async function salaryRow(cv: Cv, month = MONTH): Promise<SalaryRow> {
  const [row] = await query<SalaryRow>(
    "select id, status, answer, source, locale, comment, sent_at, outcome, staff_note, organization_id, answered_by_user_id from worker_salary_checks where cv_submission_id = $1 and salary_month = $2::date",
    [cv.id, month],
  );
  if (!row) throw new Error(`No salary row for ${cv.code} ${month}`);
  return row;
}

async function countByStatus(status: "open" | "waiting-unsent"): Promise<number> {
  const where = status === "open" ? "status = 'open'" : "status = 'waiting' and sent_at is null";
  const [row] = await query<{ n: number }>(`select count(*)::int as n from worker_salary_checks where ${where}`);
  return row!.n;
}

/** Alert tasks queued for a salary row: the in-app task to staff (deduplicated per row) and any inbox copy. */
async function alertTasks(rowId: string, cv: Cv): Promise<{ type: string; payload: string }[]> {
  return query<{ type: string; payload: string }>(
    "select type, payload::text as payload from background_jobs where payload->>'event' = 'salary.problem' and (dedupe_key = $1 or payload->'data'->>'code' = $2)",
    [`notify-staff:salary.problem:${rowId}`, cv.code],
  );
}

async function userByEmail(email: string): Promise<{ id: string; display_name: string; phone: string | null; phone_verified_at: Date | null }> {
  const [row] = await query<{ id: string; display_name: string; phone: string | null; phone_verified_at: Date | null }>(
    "select id, display_name, phone, phone_verified_at from users where lower(email) = lower($1)",
    [email],
  );
  if (!row) throw new Error(`No user ${email} (run npm run db:seed:e2e)`);
  return row;
}

/** Switch ops.salary_checks off, and back to what it was (a test row of its own, or the default). */
async function switchSalaryChecks(on: boolean): Promise<void> {
  if (on) {
    await query("delete from feature_flags where key = 'ops.salary_checks' and category = 'test'");
    await query("update feature_flags set enabled = true where key = 'ops.salary_checks'");
  } else {
    await query(
      "insert into feature_flags (key, enabled, name, category) values ('ops.salary_checks', false, 'ops.salary_checks', 'test') on conflict (key) do update set enabled = false",
    );
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------------------------------------------

type Cv = { id: string; code: string; name: string; firstName: string; phone: string; trade: string; checkinCode: string; rowId: string };
type CvKey = "a" | "b" | "c" | "d";

const tag = unique().toUpperCase();
const NOTE = `Two months salary pending (E2E test ${tag})`;
const ORG_NAME = `E2E Salary Employer ${tag}`;
const cvs = {} as Record<CvKey, Cv>;
let orgId = "";
let candidatePhone: { id: string; phone: string | null; verifiedAt: Date | null } | null = null;

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const checkinCode = (): string => Array.from({ length: 12 }, () => CROCKFORD[Math.floor(Math.random() * CROCKFORD.length)]).join("");
/** A unique Indian mobile number per CV (E.164). */
const phoneFor = (i: number): string => `+9197${String(Date.now()).slice(-7)}${i}`;

async function createOrganization(): Promise<void> {
  const [row] = await query<{ id: string }>("insert into organizations (type, name, slug) values ('employer', $1, $2) returning id", [ORG_NAME, `e2e-salary-${tag.toLowerCase()}`]);
  orgId = row!.id;
}

/**
 * A Departed CV (travelled 100 days ago) with its day-7 and day-30 check-ins already answered (so the daily creation
 * leaves it alone; day 30 is the latest link) and a waiting salary month.
 */
async function createCv(key: CvKey, i: number): Promise<void> {
  const firstName = ["Ravi", "Suresh", "Anil", "Kiran"][i]!;
  const name = `${firstName} E2E-${tag}`;
  const trade = "Pipe fitter";
  const phone = phoneFor(i);
  const [cv] = await query<{ id: string; code: string }>(
    `insert into cv_submissions (code, name, phone, trade_label, status, status_changed_at, consent_to_contact, source, placed_organization_id, preferred_country_code)
     values ($1, $2, $3, $4, 'departed', now() - interval '100 days', true, 'staff', $5, 'SA') returning id, code`,
    [`VSG-CV-E2ES${tag}${i}`, name, phone, trade, orgId],
  );
  const code = checkinCode();
  await query(
    `insert into worker_checkins (cv_submission_id, day_mark, code, status, answered_at, reached_safely, paid_on_time, treated_well, created_at, updated_at) values
     ($1, 7, $2, 'answered', now() - interval '92 days', true, true, true, now() - interval '93 days', now() - interval '92 days'),
     ($1, 30, $3, 'answered', now() - interval '69 days', true, true, true, now() - interval '70 days', now() - interval '69 days')`,
    [cv!.id, checkinCode(), code],
  );
  const [row] = await query<{ id: string }>("insert into worker_salary_checks (cv_submission_id, organization_id, salary_month) values ($1, $2, $3::date) returning id", [cv!.id, orgId, MONTH]);
  cvs[key] = { id: cv!.id, code: cv!.code, name, firstName, phone, trade, checkinCode: code, rowId: row!.id };
}

/** Earlier months: a late month staff closed as partly paid (a's problem streak), and an on-time answer in Telugu (b's link language). */
async function createEarlierMonths(): Promise<void> {
  await query(
    `insert into worker_salary_checks (cv_submission_id, organization_id, salary_month, status, answer, source, locale, answered_at, outcome, staff_note, resolved_at)
     values ($1, $2, $3::date, 'resolved', 'late', 'checkin', 'en', now() - interval '40 days', 'partly_paid', 'E2E earlier month', now() - interval '35 days')`,
    [cvs.a.id, orgId, EARLIER],
  );
  await query(
    `insert into worker_salary_checks (cv_submission_id, organization_id, salary_month, status, answer, source, locale, answered_at)
     values ($1, $2, $3::date, 'ok', 'on_time', 'checkin', 'te', now() - interval '40 days')`,
    [cvs.b.id, orgId, EARLIER],
  );
}

async function deleteTestData(): Promise<void> {
  const ids = Object.values(cvs).map((c) => c.id);
  if (ids.length) {
    const codes = Object.values(cvs).map((c) => c.code);
    await query("delete from background_jobs where payload->>'event' = 'salary.problem' and payload->'data'->>'code' = any($1::text[])", [codes]);
    await query("delete from worker_checkins where cv_submission_id = any($1::uuid[])", [ids]);
    // Salary rows cascade with the CV.
    await query("delete from cv_submissions where id = any($1::uuid[])", [ids]);
  }
  if (orgId) await query("delete from organizations where id = $1", [orgId]);
}

async function restoreCandidatePhone(): Promise<void> {
  if (candidatePhone) await query("update users set phone = $2, phone_verified_at = $3 where id = $1", [candidatePhone.id, candidatePhone.phone, candidatePhone.verifiedAt]);
}

/** Give the seeded People Portal candidate a CV's number as their verified phone (restored by restoreCandidatePhone). */
async function linkCandidateTo(cv: Cv): Promise<void> {
  await query("update users set phone = $2, phone_verified_at = now() where id = $1", [candidatePhone!.id, cv.phone]);
}

// ---------------------------------------------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------------------------------------------

/** A page in its own browser context (separate cookies) at the desktop size, signed in when a role is given. */
async function newPage(browser: Browser, role?: Role, returnTo = "/admin"): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: DESKTOP });
  const page = await context.newPage();
  if (role) await signInAs(page, role, returnTo);
  return page;
}

/** Uncaught errors in the browser (React errors, failed hydration) while a test runs. */
function watchPageErrors(page: Page): () => string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return () => errors;
}

/** Answer the cookie banner on a public page (no sign-in). */
async function rejectCookies(page: Page): Promise<void> {
  const reject = page.getByRole("button", { name: "Reject non-essential" });
  await expect(async () => {
    if (await reject.isVisible()) await reject.click({ timeout: 2_000 });
    await expect(reject).toBeHidden({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
}

const salaryPath = (cv: Cv, lang?: string): string => `/checkin/${cv.checkinCode}/salary${lang ? `?lang=${lang}` : ""}`;
const problemsTile = (page: Page): Locator => page.locator(`a[data-slot="stat-tile"][href="${QUEUE}"]`);
const sendTile = (page: Page): Locator => page.locator(`a[data-slot="stat-tile"][href="${QUEUE}?show=send"]`);
const tileNumber = (tile: Locator): Locator => tile.locator("span.font-display");
/** The page's own language wrapper: the nearest element with a lang attribute around the h1. */
const pageLanguage = (page: Page): Locator => page.getByRole("heading", { level: 1 }).locator("xpath=ancestor::div[@lang][1]");
const problemRow = (page: Page, cv: Cv): Locator => page.getByTestId("salary-problem-row").filter({ hasText: cv.code }).filter({ hasText: MONTH_EN });
const sendRow = (page: Page, cv: Cv): Locator => page.getByTestId("salary-send-row").filter({ hasText: cv.code });
const whatsappRoute = (cv: Cv): string => `${QUEUE}/${cv.rowId}/whatsapp`;

test.describe("monthly salary check", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.use({ viewport: DESKTOP });
  // In order, in one worker: the switch test turns the salary check off for everyone while it runs.
  test.describe.configure({ mode: "default" });

  test.beforeAll(async () => {
    test.setTimeout(120_000);
    for (const role of ["ops", "content", "candidate"] as const) test.skip(!hasCredentials(role), missingCredentials(role));
    const candidate = await userByEmail(credentials("candidate")!.email);
    candidatePhone = { id: candidate.id, phone: candidate.phone, verifiedAt: candidate.phone_verified_at };
    await switchSalaryChecks(true);
    await createOrganization();
    await createCv("a", 0);
    await createCv("b", 1);
    await createCv("c", 2);
    await createCv("d", 3);
    await createEarlierMonths();
  });

  test.afterAll(async () => {
    await switchSalaryChecks(true);
    await restoreCandidatePhone();
    await deleteTestData();
  });

  test("a worker reports an unpaid salary on the private link and staff are alerted once", async ({ browser }) => {
    test.setTimeout(420_000);
    const a = cvs.a;
    const b = cvs.b;
    const worker = await newPage(browser);
    const pageErrors = watchPageErrors(worker);
    const serverErrors = watchServerErrors(worker);

    await test.step("the salary link opens in Telugu and switches to English", async () => {
      await worker.goto(salaryPath(a, "te"));
      await rejectCookies(worker);
      await expect(pageLanguage(worker)).toHaveAttribute("lang", "te");
      const question = worker.getByTestId("salary-question");
      await expect(question.locator("legend")).toHaveText(fill(te.question!, { month: MONTH_TE }));
      const languages = worker.getByRole("navigation", { name: te.language });
      await expect(languages.locator('a[hreflang="te"]')).toHaveAttribute("aria-current", "true");
      await expect(languages.locator("a")).toHaveCount(3);

      await languages.locator('a[hreflang="en"]').click();
      await worker.waitForURL((url) => url.searchParams.get("lang") === "en");
      await expect(pageLanguage(worker)).toHaveAttribute("lang", "en");
      await expect(question.locator("legend")).toHaveText(fill(en.question!, { month: MONTH_EN }));
      await expect(worker.getByRole("heading", { level: 1 })).toHaveText(`Hello ${a.firstName}`);
      await expect(question.getByRole("radio")).toHaveCount(4);
      await expect(worker.getByRole("link", { name: en.backToCheckin })).toHaveAttribute("href", `/checkin/${a.checkinCode}?lang=en`);
      await expectNoA11yViolations(worker);
    });

    await test.step("the worker answers 'No, not paid yet' with a note and sees where to get help", async () => {
      const form = worker.getByTestId("salary-form");
      await waitForHydration(form);
      await form.getByLabel(en["answer.not_paid"]!).check();
      await form.getByLabel(en.comment!).fill(NOTE);
      await worker.getByTestId("salary-submit").click();
      const done = worker.getByTestId("salary-done-problem");
      await expect(done).toContainText(en["done.problem"]!);
      await expect(done).toContainText(en["done.problemText"]!);
      await expect(done.getByRole("link", { name: "madad.gov.in" })).toHaveAttribute("href", MADAD);
      await expect(done.getByTestId("whatsapp-button")).toHaveAttribute("href", /^https:\/\/wa\.me\/\d+\?text=/);
      await expect(done.getByTestId("whatsapp-button")).toContainText(en.whatsapp!);
      const help = done.getByTestId("salary-need-help");
      await expect(help).toContainText(en["done.needHelp"]!);
      await expect(help.getByRole("link", { name: en.needHelp })).toHaveAttribute("href", `/checkin/${a.checkinCode}?lang=en`);
      await expect(worker.getByTestId("salary-form")).toHaveCount(0);
      await expectNoA11yViolations(worker);
    });

    await test.step("on reload the page shows the follow-up instead of the question", async () => {
      await worker.reload();
      const open = worker.getByTestId("salary-open");
      await expect(open.getByRole("heading", { level: 2 })).toHaveText(fill(en["open.title"]!, { month: MONTH_EN }));
      await expect(open).toContainText(en["open.text"]!);
      await expect(worker.getByTestId("salary-form")).toHaveCount(0);
    });

    await test.step("the answer is saved and staff are alerted once, without the note or the phone", async () => {
      const row = await salaryRow(a);
      expect(row).toMatchObject({ status: "open", answer: "not_paid", source: "checkin", locale: "en", comment: NOTE, organization_id: orgId, answered_by_user_id: null });
      const tasks = await alertTasks(row.id, a);
      const staffTasks = tasks.filter((t) => t.type === "notifications.dispatch_staff");
      expect(staffTasks, "one in-app alert task").toHaveLength(1);
      expect(JSON.parse(staffTasks[0]!.payload)).toMatchObject({
        event: "salary.problem",
        permission: "candidates.manage",
        link: `${QUEUE}?show=problems`,
        data: { code: a.code, employer: ORG_NAME, month: MONTH_EN, answer: "No, not paid yet", via: "Check-in link", streak: 2 },
      });
      for (const t of tasks) {
        expect(t.payload, `${t.type} has no note`).not.toContain(NOTE);
        expect(t.payload, `${t.type} has no phone`).not.toContain(a.phone.slice(3));
      }
      const audits = await query<{ metadata: string }>("select metadata::text as metadata from audit_logs where action = 'salary_check.answered' and entity_id = $1", [row.id]);
      expect(audits.map((x) => JSON.parse(x.metadata))).toEqual([{ answer: "not_paid", source: "checkin", escalated: false }]);
    });

    await test.step("a check-in page links to its waiting month; the answered worker's does not", async () => {
      await worker.goto(`/checkin/${b.checkinCode}?lang=en`);
      const card = worker.getByTestId("salary-link-card");
      await expect(card.getByRole("heading", { level: 2 })).toHaveText(fill(en["link.title"]!, { month: MONTH_EN }));
      await expect(card.getByRole("link", { name: en["link.button"] })).toHaveAttribute("href", salaryPath(b, "en"));
      await card.getByRole("link", { name: en["link.button"] }).click();
      await worker.waitForURL((url) => url.pathname === `/checkin/${b.checkinCode}/salary`);
      await expect(worker.getByTestId("salary-form")).toBeVisible();

      await worker.goto(`/checkin/${a.checkinCode}?lang=en`);
      await expect(worker.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(worker.getByTestId("checkin-form")).toBeVisible();
      await expect(worker.getByTestId("salary-link-card")).toHaveCount(0);
    });

    expect(pageErrors(), "page errors").toEqual([]);
    expect(serverErrors(), "server errors").toEqual([]);
    await worker.context().close();
  });

  test("operations staff follow up problems, send questions and record answers from a call", async ({ page: ops }) => {
    test.setTimeout(600_000);
    const a = cvs.a;
    const b = cvs.b;
    const c = cvs.c;
    await signInAs(ops, "ops", "/admin");
    const pageErrors = watchPageErrors(ops);
    const serverErrors = watchServerErrors(ops);
    const opsUser = await userByEmail(credentials("ops")!.email);

    const openBefore = await test.step("the home page shows the problems and to-send tiles", async () => {
      const open = await countByStatus("open");
      expect(open).toBeGreaterThanOrEqual(1);
      await expect(problemsTile(ops)).toContainText("Salary problems from workers");
      await expect(tileNumber(problemsTile(ops))).toHaveText(String(open));
      await expect(sendTile(ops)).toContainText("Salary checks to send");
      await expect(tileNumber(sendTile(ops))).toHaveText(String(await countByStatus("waiting-unsent")));
      return open;
    });

    await test.step("the Worker check-ins tab bar shows the salary checks card", async () => {
      await ops.goto("/admin/checkins");
      const tab = ops.getByTestId("salary-checks-tab");
      await expect(tab).toContainText("Salary checks");
      await expect(tab.locator("span.font-heading")).toHaveText(String(openBefore));
      await expect(tab.getByRole("link")).toHaveAttribute("href", QUEUE);
    });

    await test.step("the Problems tab shows the worker's words, the history, the contact buttons and the watch-list link", async () => {
      await ops.goto(QUEUE);
      await expect(ops.getByRole("heading", { level: 1, name: "Salary checks" })).toBeVisible();
      await expect(ops.getByRole("link", { name: /^Problems/ })).toHaveAttribute("aria-current", "page");
      const row = problemRow(ops, a);
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(`${a.name} · ${a.trade}`);
      await expect(row).toContainText(ORG_NAME);
      await expect(row).toContainText("Not paid");
      await expect(row).toContainText("Open");
      await expect(row).toContainText(`“${NOTE}”`);
      await expect(row).toContainText("Check-in link ·");
      await expect(row).toContainText("2 months in a row with a salary problem");
      await expect(row.getByTestId("salary-history")).toHaveText(`Last months: ${monthText(MONTH, "en-IN", "short")}: Not paid · ${monthText(EARLIER, "en-IN", "short")}: Paid late`);
      await expect(row.getByRole("link", { name: `WhatsApp ${a.firstName}` })).toHaveAttribute("href", `https://wa.me/${a.phone.slice(1)}`);
      await expect(row.getByRole("link", { name: "Call" })).toHaveAttribute("href", `tel:${a.phone}`);
      const watch = row.getByTestId("salary-watch-link");
      await expect(watch).toHaveText(`Add ${ORG_NAME} to the watch list`);
      const url = new URL((await watch.getAttribute("href"))!, baseURL);
      expect(url.pathname).toBe("/admin/employer-watch/new");
      expect(Object.fromEntries(url.searchParams)).toEqual({ organizationId: orgId, cv: a.id, source: "checkin", reason: "unpaid_wages" });
      // The page content only: the shared header's notification bell is not part of this feature.
      await expectNoA11yViolations(ops, { include: ["main"] });
    });

    await test.step("staff resolve the problem and it moves to Resolved", async () => {
      const form = problemRow(ops, a).getByTestId("salary-resolve-form");
      await waitForHydration(form);
      await chooseOption(ops, "What you found", "Paid in full after we followed up", form);
      await form.getByLabel("What you did").fill(`Spoke to the worker, then the employer; salary paid (E2E ${tag})`);
      await form.getByRole("button", { name: "Mark resolved" }).click();
      await expect(ops.getByText("Marked as resolved.")).toBeVisible();
      await expect(problemRow(ops, a)).toHaveCount(0);
      const row = await salaryRow(a);
      expect(row).toMatchObject({ status: "resolved", outcome: "paid", staff_note: `Spoke to the worker, then the employer; salary paid (E2E ${tag})` });
      const audits = await query<{ metadata: string }>("select metadata::text as metadata from audit_logs where action = 'salary_check.resolved' and entity_id = $1", [row.id]);
      expect(audits.map((x) => JSON.parse(x.metadata))).toEqual([{ outcome: "paid" }]);

      await ops.goto(`${QUEUE}?show=resolved`);
      await expect(ops.getByRole("link", { name: /^Resolved/ })).toHaveAttribute("aria-current", "page");
      const resolution = problemRow(ops, a).getByTestId("salary-resolution");
      await expect(resolution).toContainText("Paid in full after we followed up");
      await expect(resolution).toContainText(`salary paid (E2E ${tag})`);
      await expect(resolution).toContainText(opsUser.display_name);
      await expect(problemRow(ops, a).getByTestId("salary-resolve-form")).toHaveCount(0);
    });

    await test.step("To send: the WhatsApp route marks the month sent, logs the number and links the worker's page in their language", async () => {
      await ops.goto(`${QUEUE}?show=send`);
      const row = sendRow(ops, b);
      await expect(row).toContainText(`${b.name} · ${b.trade}`);
      await expect(row).toContainText(`Salary for ${MONTH_EN}`);
      await expect(row).not.toContainText(b.phone.slice(3));
      const send = row.getByRole("link", { name: /Send on WhatsApp/ });
      await expect(send).toHaveAttribute("href", whatsappRoute(b));

      const response = await ops.request.get(whatsappRoute(b), { maxRedirects: 0 });
      expect(response.status(), "redirects to WhatsApp").toBeGreaterThanOrEqual(300);
      expect(response.status()).toBeLessThan(400);
      const location = response.headers().location ?? "";
      expect(location.startsWith(`https://wa.me/${b.phone.slice(1)}?text=`), location).toBe(true);
      const text = new URL(location).searchParams.get("text") ?? "";
      expect(text).toContain(`Hello ${b.firstName},`);
      expect(text).toContain(MONTH_EN);
      expect(text.endsWith(`/checkin/${b.checkinCode}/salary?lang=te`), text).toBe(true);
      expect(text).not.toContain(ORG_NAME);
      expect(location).toContain(encodeURIComponent(`/checkin/${b.checkinCode}/salary`));

      const saved = await salaryRow(b);
      expect(saved.status).toBe("waiting");
      expect(saved.sent_at).not.toBeNull();
      const logs = await query<{ access_type: string; data_category: string; actor_user_id: string; metadata: string }>(
        "select access_type, data_category, actor_user_id, metadata::text as metadata from data_access_logs where subject_id = $1 and reason = 'Salary check: WhatsApp'",
        [b.id],
      );
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ access_type: "share", data_category: "contact", actor_user_id: opsUser.id });
      expect(JSON.parse(logs[0]!.metadata)).toEqual({ code: b.code, month: MONTH.slice(0, 7) });

      await ops.reload();
      await expect(ops.getByRole("heading", { level: 1, name: "Salary checks" })).toBeVisible();
      await expect(sendRow(ops, b)).toHaveCount(0);
      await ops.goto(`${QUEUE}?show=waiting`);
      const sent = sendRow(ops, b);
      await expect(sent).toContainText("· sent");
      await expect(sent.getByRole("link", { name: /Send again/ })).toHaveAttribute("href", whatsappRoute(b));
    });

    await test.step("the CV page records a 'Paid late' from a call, which opens an item without an alert", async () => {
      await ops.goto(`/admin/cv-submissions/${c.id}`);
      const card = ops.getByTestId("cv-salary-checks");
      await expect(card).toContainText("1 month asked, 0 answered, 0 with a problem.");
      await expect(card.getByTestId("cv-salary-asking")).toHaveText(/^Asked on day \d+ of each month about the month before\.$/);
      const month = card.getByTestId("cv-salary-month");
      await expect(month).toContainText(MONTH_EN);
      await expect(month).toContainText("Waiting for an answer");
      await month.getByText("Record what the worker said").click();
      const form = month.getByTestId("salary-record-form");
      await waitForHydration(form);
      await expectNoA11yViolations(ops, { include: ['[data-testid="cv-salary-checks"]'] });
      await chooseOption(ops, "What the worker said", "Paid late", form);
      await form.getByLabel(/Their words/).fill(`Salary came on the 25th (E2E ${tag})`);
      await form.getByRole("button", { name: "Record answer" }).click();
      await expect(ops.getByText("Answer recorded.")).toBeVisible();
      await expect(month).toContainText("Paid late");
      await expect(month).toContainText("Open");
      await expect(month).toContainText("Recorded by staff");
      await expect(month.getByTestId("salary-resolve-form")).toBeVisible();
      await expect(month.getByTestId("salary-record-form")).toHaveCount(0);
      const watch = month.getByTestId("salary-watch-link");
      const url = new URL((await watch.getAttribute("href"))!, baseURL);
      expect(Object.fromEntries(url.searchParams)).toEqual({ organizationId: orgId, cv: c.id, source: "checkin", reason: "late_pay" });

      const row = await salaryRow(c);
      expect(row).toMatchObject({ status: "open", answer: "late", source: "staff", comment: `Salary came on the 25th (E2E ${tag})`, answered_by_user_id: opsUser.id });
      expect(await alertTasks(row.id, c), "no alert for an answer staff recorded").toEqual([]);
    });

    await test.step("By employer shows numbers only, with links to the employer's problems and the watch list", async () => {
      await ops.goto(`${QUEUE}?show=employers`);
      const table = ops.getByRole("table", { name: "Salary checks by employer, last 12 months" });
      const row = table.getByRole("row").filter({ hasText: ORG_NAME });
      await expect(row).toHaveCount(1);
      // Employer, Workers, Answers, On time, Late, Not paid, Paid less, No answer, Open problems, Watch list.
      // Asked: two months each for a and b, one each for c and d; answered: a twice, b's earlier month and c.
      await expect(row.getByRole("cell")).toHaveText([ORG_NAME, "4", "4 of 6", "1", "2", "1", "0", "0", "1", `Add ${ORG_NAME} to the watch list`]);
      await expect(row.getByRole("link", { name: `1 open problems for ${ORG_NAME}` })).toHaveAttribute("href", `${QUEUE}?show=problems&org=${orgId}`);
      const watch = new URL((await row.getByTestId("salary-watch-link").getAttribute("href"))!, baseURL);
      expect(Object.fromEntries(watch.searchParams)).toEqual({ organizationId: orgId, source: "checkin", reason: "unpaid_wages" });
      for (const cv of Object.values(cvs)) await expect(table).not.toContainText(cv.name);

      await row.getByRole("link", { name: `1 open problems for ${ORG_NAME}` }).click();
      await expect(ops.getByTestId("salary-employer-filter")).toContainText(ORG_NAME);
      await expect(ops.getByTestId("salary-problem-row")).toHaveCount(1);
      await expect(problemRow(ops, c)).toContainText("Recorded by staff");
    });

    expect(pageErrors(), "page errors").toEqual([]);
    expect(serverErrors(), "server errors").toEqual([]);
  });

  test("a People Portal worker answers on the home page and cannot answer for another person's CV", async ({ browser }) => {
    test.setTimeout(300_000);
    const b = cvs.b;
    const d = cvs.d;
    await linkCandidateTo(d);
    try {
      const page = await newPage(browser, "candidate", "/talent");
      const pageErrors = watchPageErrors(page);
      const serverErrors = watchServerErrors(page);
      const card = page.getByTestId("talent-salary-card");

      await test.step("the home page asks about last month's salary for the linked CV, without the employer", async () => {
        await expect(card).toContainText(fill(en["portal.title"]!, { month: MONTH_EN }));
        await expect(card).toContainText(fill(en["portal.reference"]!, { code: d.code, trade: d.trade }));
        await expect(card).not.toContainText(ORG_NAME);
        await expect(card.getByTestId("salary-question").getByRole("radio")).toHaveCount(4);
        await expectNoA11yViolations(page, { include: ['[data-testid="talent-salary-card"]'] });
      });

      await test.step("another person's CV id is refused like a missing one", async () => {
        const form = card.getByTestId("salary-form");
        await waitForHydration(form);
        await form.locator('input[name="cvSubmissionId"]').evaluate((el, id) => ((el as HTMLInputElement).value = id), b.id);
        await form.getByLabel(en["answer.not_paid"]!).check();
        await form.getByRole("button", { name: en["portal.send"] }).click();
        await expect(form.getByRole("alert")).toContainText(en["error.not_found"]!);
        expect(await salaryRow(b), "nothing saved for the other CV").toMatchObject({ status: "waiting", answer: null });
        expect(await salaryRow(d)).toMatchObject({ status: "waiting", answer: null });
      });

      await test.step("the worker answers 'Yes, full salary on time' and is thanked", async () => {
        await page.reload();
        const form = card.getByTestId("salary-form");
        await waitForHydration(form);
        await form.getByLabel(en["answer.on_time"]!).check();
        await form.getByRole("button", { name: en["portal.send"] }).click();
        await expect(card.getByTestId("salary-done-ok")).toHaveText(en["done.ok"]!);
        const row = await salaryRow(d);
        expect(row).toMatchObject({ status: "ok", answer: "on_time", source: "portal", answered_by_user_id: candidatePhone!.id });
        expect(row.locale).toMatch(/^(en|hi|te)$/);
        expect(await alertTasks(row.id, d), "no alert for an on-time answer").toEqual([]);

        await page.reload();
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.getByTestId("talent-salary-card")).toHaveCount(0);
        await expect(page.getByTestId("talent-salary-open")).toHaveCount(0);
      });

      expect(pageErrors(), "page errors").toEqual([]);
      expect(serverErrors(), "server errors").toEqual([]);
      await page.context().close();
    } finally {
      await restoreCandidatePhone();
    }
  });

  test("switching the salary check off hides it everywhere but keeps open items resolvable", async ({ browser }) => {
    test.setTimeout(420_000);
    const b = cvs.b;
    const c = cvs.c;
    await linkCandidateTo(b);
    try {
      const worker = await newPage(browser);
      const candidate = await newPage(browser, "candidate", "/talent");
      const ops = await newPage(browser, "ops", "/admin");
      const errors = [worker, candidate, ops].map(watchPageErrors);

      await test.step("while on, the link, the check-in card, the portal card and the home tiles show it", async () => {
        const response = await worker.goto(salaryPath(b, "en"));
        expect(response?.status()).toBe(200);
        await rejectCookies(worker);
        await expect(worker.getByTestId("salary-form")).toBeVisible();
        await worker.goto(`/checkin/${b.checkinCode}?lang=en`);
        await expect(worker.getByTestId("salary-link-card")).toBeVisible();
        await expect(candidate.getByTestId("talent-salary-card")).toContainText(fill(en["portal.reference"]!, { code: b.code, trade: b.trade }));
        await expect(problemsTile(ops)).toBeVisible();
        await expect(sendTile(ops)).toBeVisible();
      });

      await switchSalaryChecks(false);
      try {
        await test.step("while off, workers see nothing and staff see the off notice", async () => {
          const response = await worker.goto(salaryPath(b, "en"));
          expect(response?.status(), "the salary link is not found").toBe(404);
          await expect(worker.getByTestId("salary-page")).toHaveCount(0);
          await worker.goto(`/checkin/${b.checkinCode}?lang=en`);
          await expect(worker.getByTestId("checkin-form")).toBeVisible();
          await expect(worker.getByTestId("salary-link-card")).toHaveCount(0);

          await candidate.reload();
          await expect(candidate.getByRole("heading", { level: 1 })).toBeVisible();
          await expect(candidate.getByTestId("talent-salary-card")).toHaveCount(0);

          await ops.reload();
          await expect(ops.getByRole("heading", { level: 1 })).toBeVisible();
          await expect(problemsTile(ops)).toHaveCount(0);
          await expect(sendTile(ops)).toHaveCount(0);
          const route = await ops.request.get(whatsappRoute(b), { maxRedirects: 0 });
          expect(route.status(), "the WhatsApp route is not found").toBe(404);
        });

        await test.step("while off, staff can still resolve an open item", async () => {
          await ops.goto(`${QUEUE}?show=problems`);
          await expect(ops.getByTestId("feature-off-notice").filter({ hasText: "Monthly salary check" })).toContainText("is switched off");
          const form = problemRow(ops, c).getByTestId("salary-resolve-form");
          await waitForHydration(form);
          await chooseOption(ops, "What you found", "Still not paid", form);
          await form.getByLabel("What you did").fill(`Employer says next week (E2E ${tag})`);
          await form.getByRole("button", { name: "Mark resolved" }).click();
          await expect(ops.getByText("Marked as resolved.")).toBeVisible();
          await expect(problemRow(ops, c)).toHaveCount(0);
          expect(await salaryRow(c)).toMatchObject({ status: "resolved", outcome: "still_unpaid" });

          await ops.goto(`/admin/cv-submissions/${b.id}`);
          const card = ops.getByTestId("cv-salary-checks");
          await expect(card.getByTestId("cv-salary-asking")).toHaveText("Monthly salary checks are switched off.");
          await expect(card.getByText("Record what the worker said")).toHaveCount(0);
        });
      } finally {
        await switchSalaryChecks(true);
      }

      await test.step("switched back on, the link asks again", async () => {
        const response = await worker.goto(salaryPath(b, "en"));
        expect(response?.status()).toBe(200);
        await expect(worker.getByTestId("salary-form")).toBeVisible();
      });

      for (const pageErrors of errors) expect(pageErrors(), "page errors").toEqual([]);
      for (const p of [worker, candidate, ops]) await p.context().close();
    } finally {
      await restoreCandidatePhone();
    }
  });

  test("staff without candidates.manage cannot open the salary queue or send on WhatsApp", async ({ browser }) => {
    test.setTimeout(180_000);
    const b = cvs.b;
    const content = await newPage(browser, "content", "/admin");
    await expect(content.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(problemsTile(content)).toHaveCount(0);
    await expect(sendTile(content)).toHaveCount(0);
    // The queue has a loading screen, so the response has started (200) by the time the page refuses: check what renders.
    const response = await content.goto(QUEUE);
    expect(response?.status()).toBeLessThan(500);
    await expect(content.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
    await expect(content.getByRole("heading", { name: "Salary checks" })).toHaveCount(0);
    await expect(content.getByTestId("salary-problem-row")).toHaveCount(0);
    await expect(content.getByText(NOTE)).toHaveCount(0);

    const sentBefore = (await salaryRow(b)).sent_at;
    const route = await content.request.get(whatsappRoute(b), { maxRedirects: 0 });
    expect(route.status()).toBe(403);
    expect(route.headers().location).toBeUndefined();
    expect((await salaryRow(b)).sent_at).toEqual(sentBefore);
    await content.context().close();
  });
});

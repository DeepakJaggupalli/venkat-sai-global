import { readFileSync } from "node:fs";
import path from "node:path";

import { expect as baseExpect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";

import { chooseOption, signInAs, unique, watchServerErrors } from "./admin-ops-helpers";
import { credentials, expectNoA11yViolations, hasCredentials, missingCredentials, type Role } from "./support";
import { waitForHydration } from "./talent-helpers";

/**
 * Contract check after arrival (ops.contract_checks), desktop only:
 * - A worker opens their day-7 check-in link in Telugu, switches to English, answers the three safety questions and
 *   "No, it is different" with a comment. They see the help box, the contract advice and the MADAD link, and the
 *   question is not asked again. Staff get one alert task without the comment or phone number.
 * - Operations staff see the home tile, the badge on the check-in row and the "Contract problems" card, resolve the
 *   item in the queue and see it on the CV page. On another CV they record a "Not sure" from a call (no alert).
 * - A People Portal worker whose verified phone matches a departed CV answers "Yes, the same" on the portal home;
 *   another person's CV id is refused.
 * - With the switch off the question, the portal card and the home tile are gone and the queue shows the off notice.
 * - Staff without candidates.manage (Content Manager) are refused the queue.
 * Test data: four departed CVs made straight in the LOCAL database (check-ins come from the Worker check-ins page),
 * deleted again at the end. The tests run in order in one worker: the switch test must not overlap the others.
 */

// The dev server compiles routes and Server Actions on first use; give assertions room for that.
const expect = baseExpect.configure({ timeout: 30_000 });

const DESKTOP = { width: 1440, height: 900 };
const QUEUE = "/admin/checkins/contracts";
const MADAD = "https://madad.gov.in";

type Catalogue = Record<string, string>;
const catalogue = (locale: "en" | "te"): Catalogue => JSON.parse(readFileSync(path.resolve(__dirname, "..", "src", "i18n", "messages", locale, "checkin.json"), "utf8")) as Catalogue;
const en = catalogue("en");
const te = catalogue("te");
const SAFETY_QUESTIONS = [en["q.reachedSafely"]!, en["q.paidOnTime"]!, en["q.treatedWell"]!];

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

type ContractRow = { id: string; answer: string; status: string; source: string; comment: string | null; checkin_id: string | null; organization_id: string | null; answered_by_user_id: string | null };

async function contractRow(cvId: string): Promise<ContractRow | null> {
  const [row] = await query<ContractRow>(
    "select id, answer, status, source, comment, checkin_id, organization_id, answered_by_user_id from worker_contract_checks where cv_submission_id = $1",
    [cvId],
  );
  return row ?? null;
}

async function openCount(): Promise<number> {
  const [row] = await query<{ n: number }>("select count(*)::int as n from worker_contract_checks where status = 'open'");
  return row!.n;
}

/** Alert tasks queued for a CV's contract row: in-app to staff (deduplicated per row) and the business inbox copy. */
async function alertTasks(rowId: string, cv: Cv): Promise<{ type: string; payload: string }[]> {
  return query<{ type: string; payload: string }>(
    "select type, payload::text as payload from background_jobs where payload->>'event' = 'checkin.contract_problem' and (dedupe_key = $1 or payload->'data'->>'code' = $2)",
    [`notify-staff:checkin.contract_problem:${rowId}`, cv.code],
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

/** Switch ops.contract_checks off, and back to what it was (a row of its own, or the default). */
async function switchContractChecks(on: boolean): Promise<void> {
  if (on) {
    await query("delete from feature_flags where key = 'ops.contract_checks' and category = 'test'");
    await query("update feature_flags set enabled = true where key = 'ops.contract_checks'");
  } else {
    await query(
      "insert into feature_flags (key, enabled, name, category) values ('ops.contract_checks', false, 'ops.contract_checks', 'test') on conflict (key) do update set enabled = false",
    );
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------------------------------------------

type Cv = { id: string; code: string; name: string; phone: string; trade: string; checkinId: string; checkinCode: string };
type CvKey = "a" | "b" | "c" | "d";

const tag = unique().toUpperCase();
const COMMENT = `Salary lower than contract (E2E test ${tag})`;
const cvs = {} as Record<CvKey, Cv>;
let candidatePhone: { id: string; phone: string | null; verifiedAt: Date | null } | null = null;

/** A unique Indian mobile number per CV (E.164). */
const phoneFor = (i: number): string => `+9198${String(Date.now()).slice(-7)}${i}`;

async function createCv(key: CvKey, i: number, organizationId: string | null): Promise<void> {
  const name = `${["Ravi", "Suresh", "Anil", "Kiran"][i]} E2E-${tag}`;
  const trade = "Pipe fitter";
  const phone = phoneFor(i);
  const [row] = await query<{ id: string; code: string }>(
    `insert into cv_submissions (code, name, phone, trade_label, status, status_changed_at, consent_to_contact, source, placed_organization_id, preferred_country_code)
     values ($1, $2, $3, $4, 'departed', now() - interval '8 days', true, 'staff', $5, 'SA') returning id, code`,
    [`VSG-CV-E2E${tag}${i}`, name, phone, trade, organizationId],
  );
  cvs[key] = { id: row!.id, code: row!.code, name, phone, trade, checkinId: "", checkinCode: "" };
}

async function deleteTestData(): Promise<void> {
  const ids = Object.values(cvs).map((c) => c.id);
  if (!ids.length) return;
  const codes = Object.values(cvs).map((c) => c.code);
  await query("delete from background_jobs where payload->>'event' = 'checkin.contract_problem' and payload->'data'->>'code' = any($1::text[])", [codes]);
  await query("delete from worker_checkins where cv_submission_id = any($1::uuid[])", [ids]);
  await query("delete from cv_submissions where id = any($1::uuid[])", [ids]);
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

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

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

const contractTile = (page: Page): Locator => page.locator(`a[data-slot="stat-tile"][href="${QUEUE}"]`);
const tileNumber = (tile: Locator): Locator => tile.locator("span.font-display");
/** The page's own language wrapper: the nearest element with a lang attribute around the h1. */
const pageLanguage = (page: Page): Locator => page.getByRole("heading", { level: 1 }).locator("xpath=ancestor::div[@lang][1]");
const queueRow = (page: Page, cv: Cv): Locator => page.getByTestId("contract-problem-row").filter({ hasText: cv.code });

async function answerSafetyQuestions(form: Locator): Promise<void> {
  for (const question of SAFETY_QUESTIONS) await form.getByRole("group", { name: question }).getByLabel(en.yes!, { exact: true }).check();
}

test.describe("contract check after arrival", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop only");
  test.use({ viewport: DESKTOP });
  // In order, in one worker: the switch test turns the question off for everyone while it runs.
  test.describe.configure({ mode: "default" });

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    for (const role of ["ops", "content", "candidate"] as const) test.skip(!hasCredentials(role), missingCredentials(role));
    const orgId = process.env.E2E_EMPLOYER_ORG_ID;
    test.skip(!orgId, "E2E_EMPLOYER_ORG_ID not set (run npm run db:seed:e2e and source the env file)");
    const candidate = await userByEmail(credentials("candidate")!.email);
    candidatePhone = { id: candidate.id, phone: candidate.phone, verifiedAt: candidate.phone_verified_at };
    await switchContractChecks(true);
    await createCv("a", 0, orgId!);
    await createCv("b", 1, null);
    await createCv("c", 2, null);
    await createCv("d", 3, null);

    // Opening Worker check-ins makes the day-7 check-ins for the new departures.
    const page = await newPage(browser, "ops", "/admin/checkins");
    await page.context().close();
    for (const cv of Object.values(cvs)) {
      await expect
        .poll(async () => (await query<{ id: string; code: string }>("select id, code from worker_checkins where cv_submission_id = $1 and day_mark = 7", [cv.id])).length, {
          message: `day-7 check-in for ${cv.code}`,
          timeout: 60_000,
        })
        .toBe(1);
      const [checkin] = await query<{ id: string; code: string }>("select id, code from worker_checkins where cv_submission_id = $1 and day_mark = 7", [cv.id]);
      cv.checkinId = checkin!.id;
      cv.checkinCode = checkin!.code;
    }
  });

  test.afterAll(async () => {
    await switchContractChecks(true);
    await restoreCandidatePhone();
    await deleteTestData();
  });

  test("a worker reports a contract problem on the check-in link and staff follow it up", async ({ page: ops, browser }) => {
    test.setTimeout(600_000);
    const a = cvs.a;
    const b = cvs.b;

    await test.step("the check-in page opens in Telugu and switches to English", async () => {
      const worker = await newPage(browser);
      const pageErrors = watchPageErrors(worker);
      const serverErrors = watchServerErrors(worker);
      await worker.goto(`/checkin/${a.checkinCode}?lang=te`);
      await rejectCookies(worker);
      await expect(pageLanguage(worker)).toHaveAttribute("lang", "te");
      const question = worker.getByTestId("contract-question");
      await expect(question.locator("legend")).toHaveText(te["contract.question"]!);
      const languages = worker.getByRole("navigation", { name: te.language });
      await expect(languages.locator('a[hreflang="te"]')).toHaveAttribute("aria-current", "true");
      await expect(languages.locator('a[hreflang="en"]')).not.toHaveAttribute("aria-current", /.*/);

      await languages.locator('a[hreflang="en"]').click();
      await worker.waitForURL((url) => url.searchParams.get("lang") === "en");
      await expect(pageLanguage(worker)).toHaveAttribute("lang", "en");
      await expect(question.locator("legend")).toHaveText(en["contract.question"]!);
      await expect(worker.getByRole("heading", { level: 1 })).toHaveText(`Hello ${a.name.split(" ")[0]}`);
      await expect(worker.getByText(/Please answer 4 quick questions/)).toBeVisible();
      await expect(question.getByRole("radio")).toHaveCount(3);

      const form = worker.getByTestId("checkin-form");
      await waitForHydration(form);
      await answerSafetyQuestions(form);
      await question.getByLabel(en["contract.no"]!).check();
      await question.getByLabel(en["contract.comment"]!).fill(COMMENT);
      await expectNoA11yViolations(worker);

      await worker.getByTestId("checkin-submit").click();
      const help = worker.getByTestId("checkin-help");
      await expect(help).toBeVisible();
      await expect(help).toContainText(en["done.help"]!);
      await expect(worker.getByTestId("checkin-contract-advice")).toHaveText(en["done.contract"]!);
      await expect(help.getByRole("link", { name: "madad.gov.in" })).toHaveAttribute("href", MADAD);
      await expect(worker.getByTestId("checkin-ok")).toHaveCount(0);

      await worker.reload();
      await expect(worker.getByTestId("checkin-form")).toBeVisible();
      await expect(worker.getByTestId("contract-question")).toHaveCount(0);
      for (const q of SAFETY_QUESTIONS) await expect(worker.getByRole("group", { name: q })).toBeVisible();
      await expect(worker.getByText(/Please answer 3 quick questions/)).toBeVisible();
      await expect(worker.getByText(/You already answered/)).toBeVisible();
      expect(pageErrors(), "page errors").toEqual([]);
      expect(serverErrors(), "server errors").toEqual([]);
      await worker.context().close();
    });

    const rowA = await test.step("the answer is saved and staff are alerted once, without the comment or phone", async () => {
      const row = await contractRow(a.id);
      expect(row).toMatchObject({ answer: "no", status: "open", source: "checkin", comment: COMMENT, checkin_id: a.checkinId, organization_id: process.env.E2E_EMPLOYER_ORG_ID, answered_by_user_id: null });
      const tasks = await alertTasks(row!.id, a);
      const staffTasks = tasks.filter((t) => t.type === "notifications.dispatch_staff");
      expect(staffTasks, "one in-app alert task").toHaveLength(1);
      expect(JSON.parse(staffTasks[0]!.payload)).toMatchObject({ permission: "candidates.manage", link: QUEUE, data: { code: a.code, answer: "No, it is different", via: "Check-in, day 7" } });
      for (const t of tasks) {
        expect(t.payload, `${t.type} has no comment`).not.toContain(COMMENT);
        expect(t.payload, `${t.type} has no phone`).not.toContain(a.phone.slice(3));
      }
      const audits = await query<{ metadata: string }>("select metadata::text as metadata from audit_logs where action = 'contract_check.answered' and entity_id = $1", [row!.id]);
      expect(audits).toHaveLength(1);
      expect(JSON.parse(audits[0]!.metadata)).toEqual({ answer: "no", source: "checkin", escalated: false });
      return row!;
    });

    await signInAs(ops, "ops", "/admin");
    const pageErrors = watchPageErrors(ops);
    const serverErrors = watchServerErrors(ops);
    const opsUser = await userByEmail(credentials("ops")!.email);

    const openBefore = await test.step("the home tile counts open contract problems and links to the queue", async () => {
      const open = await openCount();
      expect(open).toBeGreaterThanOrEqual(1);
      const tile = contractTile(ops);
      await expect(tile).toContainText("Contract problems from workers");
      await expect(tileNumber(tile)).toHaveText(String(open));
      return open;
    });

    await test.step("the check-in row shows the contract badge and the tab bar shows the queue card", async () => {
      await ops.goto("/admin/checkins?tab=ok");
      const row = ops.getByTestId("checkin-row").filter({ hasText: a.code });
      const badge = row.getByTestId("contract-badge");
      await expect(badge).toHaveText("Contract: different");
      await expect(badge).toHaveAttribute("href", QUEUE);
      const tab = ops.getByTestId("contract-checks-tab");
      await expect(tab).toContainText("Contract problems");
      await expect(tab.locator("span.font-heading")).toHaveText(String(openBefore));
      await expect(tab.getByRole("link")).toHaveAttribute("href", QUEUE);
    });

    await test.step("the queue shows the worker's words, the way to contact them and the watch-list link", async () => {
      await ops.goto(QUEUE);
      await expect(ops.getByRole("heading", { level: 1, name: "Contract problems" })).toBeVisible();
      const row = queueRow(ops, a);
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(`${a.name} · ${a.trade}`);
      await expect(row).toContainText(`“${COMMENT}”`);
      await expect(row).toContainText("Check-in, day 7");
      await expect(row).toContainText("E2E Employer Co");
      await expect(row).toContainText("Different from the contract");
      await expect(row.getByRole("link", { name: `WhatsApp ${a.name.split(" ")[0]}` })).toHaveAttribute("href", `https://wa.me/${a.phone.slice(1)}`);
      await expect(row.getByRole("link", { name: "Call" })).toHaveAttribute("href", `tel:${a.phone}`);
      const watch = row.getByTestId("contract-watch-link");
      await expect(watch).toHaveText("Add E2E Employer Co to the watch list");
      const href = (await watch.getAttribute("href"))!;
      const url = new URL(href, baseURL);
      expect(url.pathname).toBe("/admin/employer-watch/new");
      expect(Object.fromEntries(url.searchParams)).toEqual({ cv: a.id, source: "checkin", reason: "contract_switching", organizationId: process.env.E2E_EMPLOYER_ORG_ID });
      expect(href).not.toContain(encodeURIComponent(a.name.split(" ")[0]!));
      expect(href).not.toContain("Salary");
      // The page content only: the shared header's notification bell is not part of this feature (with more than 9
      // unread it shows "9+", which axe reports as label-content-name-mismatch).
      await expectNoA11yViolations(ops, { include: ["main"] });
    });

    await test.step("staff resolve the problem with what they found", async () => {
      const row = queueRow(ops, a);
      const form = row.getByTestId("contract-resolve-form");
      await waitForHydration(form);
      await chooseOption(ops, "What you found", "Fixed: the employer corrected the job or pay", form);
      await form.getByLabel("What you did").fill(`Spoke to the worker and the employer; salary corrected (E2E ${tag})`);
      await form.getByRole("button", { name: "Mark resolved" }).click();
      await expect(ops.getByText("Marked as resolved.")).toBeVisible();
      await expect(queueRow(ops, a)).toHaveCount(0);
      expect(await openCount()).toBe(openBefore - 1);

      await ops.goto(`${QUEUE}?show=resolved`);
      const resolved = queueRow(ops, a).getByTestId("contract-resolution");
      await expect(resolved).toContainText("Fixed: the employer corrected the job or pay");
      await expect(resolved).toContainText(`salary corrected (E2E ${tag})`);
      await expect(resolved).toContainText(opsUser.display_name);
      await expect(ops.getByRole("link", { name: "Resolved" })).toHaveAttribute("aria-current", "page");
      const audits = await query<{ metadata: string }>("select metadata::text as metadata from audit_logs where action = 'contract_check.resolved' and entity_id = $1", [rowA.id]);
      expect(audits.map((x) => JSON.parse(x.metadata))).toEqual([{ outcome: "fixed" }]);

      await ops.goto("/admin");
      await expect(tileNumber(contractTile(ops))).toHaveText(String(openBefore - 1));
    });

    await test.step("the CV page shows the answer and how it was resolved", async () => {
      await ops.goto(`/admin/cv-submissions/${a.id}`);
      const card = ops.getByTestId("cv-contract-check");
      await expect(card).toContainText("Different from the contract");
      await expect(card).toContainText("Resolved");
      await expect(card).toContainText("Fixed: the employer corrected the job or pay");
      await expect(card).toContainText(`salary corrected (E2E ${tag})`);
      await expect(card).toContainText(`“${COMMENT}”`);
      await expect(card.getByTestId("contract-record-form")).toHaveCount(0);
    });

    await test.step("staff record a 'Not sure' from a call on another CV, which alerts nobody", async () => {
      await ops.goto(`/admin/cv-submissions/${b.id}`);
      const card = ops.getByTestId("cv-contract-check");
      await expect(card).toContainText("Not answered yet: asked at each check-in until the worker answers.");
      const form = card.getByTestId("contract-record-form");
      await waitForHydration(form);
      await expectNoA11yViolations(ops, { include: ['[data-testid="cv-contract-check"]'] });
      await chooseOption(ops, "What the worker said", "Not sure", form);
      await form.getByLabel(/Their words/).fill(`Has not seen the contract yet (E2E ${tag})`);
      await form.getByRole("button", { name: "Record answer" }).click();
      await expect(ops.getByText("Answer recorded.")).toBeVisible();
      await expect(card).toContainText("Recorded by staff");
      await expect(card).toContainText("Open");
      await expect(card.getByTestId("contract-resolve-form")).toBeVisible();
      await expect(card.getByTestId("contract-record-form")).toHaveCount(0);

      const row = await contractRow(b.id);
      expect(row).toMatchObject({ answer: "not_sure", status: "open", source: "staff", checkin_id: null, answered_by_user_id: opsUser.id });
      expect(await alertTasks(row!.id, b), "no alert for an answer staff recorded").toEqual([]);

      await ops.goto(QUEUE);
      const queued = queueRow(ops, b);
      await expect(queued).toContainText("Recorded by staff");
      await expect(queued).toContainText("Not sure");
    });

    expect(pageErrors(), "page errors").toEqual([]);
    expect(serverErrors(), "server errors").toEqual([]);
  });

  test("a People Portal worker answers on the home page and cannot answer for another person's CV", async ({ browser }) => {
    test.setTimeout(300_000);
    const c = cvs.c;
    await linkCandidateTo(c);
    try {
      const page = await newPage(browser, "candidate", "/talent");
      const pageErrors = watchPageErrors(page);
      const serverErrors = watchServerErrors(page);
      const prompt = page.getByTestId("talent-contract-prompt");

      await test.step("the home page asks about the contract of the linked departed CV", async () => {
        await expect(prompt).toBeVisible();
        await expect(prompt).toContainText(en["portal.title"]!);
        await expect(prompt).toContainText(`Reference ${c.code} · ${c.trade}`);
        await expect(prompt.getByTestId("contract-question").getByRole("radio")).toHaveCount(3);
        await expectNoA11yViolations(page, { include: ['[data-testid="talent-contract-prompt"]'] });
      });

      await test.step("another person's CV id is refused like a missing one", async () => {
        const form = prompt.getByTestId("talent-contract-form");
        await waitForHydration(form);
        await form.locator('input[name="cvSubmissionId"]').evaluate((el, id) => ((el as HTMLInputElement).value = id), cvs.d.id);
        await form.getByLabel(en["contract.no"]!).check();
        await form.getByRole("button", { name: en["portal.send"] }).click();
        await expect(form.getByRole("alert")).toContainText(en["error.not_found"]!);
        expect(await contractRow(cvs.d.id), "nothing saved for the other CV").toBeNull();
        expect(await contractRow(c.id)).toBeNull();
      });

      await test.step("the worker answers 'Yes, the same' and is thanked", async () => {
        await page.reload();
        const form = prompt.getByTestId("talent-contract-form");
        await waitForHydration(form);
        await form.getByLabel(en["contract.yes"]!).check();
        await form.getByRole("button", { name: en["portal.send"] }).click();
        await expect(prompt.getByTestId("talent-contract-thanks")).toHaveText(en["portal.thanksOk"]!);
        const row = await contractRow(c.id);
        const user = await userByEmail(credentials("candidate")!.email);
        expect(row).toMatchObject({ answer: "yes", status: "ok", source: "portal", checkin_id: null, answered_by_user_id: user.id });
        expect(await alertTasks(row!.id, c), "no alert for a yes").toEqual([]);

        await page.reload();
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.getByTestId("talent-contract-prompt")).toHaveCount(0);
        await expect(page.getByTestId("talent-contract-open")).toHaveCount(0);
      });

      expect(pageErrors(), "page errors").toEqual([]);
      expect(serverErrors(), "server errors").toEqual([]);
      await page.context().close();
    } finally {
      await restoreCandidatePhone();
    }
  });

  test("switching the contract check off hides the question, the portal card and the home tile", async ({ browser }) => {
    test.setTimeout(300_000);
    const d = cvs.d;
    await linkCandidateTo(d);
    try {
      const worker = await newPage(browser);
      const candidate = await newPage(browser, "candidate", "/talent");
      const ops = await newPage(browser, "ops", "/admin");
      const errors = [worker, candidate, ops].map(watchPageErrors);

      await test.step("while on, the check-in link, the portal and the home page show it", async () => {
        await worker.goto(`/checkin/${d.checkinCode}?lang=en`);
        await rejectCookies(worker);
        await expect(worker.getByTestId("contract-question")).toBeVisible();
        await expect(candidate.getByTestId("talent-contract-prompt")).toContainText(`Reference ${d.code}`);
        await expect(contractTile(ops)).toBeVisible();
      });

      await switchContractChecks(false);
      try {
        await test.step("while off, nothing asks about the contract and staff see the off notice", async () => {
          await worker.reload();
          await expect(worker.getByTestId("checkin-form")).toBeVisible();
          await expect(worker.getByTestId("contract-question")).toHaveCount(0);
          await expect(worker.getByText(/Please answer 3 quick questions/)).toBeVisible();

          await candidate.reload();
          await expect(candidate.getByRole("heading", { level: 1 })).toBeVisible();
          await expect(candidate.getByTestId("talent-contract-prompt")).toHaveCount(0);

          await ops.reload();
          await expect(ops.getByRole("heading", { level: 1 })).toBeVisible();
          await expect(contractTile(ops)).toHaveCount(0);
          await ops.goto(QUEUE);
          await expect(ops.getByTestId("feature-off-notice")).toContainText("is switched off");
          await ops.goto(`/admin/cv-submissions/${d.id}`);
          await expect(ops.getByRole("heading", { level: 1 })).toBeVisible();
          await expect(ops.getByTestId("cv-contract-check")).toHaveCount(0);
        });
      } finally {
        await switchContractChecks(true);
      }

      await test.step("switched back on, the question is asked again", async () => {
        await worker.reload();
        await expect(worker.getByTestId("contract-question")).toBeVisible();
      });

      for (const pageErrors of errors) expect(pageErrors(), "page errors").toEqual([]);
      for (const p of [worker, candidate, ops]) await p.context().close();
    } finally {
      await restoreCandidatePhone();
    }
  });

  test("staff without candidates.manage cannot open the contract problems queue", async ({ browser }) => {
    test.setTimeout(180_000);
    const content = await newPage(browser, "content", "/admin");
    await expect(contractTile(content)).toHaveCount(0);
    // The queue has a loading screen, so the response has started (200) by the time the page refuses: check what renders.
    const response = await content.goto(QUEUE);
    expect(response?.status()).toBeLessThan(500);
    await expect(content.getByRole("heading", { level: 1, name: /don.t have access/i })).toBeVisible();
    await expect(content.getByRole("heading", { name: "Contract problems" })).toHaveCount(0);
    await expect(content.getByTestId("contract-problem-row")).toHaveCount(0);
    await expect(content.getByText(COMMENT)).toHaveCount(0);
    await content.context().close();
  });
});

# Monthly salary check for workers abroad (`src/modules/salary-checks`)

Once a month, every worker we placed abroad is asked one question about the month before: "Did you receive your full salary for <month> on time?" The answers are "Yes, full salary on time", "Yes, but it came late", "No, not paid yet" and "I was paid less", with an optional note. Amounts are never asked for. Late, not paid and paid less open an item for staff and alert them at once. Staff talk to the worker first, then the employer or agency, and record the outcome (or that the worker asked us not to act).

There is one row per placement (CV) and salary month in `worker_salary_checks` (layer 39, `src/db/schema/salary-checks.ts`). The daily task creates the rows. Staff send the private link on WhatsApp, and workers with a verified People Portal account also see the question on their home page.

- **Switch:** `ops.salary_checks`. It works only together with `ops.worker_checkins`, because the private link is the check-in link.
- **Permission:** `candidates.manage`. Sending on WhatsApp and seeing full phone numbers also needs `candidates.view_contact`.
- **Settings (Settings, Recruitment):**
  - `salary_checks.day_of_month`: the day the question goes out. Default 15, from 1 to 28.
  - `salary_checks.max_months`: after how many months it stops. Default 24, from 1 to 60.
- **Task:** `salary_checks.daily`, every 1440 minutes.

## Files

- `rules.ts` (client-safe):
  - Paths: `SALARY_CHECKS_PATH`, `salaryTabHref`, `salaryLinkPath`, `PORTAL_SALARY_ANCHOR`.
  - English admin labels: `SALARY_ANSWER_LABELS`, `SALARY_STATUS_LABELS`, `SALARY_OUTCOME_LABELS`, `SALARY_SOURCE_LABELS`, `SALARY_TAB_LABELS`, `STOP_REASON_TEXT`.
  - Month helpers.
  - Pure rules: `isSalaryProblem`, `statusForAnswer`, `decideStaffAnswer`, `askMonthFor`, `firstSalaryMonth`, `salaryMonthDue`, `salaryStopReason`, `problemStreak`, `watchReasonFor`, `salaryBadge`.
  - The WhatsApp texts.
  - The only value it imports from the schema is `SALARY_CHECK_PROBLEM_ANSWERS`.
- `schemas.ts` (client-safe): `linkSalaryAnswerSchema`, `portalSalaryAnswerSchema`, `staffSalaryAnswerSchema`, `resolveSalaryCheckSchema` and `salaryListQuerySchema`. A month is posted as `YYYY-MM` and stored as `YYYY-MM-01`.
- `queries.ts` (server-only): the reads below.
- `service.ts` (server-only): the writes below and the daily task.
- `i18n.ts` (server-only): `salaryTranslator`, `getSalaryT`, `salaryQuestionLabels`, `salaryFormLabels` (catalogue `worker-salary`).
- `actions.ts`: `answerSalaryByLinkAction`, `answerMySalaryCheckAction`, `recordSalaryAnswerAction`, `resolveSalaryCheckAction`.
- `tasks.ts`: registers `salary_checks.daily`.

## Pages and components

| Where | What |
|---|---|
| `/checkin/<code>/salary` | The worker's private salary page (noindex, no referrer, `?lang=en\|hi\|te`). It works with any check-in code of the CV and shows the question, "we are following up" or "nothing to answer now". It shows the first name and months only, never the employer. |
| `/checkin/<code>` | `SalaryCheckLinkCard` appears while a month waits for an answer. |
| `/talent` (home) | `SalaryCheckHomeCard` (`#salary-check`) is the same question for the latest Departed CV of the account's verified phone. It is never shown to minors. |
| `/admin/checkins/salary` | The queue. Tabs: Problems, To send, Sent no answer yet, Resolved, By employer. `?show=<tab>` selects a tab and `?org=<id>` filters by employer. With no tab given, it opens Problems when items are open, otherwise To send. While switched off it stays open so problems can be resolved, but To send and Sent rows show "Paused" instead of the send button. |
| `/admin/checkins/salary/<id>/whatsapp` | A GET route that redirects to WhatsApp. It marks the month sent and logs the phone reveal. It returns 401 when signed out, 404 when switched off or the id is unknown, 403 without permission or from another site, and 409 for a month that is no longer waiting. |
| `/admin/checkins` | `SalaryChecksTab` shows the count of open problems. |
| `/admin` | Two tiles: Salary problems from workers, and Salary checks to send. |
| `/admin/cv-submissions/<id>` | `CvSalaryChecksCard` shows the history (up to 24 months), why the placement is not asked (`STOP_REASON_TEXT`) and "Record what the worker said". |

## Public API

| Function | Who | What |
|---|---|---|
| `salaryChecksOn()` | any | Both switches are on. |
| `getPublicSalaryCheck(code)` / `salaryLinkDue(code)` | public page | The waiting month, the open month and the last answer for the CV of a check-in code. |
| `salaryCheckStateForUser(user)` | People Portal | `{ due, open }` for the latest Departed CV with the account's verified phone. |
| `answerSalaryCheckByLink(code, { month, answer, comment, lang }, { ipHash })` | public action | The CV comes from the code. Only a waiting month is accepted, and a month answered before returns `already`. Rate limits: `salary-check:<ipHash>` 20/h and `salary-check:link:<code>` 10/h. |
| `answerSalaryCheckAsWorker(user, { cvSubmissionId, month, answer, comment }, locale)` | People Portal action | The CV phone must equal the verified phone, otherwise `not_found`. Rate limit: `salary-check:user:<id>` 10/h. |
| `recordSalaryAnswer(ctx, { id, answer, comment })` | staff | Answers a waiting or unanswered month, or turns an on-time month into a problem. Anything else is `already_answered`. No alert. Keeps the worker's note when the staff comment is blank. |
| `resolveSalaryCheck(ctx, { id, outcome, note })` | staff | A conditional update on `status = 'open'`, so an item is closed once (`invalid_state` after). It needs no switch, so open items can still be closed after switching off. |
| `salaryCheckWhatsappHref(ctx, id)` | staff (+ `view_contact`) | A wa.me link with the first name, the month and the private link of the latest check-in, in the language the worker last answered in. |
| `listSalaryProblems(ctx, "open" \| "resolved", { organizationId })` | staff | Open: newest 300. Resolved: latest 100. The full phone only with `candidates.view_contact`, and each such view is logged. |
| `listSalaryChecksToSend(ctx)` / `listSentSalaryChecks(ctx)` | staff | Waiting months not yet sent, and already sent. The phone is always masked. |
| `countSalaryChecks(ctx)` | staff | `{ open, toSend, sent }`: the home tiles, the tab card and the queue tabs. |
| `salaryByEmployer(ctx, { months })` | staff | Numbers only (no names) per employer for the last 12 salary months. The answer columns count what workers said. `lateProblems` and `unpaidProblems` count problem months by the `isProblemMonth` rule (a month closed as "no real problem" does not count) and drive the watch-list link. Employers with open problems come first, then those with more problem months. |
| `recentMonthsForCvs`, `openHelpRequestsForCvs`, `salaryHistoryForCv`, `salaryEmployerName` | staff | The short history and streak on queue rows, the "Help request open" badge (read-only, empty while `ops.help_requests` is off), the CV page card and the employer filter chip. |
| `runSalaryChecksDaily(now)` | task | See below. |

## Who is asked, and when

On the day from the setting (or any later day of the month, so a missed day catches up), the task asks about the month before. A placement (CV) is asked when all of these hold:

- it is at the Departed stage;
- it has had at least one safety check-in, so there is a private link;
- it is the latest Departed CV with that phone number;
- the worker is not back: Returning workers shows no return marked available or closed, and no recorded contract end before the month;
- the month is between the first full calendar month after travel and the setting's number of months.

The first salary month is the first FULL calendar month after travel, because the day-30 safety check-in already asks about the first pay. `salaryStopReason` gives the same rules in the same order for the CV page card.

The task works in batches of 500 CVs (keyset on the CV id). Each placement is handled in one transaction:

1. Insert the waiting row (`on conflict (cv_submission_id, salary_month) do nothing`).
2. Close an older waiting month of the same CV as `no_answer`, so at most one month waits.
3. Nudge the worker's People Portal account: active, verified phone, never a minor.

After the batches, one staff digest goes out per salary month.

The same task also runs while switched off:

- it closes waiting months asked more than 35 days ago as `no_answer`;
- it deletes rows 24 months after their salary month, except open items, which are kept until resolved.

It is safe to run several times a day: each month is unique per CV, and the notifications have dedupe keys.

## States

`waiting → ok` (on time) or `open` (late, not paid, paid less) when the worker answers. `waiting → no_answer` after 35 days, or when the next month is asked.

Staff can also answer `waiting` or `no_answer` months. They can turn `ok → open` when a later call finds a problem. `open → resolved` takes an outcome:

- paid in full after we followed up;
- partly paid;
- still not paid;
- checked, no real problem;
- the worker asked us not to act.

A worker never closes or reopens an item, and nothing is reopened. Database CHECKs keep the answer, status, source, answered time and outcome consistent.

`organization_id` is copied from the CV's "supplied to" organisation when the row is made (and refreshed when the worker answers). That way the employer stays attached if the CV changes later.

## Alerts (`src/modules/notifications`)

- `salary.problem`: sent when a worker's answer (link or portal) opens an item. It goes in the same transaction to staff with `candidates.manage` (in-app, dedupe `salary.problem:<rowId>`) and to the business inbox email. The data holds:
  - the CV code, name, trade, employer and country;
  - the month and the answer words;
  - where the answer came from;
  - "N months in a row" from the second problem month in a row.

  It never holds the note, the phone or staff notes. Staff answers do not alert.
- `salary.check_due`: in-app and email to the worker's verified People Portal account. It holds the month only and links to `/talent#salary-check` (dedupe per row).
- `salary.checks_ready`: in-app to `candidates.manage` staff, once per salary month (dedupe `salary.checks_ready:<YYYY-MM>`). It holds how many months are waiting and how many workers were also told in the People Portal.

## Privacy (India DPDP)

- **Minimal data:** one answer per month and an optional note. The note asks people not to write amounts, bank or card details. No amounts are stored.
- **Staff only:** the worker's note and the staff note are for `candidates.manage` only. They never go into notifications, audit metadata (`salary_check.answered {answer, source, escalated}`, `salary_check.resolved {outcome}`), logs or analytics.
- **Phone numbers:** the full number only with `candidates.view_contact`.
  - Every Problems view that shows numbers is logged with `logDataAccess`.
  - Every WhatsApp send is logged too (`share`, reason "Salary check: WhatsApp").
  - To send, Sent and the CV page card never show the number.
- **Who never sees answers:** employers, partners and family. By employer shows counts, not names.
- **Worker pages:** the private page shows the first name and months only. The People Portal card shows the reference and trade, not the employer.
- **Retention:** rows are deleted 24 months after their salary month (open items wait until resolved). The row cascades with the CV.
- **Consent:** the worker is asked because we placed them and they agreed to check-ins. Answering is optional, and "the worker asked us not to act" is an outcome staff can record.

## Employer watch list

`src/components/admin/salary-checks/watch-list-link.tsx` is the only link to the watch list. It points at `/admin/employer-watch/new?organizationId=<id>&cv=<cvId>&source=checkin&reason=late_pay|unpaid_wages` (ids only). It shows when `ops.employer_watch` is on and the viewer has `orgs.manage` or `candidates.manage`. It is used on Problems and Resolved rows, on the CV page card and on By employer rows, only for problem months (`isProblemMonth`: a month closed as "no real problem" never offers it). This module never reads the watch-list tables.

## Translation

The worker-facing words are in the `worker-salary` catalogue (`src/i18n/messages/{en,hi,te}/worker-salary.json`, flat keys). Odia and Arabic fall back to English, as on `/checkin`. **The Hindi and Telugu copy is pending native-speaker review.**

Month names come from `Intl` in the worker's language. Admin pages, staff labels, the notification templates and the WhatsApp texts are English only.

## Tests

- `rules.test.ts`: labels against the schema enums, the answer, streak, month, first-month, stop and settings rules, and the texts.
- `schemas.test.ts`: form parsing, the note limit counted as the browser counts it, and the query params.
- `i18n.test.ts`: en/hi/te parity, placeholders, no "!", every key the form labels use, and months filled in.
- `src/components/salary-checks/salary-question.test.tsx`: accessible markup.
- `service.integration.test.ts`, against PostgreSQL:
  - who is asked and the nudges;
  - catch-up and dedupe;
  - link and portal answers, alerts and privacy;
  - rate limit;
  - staff record, escalate and resolve;
  - WhatsApp and access logs;
  - lists, counts and the employer summary;
  - stop reasons;
  - the no-answer sweep and retention.

  Run it on its own database:

  ```
  node scripts/test-db.mjs vsg_test_salary_checks
  DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_salary_checks npx vitest run --project integration src/modules/salary-checks
  node scripts/test-db.mjs vsg_test_salary_checks --drop
  ```

## Docs to add

- **DATA_MODEL:** row 39 `worker_salary_checks`:
  - one row per placement and salary month;
  - status waiting / ok / open / resolved / no_answer;
  - cascades with the CV, and the organisation is set null.
- **SCHEMA_NOTES:**
  - the unique `(cv_submission_id, salary_month)` with insert-on-conflict-do-nothing;
  - the month CHECK (first of the month);
  - the answer, resolved and text CHECKs.
- **DPDP data map:** salary answers and notes (staff only), with 24-month retention and the access logs on phone reveals.
- **ADMIN_GUIDE:** a "Monthly salary checks" section: when the question goes, sending on WhatsApp, handling problems, By employer and the watch list.
- **Features / settings / tasks / notifications lists:**
  - `ops.salary_checks` (needs `ops.worker_checkins`);
  - `salary_checks.day_of_month` and `salary_checks.max_months`;
  - `salary_checks.daily`;
  - `salary.problem`, `salary.check_due` and `salary.checks_ready`.

## Follow-ups

- Wire the WhatsApp opt-out check (`whatsappOptedOut(phone, "update")`) into `salaryCheckWhatsappHref`, and show "Opted out of WhatsApp" on To send rows. This is planned as the orchestrator's integration step.
- Send to many at once: today it is one WhatsApp click per worker.
- DPDP erasure and export for a worker should include their salary rows (the CV cascade covers erasure today).
- When Returning workers marks a worker back, no further month is asked. A month already waiting stays answerable (link and People Portal) until the 35-day sweep. It could be closed at once instead.

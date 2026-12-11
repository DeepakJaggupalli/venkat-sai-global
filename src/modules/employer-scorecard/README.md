# Employer scorecards (`ops.employer_scorecard`)

One page per employer that puts together everything our own records say about it: workers placed, feedback, reviews,
safety check-ins, help requests, contract and salary checks, returning workers, the watch list, requirements and
payments. It ends in a **signal** (Concern, Watch, Good or Not enough history) with every reason and its numbers.
The signal is a prompt for staff to look closer, never a decision: nothing is stored, flagged, blocked or sent.
Command Centre only.

## Files

| File | What it holds |
| --- | --- |
| `constants.ts` | Signal labels, tones and ranks, tabs, sort keys, sources and the switches each needs, help kinds that count, placed statuses, setting keys, defaults, bounds and limits (client-safe). |
| `types.ts` | Facts, reasons, list rows, the section summaries, `ScorecardPermissions`, `EmployerScorecard`. |
| `rules.ts` | Pure rules (unit-tested): `scorecardSources`, `scorecardThresholds`, `lookbackStart`, `monthStart`, `daysPastDue`, `employerSignal`, `signalRuleText`, `unionProblemWorkers`, `placedYears`, `compareRows`, `tabCounts`. |
| `links.ts` | `employerScorecardHref(id)`, `employerScorecardListHref(tab?)`. |
| `schemas.ts` | `scorecardListSchema` (tab, q) and `scorecardIdSchema` (uuid). |
| `sources/*.ts` | One grouped query per source for many employers at once (`placements`, `worker-voice`, `welfare`, `business`) and small SQL helpers (`sql.ts`). Server-only. |
| `queries.ts` | `listEmployerScorecards(ctx, input, now?)`, `getEmployerScorecard(ctx, id, now?)`, `getEmployerSignal(ctx, id, now?)`. Each checks the caller (`orgs.view` or `candidates.manage`, else `ActionError` code `forbidden`). |

UI: `src/components/admin/employer-scorecard/` (signal badge and panel, rule details, one component per section, the
employer-page card `EmployerScorecardCard` and the watch-list row link `ScorecardLink`) and
`src/app/admin/employer-scorecard/` (list and `[id]`). The layout checks staff access and the switch before any
loading state streams.

## The signal

Limits come from Settings, Recruitment (`employer_scorecard.*`): counted months (default 24), workers with a problem for
Concern (3), overdue days for Watch (30) and for Concern (90). `scorecardThresholds` clamps them to the catalogue bounds
and keeps the Concern days above the Watch days.

- **Concern** when any of: marked Do not send on the watch list; a contract check closed as Not fixed in the counted
  months; the Concern number of different workers had a problem in the counted months; an unpaid invoice is the
  Concern days or more past due.
- **Watch** when any of: on the watch list as Watch; at least 1 worker had a problem; an unpaid invoice is the Watch
  days or more past due; invoices paid in the counted months were the Watch days or more late on average.
- Otherwise **Good** when we placed at least one worker there, else **Not enough history**.

Every reason that applies is listed, Concern reasons first. The same rule in words (`signalRuleText`) is printed on the
list and on every scorecard with the current limits. It leaves switched-off sources out of the rule and names them
("Not read while switched off in Settings, Modules: …") after the list of records read. While a source that can change
the signal (watch list, help requests, contract, safety or salary checks) is off, the Good reason says "nothing in the
records we read" instead of "nothing in our records".

A **worker with a problem** is a CV (counted once across sources) with, in the counted months: a help request of kind
Not safe, Salary not paid, Passport taken or Work/food/stay not as promised, unless closed as not needed; a contract
check answered Different or Not sure, unless closed as No difference; a safety check-in answered not paid on time or not
treated well; a salary check answered Paid late, Not paid or Paid less, unless staff found no real problem.

**Placed**: a Send your CV journey that reached Departed (year of `statusChangedAt` in the office time zone), or a
hiring-pipeline placement joined, completed or needing a replacement (year of `joinedOn`, else `placedOn`). The two are
shown side by side and never merged per person.

## Sources and switches

| Source | Switches needed | Notes |
| --- | --- | --- |
| Watch list | `ops.employer_watch` | Effective level from `employer-watch/rules`; history without details or clear reasons. |
| Help requests | `ops.help_requests` | Attributed through the CV's employer. |
| Contract checks | `ops.worker_checkins` + `ops.contract_checks` | `coalesce(organization_id, cv.placed_organization_id)`. |
| Safety check-ins | `ops.worker_checkins` | Attributed through the CV's employer. |
| Salary checks | `ops.worker_checkins` + `ops.salary_checks` | Reads `worker_salary_checks` directly (per the wave 4 contract): only `cv_submission_id`, `organization_id`, `salary_month`, `answer`, `status`, `outcome`, never the comment or staff note. Months from the first of the counted start month. |
| Employer feedback | `ops.employer_feedback` | Information only. |
| Reviews from workers | `site.worker_reviews` | Rejected reviews are left out. Information only. |
| Returning workers | `ops.returning_workers` | Information only. |
| Requirements, invoices | none (core records) | Drafts are left out. Invoices: document type invoice, not draft or void. |

A switched-off source is not read, its section is hidden (null), it never changes the signal and the rule text names it
as not read.

## Permissions per section

- The page, the list and the employer-page card: `orgs.view` or `candidates.manage` (the same people as the watch
  list). The signal and every count are the same for every viewer.
- CV codes link to the CV page with `candidates.view`.
- Help request links, the latest contract-check answers per worker, review texts and returning-worker notes:
  `candidates.manage` (the same as the help request and contract problems pages). The counts show to every viewer.
- Requirement codes and titles: `requirements.view`.
- Payment amounts per currency: `commercial.view` (amounts are never added, converted or compared across currencies;
  the signal uses days only).
- "Add to the watch list" (`employerWatchNewHref({ organizationId })`, prefilled): `orgs.manage` or `candidates.manage`, watch list on.
- The settings link in the rule: `settings.view`.

## Privacy

Counts and labels only. Never worker names (CV codes only), help messages, contract or salary comments, staff notes,
check-in messages, watch flag details, invoice internal notes, phone numbers or emails. `privacy.test.ts` fails if any
file outside the Command Centre, or in notifications, exports or backup, imports this module or its components. The
scorecard sends nothing: no notifications, tasks, audit entries or WhatsApp links.

## Switch off

`ops.employer_scorecard` off: the pages return "page not found", the sidebar link, the help guide section, the
employer-page card and the watch-list row links disappear. No data changes.

## Known limits

- Workers count only when staff set the CV's employer (`placed_organization_id`); help requests from an account
  without a CV and public requirements cannot be attributed. The page says so.
- A person who went through both a CV journey and the hiring pipeline may be counted in both columns.
- The list reads at most 2000 employers (by name) per request and says so when there are more.
- A new help request kind is not a problem until it is added to `EMPLOYER_PROBLEM_HELP_KINDS` (the unit test lists the
  excluded kinds).

## Tests

- Unit: `rules.test.ts`, `schemas.test.ts`, `privacy.test.ts`.
- Integration: `scorecard.integration.test.ts` (isolated database, see the file header).

## Docs to add

- `docs/ADMIN_GUIDE.md`, section "Employer scorecards": where the page is (Recruitment, Employer scorecards; the card
  on each employer page; the Scorecard link on watch-list rows), what each signal means, the rule and the four settings
  (Settings, Recruitment), that only workers whose CV names the employer are counted, and that the signal never blocks
  or flags anything by itself (use the watch list for that).
- `docs/FEATURES.md` (or the switch list): `ops.employer_scorecard`, what switching it off hides.

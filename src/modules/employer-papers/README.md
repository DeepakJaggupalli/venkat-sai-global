# employer-papers

The employer's papers for each workforce requirement (job opening): demand letter, power of attorney, employment
contract and any other paper staff need to keep with it. Each paper has its scan, a reference number, issue and expiry
dates, attestation (not attested yet, attested, not needed) with an optional date, and staff notes. Staff only: the
papers never appear in the Employer, Partner or People portals.

Table `employer_papers` (`src/db/schema/employer-papers.ts`, migration 0015). Several papers of one kind are allowed
(a second demand letter, one contract per trade, named with the optional title). Deleting a paper deletes the row and
soft-deletes its file (purged after 30 days); the audit trail keeps the metadata.

## Where it shows

- `/admin/requirements/[id]`: the "Employer papers" card (`src/app/admin/requirements/_components/employer-papers-card.tsx`)
  with the add and edit dialogs, the expiry and attestation badges and a "Missing papers" callout.
- `/admin/requirements`: the "Papers" column in the table view (`employer-papers-column.tsx`): N expired, N missing,
  Expires in N days, Attestation pending, All papers in, N papers, or a dash.

"Missing" applies only to requirements in delivery (`REQUIREMENT_DELIVERY_STATUSES`: approved up to filled) whose work
country is recorded and is not `platform.home_country`. Jobs at home and requirements without a country are never
flagged (the card says so when the country is missing).

## Public API

| Function | File | Use |
|---|---|---|
| `getEmployerPapersPanel(ctx, ref)` | `queries.ts` | The card: papers in kind order, authorised file URLs (null until the scan passed), summary, `expected`, `countryUnknown`, `warningDays` |
| `requirementPaperSummaries(ctx, refs)` | `queries.ts` | The column: one summary per requirement, one query |
| `businessToday(now?)`, `employerPaperWarningDays()` | `queries.ts` | Today in `env().DEFAULT_TIMEZONE`; the warning window with fallback 30 |
| `addEmployerPaper`, `updateEmployerPaper`, `deleteEmployerPaper` | `service.ts` | Writes (transaction, audit, file checks) |
| `addEmployerPaperAction`, `updateEmployerPaperAction`, `deleteEmployerPaperAction` | `actions.ts` | Server Actions used by the card |
| `runEmployerPaperExpiryAlerts(now?)` | `alerts.ts` | The daily digest |
| `paperExpiry`, `expiryBadge`, `papersExpected`, `summarisePapers`, `paperBadge`, `paperName`, `paperAlertLine` | `rules.ts` | Pure, client-safe |
| labels, value lists, tones, `REQUIRED_PAPER_KINDS`, `PAPER_EXPECTED_STATUSES`, `PAPER_ALERT_STATUSES` | `constants.ts` | Client-safe |
| `employerPaperCreateSchema`, `employerPaperUpdateSchema`, `employerPaperDeleteSchema` | `schemas.ts` | Client-safe zod |

## Authorisation

| Who | Can |
|---|---|
| `requirements.view` | See the card and the column, open and download the files (`GET /api/v1/files/[id]`, reads logged, `no-store`) |
| `requirements.manage` | Upload `employer_paper` files, add, edit, replace and delete papers; receives the daily digest |

Every service function re-checks the permission and loads the requirement and the paper by id. A file can be linked
only by the staff member who uploaded it, with the `employer_paper` purpose, when it is not infected and not already
linked to another paper (`employer_papers_file_uq` is the safety net). Audit actions: `employer_paper.added`,
`employer_paper.updated` (changed field names, `previousFileId` on replacement) and `employer_paper.deleted`. Notes are
never written to audit metadata, notifications or logs.

## File purpose

`employer_paper` (`src/modules/files/policies.ts`): PDF, JPG, PNG or WebP, up to 4 MB (under the Vercel request
limit), private, sensitive (data category `organization_documents`), malware-scanned, image metadata stripped. Upload:
staff with `requirements.manage`; read: `requirements.view`. No organisation access.

## Daily task, setting and switch

- Task `employer_papers.expiry_alerts` (daily, 00:00 UTC bucket, about 05:30 India time): one digest in-app to staff
  with `requirements.manage` plus a copy to `notifications.business_inbox_email` (event
  `employer_papers.expiry_digest`), for papers that entered the warning window or expired in the last 30 days. Each paper
  alerts once per stage and expiry date (`expiry_alerted_for`, `expired_alerted_for`), so a renewed paper is watched
  again. Papers of drafts, cancelled and closed requirements are not watched. At most 500 papers per run; claims and
  notifications share one transaction, so a failure rolls back and the task retries.
- Setting `employer_papers.expiry_warning_days` (Settings, Recruitment; default 30, 1 to 180): the window for the
  "Expires in N days" badges, the column and the digest.
- Switch `ops.employer_papers` (Settings, Modules, Recruitment): off hides the card and the column, the actions answer
  `feature_off` and the task sends nothing. File links already known still open for authorised staff.

## Tests

`rules.test.ts`, `schemas.test.ts`, `constants.test.ts`, `file-policy.test.ts` (unit) and
`service.integration.test.ts`:

```
node scripts/test-db.mjs vsg_test_papers
DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_papers npx vitest run --project integration src/modules/employer-papers
node scripts/test-db.mjs vsg_test_papers --drop
```

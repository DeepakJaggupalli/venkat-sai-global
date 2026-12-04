# Contract check after arrival (`src/modules/contract-checks`)

Each safety check-in, and the People Portal home, asks the worker "Is your job and pay the same as your contract?" (Yes / No / Not sure, optional comment) until they answer. There is one answer per placement (CV) in `worker_contract_checks`, created by the first answer. "No" and "Not sure" open an item and alert staff at once. Staff close it at `/admin/checkins/contracts` with an outcome and a note.

Switch: `ops.contract_checks` (works only together with `ops.worker_checkins`). Permission: `candidates.manage`. There is no setting and no scheduled task: the question rides on the check-ins that `checkins.create` already makes.

## Files

- `rules.ts` (client-safe): English admin labels (`CONTRACT_ANSWER_LABELS`, `CONTRACT_STATUS_LABELS`, `CONTRACT_OUTCOME_LABELS`, `CONTRACT_SOURCE_LABELS`), value tuples, `CONTRACT_PROBLEMS_PATH`, and the pure rules `isContractProblem`, `statusForAnswer`, `decideWorkerAnswer`, `decideStaffAnswer`, `contractBadge`, `sourceText`.
- `schemas.ts` (client-safe): `contractAnswerFields` (spread into the public check-in schema), `portalContractAnswerSchema`, `staffContractAnswerSchema`, `resolveContractCheckSchema`.
- `service.ts` (server-only): the public API below.

## Public API (`service.ts`)

| Function | Who | What |
|---|---|---|
| `contractChecksOn()` | any | Both switches on. |
| `contractQuestionDue(checkinCode)` | public page | Switches on, the CV is Departed and has no answer yet. |
| `answerContractCheckByCheckin(code, { answer, comment }, { ipHash })` | check-in action | The CV and check-in are resolved from the private code. Rate limit `contract-check:<ipHash>` 20/h. Writes nothing while switched off. Returns `{ problem }`. |
| `contractCheckStateForUser(user)` | People Portal | `{ due, open }` for departed CVs with the account's verified phone that already had a check-in. |
| `answerContractCheckAsWorker(user, cvSubmissionId, input)` | People Portal action | CV phone must equal the verified phone (`not_found` otherwise); a check-in must exist (`invalid_state`). Rate limit `contract-check:user:<id>` 10/h. |
| `recordContractAnswer(ctx, cvSubmissionId, input)` | staff | An answer from a call: inserts, or turns a "yes" into an open problem; `already_answered` otherwise. No alert. Its action needs both switches on; resolving does not, so items still open can be closed after the question is switched off. |
| `listContractProblems(ctx, "open" \| "resolved")` | staff | Queue items (open: newest 300; resolved: latest 100). The full phone number only with `candidates.view_contact` (each such view is logged with `logDataAccess`); otherwise `phone` is null and the row shows `phoneMasked` without WhatsApp and Call. |
| `countOpenContractChecks(ctx)` | staff | Home tile and tab card. |
| `contractSummariesForCvs(ctx, cvIds)` | staff | Badges on Worker check-ins rows. |
| `contractCheckForCv(ctx, cvSubmissionId)` | staff | The CV page card. |
| `resolveContractCheck(ctx, id, { outcome, note })` | staff | Conditional update (`status = 'open'`), so an item is closed once (`invalid_state` after). |

## States

`(none) → ok` (yes) or `open` (no / not sure). `ok → open` only when a later "no" / "not sure" arrives (another check-in, the portal, or staff after a call). `open → resolved` when staff record the outcome. A worker never closes or reopens an item; there is no reopening. Writes are `insert … on conflict (cv_submission_id) do nothing`, then a locked read and the escalation update, all in one transaction. Database CHECKs keep the answer and status consistent.

`organization_id` is copied from the CV's "supplied to" organisation when the answer is written, so the employer stays attached if the CV changes later.

## Alerts

When a worker's answer (check-in or portal) makes the row open, `checkin.contract_problem` goes in the same transaction to staff with `candidates.manage` (in-app, dedupe key per row) and to the business inbox email. A row becomes open at most once, so this happens at most once per row. The data holds the CV code, name, trade, employer, country, the answer words and where it came from. It never holds the comment, the phone number or staff notes.

## Privacy

- The worker's comment and the staff note are staff-only (`candidates.manage`). They never go into notifications, audit metadata (`contract_check.answered {answer, source, escalated}`, `contract_check.resolved {outcome}`), logs or analytics.
- Phone numbers follow the CV rule: full only with `candidates.view_contact`, and each queue view that shows them is logged. The CV page card never shows the number.
- Employers, partners and family never see contract answers.
- The People Portal card shows only the reference and trade, not the employer, in case a phone is shared. Minors are never asked.
- The row cascades with the CV; `organization_id` is set null if the organisation is deleted.

## Employer watch list

`src/components/admin/contract-checks/watch-list-link.tsx` is the only link to the watch list: `/admin/employer-watch/new?cv=<cvSubmissionId>&source=checkin&reason=contract_switching[&organizationId=<uuid>]` (ids only). It shows when `ops.employer_watch` is on and the viewer has `orgs.manage` or `candidates.manage`. This module never reads the watch-list tables.

## Translation

The worker-facing words are in the `checkin` catalogue (`src/i18n/messages/{en,hi,te}/checkin.json`), loaded by `src/modules/checkins/i18n.ts`. **The Hindi and Telugu copy is pending native-speaker review.** Admin pages, staff labels and the notification template are English only. The prefilled WhatsApp text to the office stays English.

# Employer interviewer score sheets (`src/modules/interview-scores`)

Switch: `ops.interview_scores` (Recruitment, default on). Every surface also needs `ops.interview_days`.
Tables: `interview_score_sheets`, `interview_scores` (`src/db/schema/interview-scores.ts`, layer 45, migration 0019).

On an interview day (a booking slot of kind `interview`) staff choose what the employer scores and share **one** private,
expiring link for the day. The employer's interviewer opens `/interview-scores/<token>`, sees the day's people as
"Candidate N" with name, trade and walk-in token number, and saves per person a 1 to 5 score per criterion, a decision
(Selected / Hold / Not selected = the existing `slot_bookings.outcome` values `selected` / `waitlisted` /
`not_selected`), a short note and their name. Employer Portal members of the requirement's organisation
(`employer.interviews.manage`) score the same sheets without the link; the entry point is the card on their requirement
page, which needs `employer.requirements.manage` too (see Follow-ups). Staff see the
results on `/admin/bookings/[id]/scores` and on the requirement page, type in paper sheets, and apply a decision with
one click. **Nothing is applied automatically.**

## Public API

| Function | File | Use |
|---|---|---|
| `getSheetForSlot(ctx, slotId)` | queries.ts | Staff score sheets page (sheet, people, CV/profile links, criteria lock) |
| `sheetSummaryForSlot(ctx, slotId)` | queries.ts | Card on the interview day page |
| `listRequirementResults(ctx, requirementId)` | queries.ts | Card on `/admin/requirements/[id]` |
| `listPortalSheets(ctx, requirementId)`, `loadPortalSheet(...)` | queries.ts | Employer Portal (organisation-scoped) |
| `countScoredBetween(from, to)` | queries.ts | Owner weekly report (counts only: days, people, selected, hold, notSelected, applied) |
| `listUnappliedDecisions(ctx, limit)` | queries.ts | Staff follow-ups: decisions of the last 30 days not applied, or changed since applied (no names) |
| `saveCriteria`, `shareSheet`, `stopSheet`, `currentLink`, `saveStaffScore`, `applyDecision`, `ensureRows`, `syncSheetRows`, `deleteOldScores` | service.ts | Staff writes and retention |
| `resolveSheetLink`, `loadLinkPage`, `recordSheetOpen`, `saveLinkScore`, `saveMemberScore`, `loadPortalPage` | public.ts | The employer's side (link and portal) |

Actions (`actions.ts`, staff): `saveCriteriaAction`, `shareSheetAction`, `sheetLinkAction`, `stopSheetAction`,
`saveStaffScoreAction`, `applyDecisionAction`. The link's `saveLinkScoreAction` lives in
`src/app/(public)/interview-scores/[token]/actions.ts`; the portal's `saveMemberScoreAction` in
`src/app/employer/(workspace)/requirements/[id]/interview-scores/actions.ts`.

## Rules

- **Criteria**: library `trade_skill`, `safety`, `experience`, `communication`, `attitude` (labels fixed) plus up to three
  custom (`custom_1..3`, 1 to 60 characters, no phone numbers or emails: `contactDetailIn`); 1 to 8 in all. A new sheet
  starts from the newest sheet of the same requirement, else the five library criteria. Frozen once anyone on the sheet
  has a score or a decision (results stay comparable). Requirement results average library criteria by key and custom
  ones by label.
- **Who is on a sheet**: individual (`organizationName` null, 1 seat), not cancelled bookings get a row with the next
  "Candidate N" number (never reused; `lastNumber` under the sheet's row lock). Rows are made when the sheet is set up
  or shared and when the employer or staff open it (walk-ins added at the desk). A cancelled booking keeps its row but
  leaves the employer's list. People under 18 (the interview-day pack's rule: `candidateIsMinorSql` on the booking's
  account / verified-number profile, by name) are hidden from the employer and cannot be scored; staff see them flagged.
- **Scores**: whole numbers 1 to 5 for the sheet's own keys (zod, service and the DB check). A decision needs every
  criterion; without one a partly filled sheet is a draft. Scoring opens on the interview date (venue time).
  Optimistic check: the form carries the person's last save time (`expectedScoredAt`); a save over a newer save is
  refused ("saved by someone else a moment ago").
- **The link**: signed token (purpose `interview-scores`, subject = sheet id, version = `linkVersion`, hard cap 30 days
  after issue). Works until the end of the interview date plus `interview_scores.link_days_after` (0 to 14, default 3,
  venue time), while the sheet is `shared`, the day is not cancelled and both switches are on. Share again and Stop
  link raise the version, so every older copy stops working. Forged or unknown tokens 404; genuine older or expired
  ones show a notice. Link previews get a page without data. The link is not tied to the requirement's status.
- **Apply**: `applyDecision` calls `setBookingOutcome` unchanged (which also marks the person as come) and, for Selected
  with "Also move CV" ticked, `setCvSubmissionStatus(..., "selected")` for the CV under the booking's name (same rule as
  the pack; needs `candidates.view` + `candidates.manage`; only from received, contacted, trade test or on hold).
  The button sends the decision staff saw: if the employer changed it since, nothing is applied (conflict) and the row
  reloads. What staff confirmed is what is applied and recorded in `appliedDecision`, so an employer change that lands
  during the click, or any later one, shows as "Changed since applied".
- **Alert**: `interview_scores.submitted` (in-app + email) to the requirement's owner, the day's creator and the sharer
  (active staff), else everyone with `recruitment.assessments`; one per sheet per 10 minutes; counts only. Staff typing
  in paper sheets sends none.
- **Retention**: `interview_scores.daily` deletes the sheets (and with them every score, note and interviewer name) of
  days older than `interview_scores.keep_months` (3 to 120, default 24). The applied result stays on the booking. Runs
  while the switch is off too.

## Privacy and security

- Workers never see scores, decisions, notes or interviewer names (no talent or `/status` surface reads these tables).
- The employer sees number, name, trade and walk-in token number only: never phone, email, staff notes, agency names or
  CV data. The pages are `noindex`, `no-referrer`, generically titled, and `/interview-scores` is excluded from analytics.
- Each counted open (once per 30 minutes per IP hash, or per portal member) writes a `data_access_logs` row per person
  shown (`slot_booking`, view, profile); staff printing filled sheets logs a download per person.
- Audit rows carry counts, numbers and versions only (`interview_score_sheet.criteria_saved` / `shared` /
  `shared_again` / `stopped` / `retention_deleted`, `interview_score.saved` with an anonymous actor for the link,
  `interview_score.applied`). Tokens are never logged.
- Rate limits: page 60 per 10 minutes per IP hash; saves 120 per hour per IP hash and 300 per hour per sheet (the portal
  shares the per-sheet limit).
- Scores and employer notes must never be used as worker story content.

## Routes

- `/admin/bookings/[id]/scores` (+ `/print`, `?blank=1`): staff, `recruitment.assessments`.
- `/admin/bookings/[id]`: `SlotScoresCard` (interview days). `/admin/requirements/[id]`: `RequirementScoresCard`.
- `/interview-scores/[token]`, `/[number]`, `/print`: the private link.
- `/employer/requirements/[id]`: `InterviewScoresCard`; `/employer/requirements/[id]/interview-scores/[sheetId]` and
  `/[number]`: portal members with `employer.interviews.manage`. Their breadcrumb and back link lead to the requirement
  for members with `employer.requirements.manage`, else to Interviews (`portalSheetTrail`), never to a page they cannot
  open.

## Follow-ups (not in this module)

- Integration step: "Ask for documents" on a Selected row (document request links' `newRequestHref`), owner report
  wiring of `countScoredBetween`, staff follow-ups from `listUnappliedDecisions`.
- Integration step, Employer Portal entry point: the default Hiring Manager and Recruiter roles have
  `employer.interviews.manage` (they may score) but not `employer.requirements.manage`, so they cannot open the
  requirement page that holds `InterviewScoresCard`; today they score through the private link only. Show the open
  score sheets on `/employer/interviews` (and `/agency/interviews`): an organisation-wide `listPortalSheets` (every
  requirement of `ctx.organization`, same `live` filter) and `InterviewScoresCard` without a requirement. That page is
  not this feature's file this wave. The Travel Agency Portal guide has no score-sheet section yet either (no anchor).
- Privacy export and the DPDP data map: score rows are linked to a person through `slot_bookings`; they cascade on
  booking deletion and expire with `keep_months`. Add them to `src/modules/privacy` export/erasure maps (owned
  elsewhere) if bookings are added there.
- hi/te: none. Every surface is staff or employer (English only).

## Docs to add

**DATA_MODEL.md, layer 45 (employer interviewer score sheets)**: `interview_score_sheets` (one per interview day,
unique `slot_id`; `criteria` jsonb 1 to 8 `{ key, label }`; `status` draft / shared / stopped; `link_version`,
`link_issued_at`, `expires_at`, shared / stopped by and at, `last_number`, `last_opened_at`, `last_scored_at`) and
`interview_scores` (one per individual booking, unique `slot_booking_id`, unique (`sheet_id`, `number`); `scores`
jsonb criterion key to whole 1 to 5; `decision` = `SLOT_BOOKING_OUTCOMES`; `note` ≤ 500; `interviewer_name` ≤ 120;
`source` employer_link / employer_portal / staff; `scored_at`, `scored_by_user_id`; `applied_decision`, `applied_at`,
`applied_by_user_id`). Cascades from the slot and the booking; users set null.

**ADMIN_GUIDE.md, "Employer interview score sheets"**:
1. Open the interview day in Bookings and tap **Set up score sheet** (or Open score sheets).
2. Tick what the employer scores, add up to three of your own, put them in order and save. Once anyone is scored the
   criteria are locked.
3. Tap **Share link**, then **Copy link** (and Send on WhatsApp to the requirement's contact). The link works until the
   end of the interview day plus the days in Settings (Recruitment, "Interview score sheet links work for"). **Share
   again** makes a new link and stops the old one; **Stop link** stops it at once. Employer Portal members of the
   requirement's company who manage requirements can also score from their requirement page while the link works.
4. Paper: **Print blank sheets** (one person per page, plus spare sheets), then **Type in scores** next to each person.
5. Results: each person's scores, average, the employer's decision, note and interviewer. Tap **Apply** to set the
   booking result (for Selected, tick "Also move CV ... to Selected" to move the linked CV). "Changed since applied"
   means the employer changed their decision afterwards.
6. Group bookings are never on the sheet: add each worker as an individual booking at the desk. People under 18 are
   never shown to the employer.
7. Settings, Recruitment: "Interview score sheets: keep scores and notes for (months)" deletes old sheets; the applied
   result stays on the booking.

**SCHEMA_NOTES §13**: `interview_scores_scores_chk` uses `jsonb_path_exists` without vars (immutable) to require whole
numbers 1 to 5; `interview_scores_scored_chk` ties `scored_at` and `source` together and requires `scored_at` for a
decision; `interview_scores_applied_chk` ties `applied_decision` and `applied_at`.

**DPDP data map**: interview scores (employer's assessment of a booked person): purpose = the employer's interview on
an interview day the person booked; recipients = Venkat Sai staff (`recruitment.assessments`) and the employer
(their own scores); retention = `interview_scores.keep_months` (default 24 months after the interview date); never
shown to the worker; minors excluded.

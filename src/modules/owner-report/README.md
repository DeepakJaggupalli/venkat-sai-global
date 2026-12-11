# Owner weekly report (`src/modules/owner-report`)

A one-page, printable report for the owner at `/admin/reports/weekly`: a calendar week (Monday to Sunday) or a calendar
month, both in India time, with every figure next to the same figure for the period before and the change
(`+3`, `-2`, `Same`). It complements the Owner overview (`/admin/overview`, rolling 7/30/90 days, charts) and does not
replace it. No tables of its own and no migration: every figure is a count or a sum over our own records.

Switch: `reports.owner_weekly` (category Reports, on by default). Permission: `dashboard.view`, plus the permission of
the list each section summarises.

## Periods (`periods.ts`, pure)

- Period = `[from, to)` at India midnight (UTC+05:30, fixed). Date columns (booking days, token days) use
  `[startDay, toDay)` as `YYYY-MM-DD`.
- Default: the last completed week (or month). `start` is snapped to its Monday or the 1st; a future start shows the
  current period; a start older than 24 months, or an impossible date, shows the default.
- The current period is allowed "so far" (`partial`) and is compared with the same elapsed time of the period before
  (`prevTo = prevFrom + (now - from)`; date columns: the same number of days).
- "Now" figures (workers abroad, open help requests, open requirements, open money reports, unpaid after the due date)
  are the state right now, shown once with no comparison.

## What it counts (`sections.ts` + `queries.ts`)

| Section | Needs | Figures (switch) |
|---|---|---|
| New CVs and where they came from | candidates.view | New CVs (`cv_submissions.created_at`); by source website / import / staff; sent from a requirement poster (`site.requirements`) |
| Bookings and attendance | recruitment.assessments | Seats booked (`slot_bookings.created_at`, not cancelled); seats on days in the period, attended, did not come (`booking_slots.date`, slot and booking not cancelled) (`site.bookings`); seen at the token desk (`walkin_queue_tokens` served on `walkin_queue_days.date`) (`ops.walkin_queue`) |
| Trade tests | recruitment.assessments | Trade test sessions held (`site.bookings`); Venkat Sai assessments completed, passed, not passed, retest advised (`skill_assessments.completed_at`, status completed; the link opens completed assessments with the period's days as `from`/`to`, which the list applies to the scheduled date) |
| Interviews and selections | per figure | Interview days held, seats attended, selected at interview days (`slot_bookings.outcome_at`) (recruitment.assessments, `ops.interview_days`); Employer Portal interviews held (`interviews.scheduled_start`, completed) (recruitment.view, `portal.employer`); CVs moved to Selected (distinct CVs with a stage event to `selected`) (candidates.view) |
| Employer score sheets | recruitment.assessments, `ops.interview_days` | Interview days scored by the employer, people scored (`interview_scores.scored_at`), decisions applied by staff (`applied_at`) (`ops.interview_scores`) |
| Document requests | candidates.view and candidates.manage, `ops.document_requests` | Requests made (`created_at`), completed (`closed_at`, status completed), documents accepted (`document_request_items.reviewed_at`); documents waiting for review now |
| Departures and workers abroad | per figure | CVs moved to Departed (candidates.view); People Portal placements departed (`mobilisation_records.departed_at`) (recruitment.mobilisation); workers abroad now (CV Departed, no `worker_returns` row other than `abroad`) (candidates.view); back and asking for a new job (`worker_returns.created_at`) (candidates.manage, `ops.returning_workers`). The two departure lines are never added. |
| Workers abroad: problems | candidates.manage | Help requests opened, closed (`resolved_at`), still open now (`ops.help_requests`); salary problems reported (`answered_at`, answer in `SALARY_CHECK_PROBLEM_ANSWERS`) and closed (`ops.salary_checks`); contract problems reported (answer no / not sure) and closed (`ops.contract_checks`) |
| Employer requirements | requirements.view | Received (not draft, `coalesce(submitted_at, created_at)`); filled (`coalesce(closed_at, updated_at)`); positions filled in those (`requirement_lines.filled_count`); open now (`OPEN_REQUIREMENT` from owner-overview) |
| Invoices and payments | commercial.view | Per currency, count and amount: invoices issued and paid (real invoices, not draft or void); money received net of refunds (succeeded or partially refunded payments); unpaid after the due date now (links to the `overdue` invoices, which the daily commercial task marks). Never added across currencies. |
| Refer a friend | candidates.manage, `site.referrals` | Referred friends counted; referrals not counted (own number, already known, monthly limit). No reward amounts. |
| Worker stories | candidates.manage, `site.worker_stories` | Stories received (`created_at`), published (`published_at`), withdrawn by the worker (`withdrawn_at`); waiting for our review now. Never the text or names. |
| Sourcing partners | partners.view | Candidates sent by partners (not withdrawn) (`portal.recruiter`); reports of a partner asking for money, and still open now (`ops.partner_trust`). Never partner names. |
| WhatsApp messages | candidates.view and candidates.manage (both, as the WhatsApp page), `ops.whatsapp_batches` | Batches made; chats marked sent (`done_at`) |
| Staff tasks and follow-ups | tasks.team, `ops.staff_tasks` | Tasks created, tasks done (`completed_at`); open tasks overdue now. Never titles or names. |

Each table is scanned once for both periods (`count(*) filter (where ...)` per period). A figure or section the viewer
may not see, or whose feature is off, never runs its query. A figure needs its section's permission and its own (both
when both are set). Figure links are set only when the viewer may open the list.

The employer score sheet, document request, worker story and staff task figures come from those features' own
counts-only functions (`countScoredBetween`, `weeklyDocumentRequestStats`, `storyWeekSummary`, `staffTaskStats`), each
called once for the period and once for the period before (`fromFeature` in `queries.ts`).

## Print, PDF and email

- Print: the page's print CSS prints only `#owner-report` (A4).
- PDF: `GET /admin/reports/weekly/pdf?period=&start=` (staff, `dashboard.view`, staff 2FA rule, switch, 30 an hour,
  `Cache-Control: private, no-store`, `X-Robots-Tag: noindex`), built with pdf-lib from the same report model; money as
  `AED 12,500.00`. Audited as `owner_report.pdf_downloaded` (period and section keys only).
- Monday email: settings `owner_report.email_enabled` (default off) and `owner_report.email_user_ids` (max 20), edited on
  `/admin/reports/weekly/email` (`settings.manage` + `dashboard.view`; others see them read-only). Only active staff who
  can see the report can be chosen. The daily task `owner_report.weekly_email` acts only on Mondays (India time): for
  each person it loads their own permissions, builds last week's report and calls `notify()` (event
  `owner_report.weekly`, email + in-app) with dedupe key `owner-report:{weekStart}:{userId}`, so a rerun never sends
  twice. People without `dashboard.view` (or no longer active staff) are skipped. A missed Monday is not caught up.
  The email has count lines only: no money amounts, no currencies and no names. Audited:
  `owner_report.email_settings_changed` (on/off and the number of people).
- Test copy: "Send me a test copy now" sends last week's email to the signed-in staff member only (5 an hour).

## Public API

- `periods.ts`: `reportRange(kind, start, now)`, `lastCompletedWeek(now)`, `reportParamsSchema`, `reportHref`,
  `reportFilename`, `isIndiaMonday`, `nextIndiaMonday`
- `sections.ts`: `SECTION_DEFS`, `visibleSections`, `changeText`, `changeLabel`, `mergeCurrencyRows`
- `queries.ts` (server): `getOwnerReport(ctx, range, now)`, `listRecipientOptions()`
- `service.ts` (server): `getEmailOverview(ctx)`, `saveEmailSettings(ctx, input)`, `sendTestCopy(ctx)`,
  `runOwnerReportEmail(now)`, `ownerReportPdf(ctx, params)`
- `pdf.ts`: `buildOwnerReportPdfModel(report, printedOn)`, `renderOwnerReportPdf(model)`
- `email.ts`: `emailLines(report)`, `emailData(report)`
- `actions.ts`: `saveEmailSettingsAction`, `sendTestCopyAction`

## Tests

- Unit: `npx vitest run --project unit src/modules/owner-report`
- Integration (own database):
  `node scripts/test-db.mjs vsg_test_owner_report`, then
  `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_owner_report npx vitest run --project integration src/modules/owner-report`,
  then `node scripts/test-db.mjs vsg_test_owner_report --drop`

## Docs to add

**ADMIN_GUIDE.md**, before "## 4. Approval centre": `## 3j. Weekly owner report (/admin/reports/weekly)` (renumber if
3j is taken):

> The weekly report shows one week (Monday to Sunday) or one month, in India time, with each figure next to the same
> figure for the period before and the change. Open it from the menu (Weekly report) or the Owner overview. It opens on
> the last full week; use Week or Month, Previous and Next to choose another period (up to 24 months back). The current
> week or month shows "so far" and is compared with the same days of the period before.
>
> Numbers come only from our own records. Money is shown per currency and never added together. You see only the
> sections whose lists you can open, and figures of switched-off features are left out. Click a figure to open the list
> it comes from. Use Print (only the report is printed) or Download PDF.
>
> Monday email: on Weekly report, Email settings (administrators with settings access), switch on "Email the weekly
> report every Monday" and tick up to 20 staff who can see the report. Each person gets the main counts of the sections
> they can open, by email and in their notifications, with a link to the report. The email never has money amounts or
> names. "Send me a test copy now" sends last week's email to you only. Staff can switch the email off for themselves
> under their notification settings.

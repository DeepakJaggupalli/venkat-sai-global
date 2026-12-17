# Staff performance (`src/modules/staff-performance`)

A manager-only page at `/admin/reports/staff`: for a calendar week (Monday to Sunday) or month, in India time, one row
per active staff account and one column per kind of work, each number next to the same number for the period before.
No tables of its own and no migration: every number is a count over our own records, from a column that names the
staff member who did the work, or from the audit log.

Switch: `reports.staff_performance` (category Reports, on by default). Permission: `tasks.team` **and**
`dashboard.view` (administrator and operations manager by default). No new permission key, no settings.

## Public API

| File | Exports |
|---|---|
| `metrics.ts` (pure, client-safe) | `STAFF_PERFORMANCE_PATH`, `STAFF_PERFORMANCE_PERMISSIONS`, `STAFF_PERFORMANCE_AUDIT`, `STAFF_METRIC_KEYS`, `STAFF_METRIC_DEFS`, `NOT_COUNTED`, `visibleStaffMetrics`, `staffPerformanceParamsSchema`, `staffPerformanceHref`, `periodSearchParams`, `sortStaffRows`, `columnMax`, `hasAnyActivity`, `emptyValues` |
| `queries.ts` (server) | `getStaffPerformance(ctx, range, now)` |
| `service.ts` (server) | `logStaffPerformanceViewed(ctx, range)` (audit `staff_performance.viewed`, the period only) |

Periods are the owner report's (`reportRange`, `reportParamsSchema` from `owner-report/periods.ts`); the change text is
the owner report's `changeText` / `changeLabel`. Nothing is copied: this module adds only the sort (`sort`, `dir`,
whitelisted to `name` and the column keys; a switched-off column falls back to `name`).

## What each number counts (`metrics.ts` + `queries.ts`)

One scan per source table covers the period and the period before (`count(*) filter (where ...)`), grouped by the
actor column. A column whose switch is off is not shown and its query never runs.

| Column | Source (actor) | Switch | Link (when the viewer may open it) |
|---|---|---|---|
| CVs moved to a new stage | `cv_submission_stage_events.changed_by_user_id`, distinct CVs, `from_status` not null (the arrival stage is not a move) | none | `/admin/cv-submissions` (candidates.view) |
| CVs added | `cv_import_batches.created_by_user_id`, sum of `created_count`; plus audit `cv_submission.created` by a staff actor, distinct CVs | none | `/admin/cv-submissions` (candidates.view) |
| Bookings made | `slot_bookings.created_by_user_id`, source `staff`, not cancelled | `site.bookings` | `/admin/bookings` (recruitment.assessments) |
| Call-backs handled | audit `callback.outcome_logged` (entity `callback_request`) by a staff actor, distinct call-backs | `site.callbacks` | `/admin/call-backs?tab=done` (candidates.manage) |
| Tasks done | `tasks.completed_by_user_id`, `completed_at`, status done | `ops.staff_tasks` | none (the team list shows open tasks only; the Done list is the viewer's own) |
| Tasks overdue now | open tasks (`todo`, `in_progress`) by `assigned_to_user_id`, `due_at` before now; not compared | `ops.staff_tasks` | `/admin/tasks?view=team&assignee=<id>` (tasks.team) |
| Interviews arranged | audit `interview.scheduled` (entity `interview`) by a staff actor, distinct interviews | `portal.employer` | `/admin/interviews` (recruitment.view) |
| CVs moved to Selected | stage events to `selected`, distinct CVs | none | `/admin/cv-submissions?status=selected` (candidates.view) |
| Selected at interview days | `slot_bookings.outcome_by_user_id`, `outcome_at`, outcome `selected` (never added to the line above) | `ops.interview_days` | `/admin/bookings` (recruitment.assessments) |
| CVs moved to Departed | stage events to `departed`, distinct CVs | none | `/admin/cv-submissions?status=departed` (candidates.view) |
| Help requests closed | `help_requests.resolved_by_user_id`, `resolved_at` | `ops.help_requests` | `/admin/help-requests?status=resolved` (candidates.manage) |
| WhatsApp chats opened | `whatsapp_batch_recipients.opened_by_user_id`, `opened_at` (the first opening) | `ops.whatsapp_batches` | `/admin/whatsapp` (candidates.manage and candidates.view) |

Rows: active staff accounts (`users.is_staff`, status `active`), by name. Work recorded for accounts that are no
longer active is not shown. Only the tasks list can filter by person (Tasks overdue now); the other links open the
whole list, and Tasks done is not linked.

### Not counted (no actor column)

- CVs people sent themselves (website, requirement poster, sourcing partner): sent by the person or the partner.
- Stage changes saved by the system (`changed_by_user_id` null, for example Received on arrival).
- People Portal placements that departed: `mobilisation_records` has no column for who marked the departure.
- Phone calls and WhatsApp messages outside a WhatsApp batch: no record of who made them.

## UI and privacy

- One sortable table (`DataTable`, URL sort), each cell: this period, the period before in brackets, the change
  (`+3`, `-2`, `Same`, with a sentence for screen readers) and a plain CSS bar against the column's largest number
  (`bg-teal`, `aria-hidden`, width in 5% steps by `widthClass`; the number is always printed).
- Neutral copy: "Counts from our own records. They show activity, not the quality of anyone's work." No ranks, no
  "top performer", no targets, no colours that judge a person.
- Week / Month tabs, previous / next / last full period; Print (A4 landscape, only the report is printed).
- Staff names and counts only, never candidate data. Every view is audited (`staff_performance.viewed`, period only).
  No export.

## Cross-feature contract (wave 7)

- k1 (call-backs) must write the audit action `callback.outcome_logged` with entity type `callback_request` and the
  staff actor. CVs a staff member adds one by one are counted from `cv_submission.created` (entity `cv_submission`,
  actor type `staff`); today only the call-backs module writes it (a CV made from a call-back), so "CVs added" is
  mostly Excel imports.

## Docs to add (ADMIN_GUIDE: Reports, Staff performance)

> **Staff performance** (`/admin/reports/staff`, menu: Staff performance). For managers with the team view
> (`tasks.team`) and the dashboard (`dashboard.view`). Choose Week or Month; Previous and Next move one period; the
> current period shows "so far" and is compared with the same days of the period before. Each row is an active staff
> member; each cell shows this period, the period before in brackets, and the change. Press a column heading to sort.
> Press a number to open the list it comes from (only lists you can open are linked). Print prints only the report.
>
> What each number counts: CVs moved to a new stage (different CVs the person moved; the arrival stage is not
> counted); CVs added (their Excel imports plus CVs they added one by one); bookings made (bookings the person made
> for someone, not cancelled); call-backs handled (call-backs where they saved the outcome of a call); tasks done;
> tasks overdue now (open tasks assigned to them past the due time, no comparison); interviews arranged (Employer Portal
> interviews they scheduled); CVs moved to Selected; selected at interview days (results they recorded; never added to
> the CV line); CVs moved to Departed; help requests closed; WhatsApp chats opened (first opening in a batch).
>
> Not counted: CVs people or partners sent themselves, stages the system set, People Portal placements that departed
> (no record of who marked them), and phone calls or WhatsApp messages outside a batch. The numbers show activity, not
> the quality of anyone's work: use them to talk about workload, never as targets or rankings. Switched-off features
> are not shown. Each opening of the page is written to the audit log (the period only).

## Translations

Command Centre only (English). No worker-facing text, so no Hindi or Telugu strings to review.

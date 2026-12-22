# Branches (`src/modules/branches`)

Our office locations (`branches`), the branch of each staff member (`branch_members`), and a nullable branch on test
and training dates (`booking_slots.branch_id`), token queue days (`walkin_queue_days.branch_id`) and CVs
(`cv_submissions.branch_id`). Schema: `src/db/schema/branches.ts` (migration 0027). Nothing is seeded: every office
is added by staff with its real address and numbers.

## Switches and settings

| Key | What it controls (off = as before; stored branches are kept) |
|---|---|
| `ops.branches` | `/admin/branches` pages and the "Branches" menu item (Administration). Parent of the others. |
| `ops.branch_records` | The Branch card on a date, token queue and CV; a new date or queue gets the opener's branch. |
| `ops.branch_filters` | The branch filter on bookings, token queue and Applicants and CVs (shown only with 2+ active branches). |
| `site.branch_contact` | The branch list on `/contact` (active branches marked "Show on the contact page"). |
| `reports.branch_summary` | `/admin/branches/summary` (counts per branch for a period). |

Settings (group "Branches"): `branches.contact_heading` (blank = "Our branches"), `branches.summary_days` (7..365).

Permissions: `settings.view` (see), `settings.manage` (add, edit, close, reopen, main office), `users.manage` (staff),
the record's own permission for its card (`recruitment.assessments` for dates and queues, `candidates.manage` for CVs),
`dashboard.view` (summary).

## Public API

- `labels.ts` (client-safe): switch and permission constants, `BRANCHES_PATH`, `BRANCH_PARAM`, `branchLabel()`,
  `BRANCH_RECORD_PERMISSIONS`.
- `schemas.ts` (client-safe): `branchFormSchema`, `assignStaffSchema`, `recordBranchSchema`, `branchVenueSchema`,
  `branchParamSchema` (`?branch=`).
- `rules.ts` (client-safe): `resolveSummaryRange()`, `formatOfficePhone()`.
- `queries.ts`: `listBranches(ctx)`, `getBranch(ctx, id)`, `activeBranchOptions()`, `branchFilterOptions(ctx)` ([] while
  `ops.branch_filters` is off or fewer than two branches are active), `branchOf(userId)`, `branchForRecord(kind, id)`,
  `queueDayIdsForBranch(branchId)`, `loadContactBranches()` (null while `site.branch_contact` is off or none is listed),
  `branchSummary(ctx, range)`.
- `service.ts`: `saveBranch`, `closeBranch`, `reopenBranch`, `setMainBranch`, `assignStaff`,
  `setRecordBranch(ctx, kind, id, branchId)`, `setDefaultBranch(kind, id, ctx)` (never throws),
  `applyBranchAddressAsVenue(ctx, kind, id)` ("Use this branch's address as the venue"; named without a `use` prefix
  so it is not mistaken for a React hook).
- Audit: `branch.saved`, `branch.closed`, `branch.reopened`, `branch.main_set`, `branch.staff_assigned`,
  `branch.record_set`, `branch.venue_set`.

## Rules

- A closed branch stays on old records ("(closed)"), is not offered for new ones, and leaves the contact page. The
  main office cannot be closed; at most one branch is the main office.
- Venues stay the printed text: the branch address becomes the venue only when staff press the button, and only on
  an upcoming date nobody has booked yet (otherwise Edit, so bookers can be told) or an open queue.
- Office hours stay office-wide; `CONTACT` and the CMS contact stay the main office details.
- The summary is counts only; merged CVs are left out.

## Components

`src/components/admin/branches/`: `BranchForm`, `AssignStaffForm`, `RecordBranchCard` (server), `BranchFilterLinks`.
`src/components/public/branches/branch-list.tsx`: `BranchList` (contact page).

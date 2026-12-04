# Employer watch list (`ops.employer_watch`)

An internal list of employers that workers or staff reported problems with. **Watch** shows a warning; **Do not send** blocks the staff
steps that move a worker (or a requirement) forward for that employer. Command Centre only: employers, partners,
institutions and workers never see it, and its errors only ever reach staff.

## Files

| File | What it holds |
| --- | --- |
| `constants.ts` | Labels, tones, tabs, limits and the error code `employer_do_not_send` (client-safe). |
| `rules.ts` | Pure rules: which moves send a worker, effective level, allowances, who may add which level, the blocked message. |
| `links.ts` | `employerWatchListHref`, `employerWatchNewHref` (the URL contract below), `employerWatchCardHref`. |
| `schemas.ts` | zod schemas for the forms, the `/new` query and the list tab. |
| `guard.ts` | `assertCanSendWorkers(organizationId, subject, tx)`: the do-not-send check other services call. `assertCanAddWorker(organizationId, { candidateId, jobId }, tx)`: the same check when a worker is added to the employer's job. |
| `service.ts` | `addEmployerFlag`, `clearEmployerFlag`, `allowDespiteFlag`, `removeAllowance` (audited). |
| `queries.ts` | `watchForTarget` (banners), `watchLevelsFor` (list badges), `getEmployerWatch` (card), `listWatchFlags`, `watchTabCounts`, `employerOptions`, `cvForNewFlag`. |
| `actions.ts` | Server Actions for the forms (`requireStaff` + `assertFeature`). |

UI: `src/components/admin/employer-watch/` (badge, banner, card) and `src/app/admin/employer-watch/` (list and `/new`).

## Permissions

- Add **Watch**: `orgs.manage` or `candidates.manage` (people who hear from workers).
- Add **Do not send**, clear a flag, allow or remove an allowance: `orgs.manage`.
- See the list: `orgs.view` or `candidates.manage`. The employer card needs `orgs.view`.

## What Do not send blocks (staff actions only)

The guard throws `ActionError` with code `employer_do_not_send` and a message naming the employer and the reason
labels (never the details). Employers, partners, candidates and the system are never blocked.

| Service | Blocked | Never blocked |
| --- | --- | --- |
| Approval centre (`applyRequirementDecision`) | Approving the requirement | Reject, request changes |
| `changeRequirementStatus` | Starting or resuming delivery (into approved, sourcing, in progress, partially filled from outside delivery) | On hold, cancelled, filled, moves inside delivery |
| `setCvSubmissionStatus` | Forward into Selected, Medical, Visa, Ticket, Departed (CV placed with the employer) | On hold, Not suitable, notes, remarks |
| `applyStageMove` (pipeline) | Forward into interview, decision, offer or pre-joining, and reopening into them | Screening, assessment, rejected, closed, withdrawn, joined |
| `createApplicationInTx` (staff assigns, partner submission accepted) | Adding a worker to the employer's job (`assertCanAddWorker`) | Candidate applications |
| `shareApplicationsWithEmployer` | Sharing (`ok: false` with the message) | Already shared |
| `scheduleInterview`, `issueOffer` | Staff actor | Employer actor |
| `updateMobilisation` | Forward into medical, visa processing, emigration clearance, travel booked, departed | On hold, cancelled, arrived, completed, field-only updates |

Note: a staff mobilisation update into `documents_pending` auto-advances the application into pre-joining, so it is
blocked too (the pipeline rule applies).

## Allowances ("Allow anyway")

One live allowance per active Do not send flag for a subject: a requirement, a candidate (any application to the
employer's jobs) or a CV placed with the employer. A newer Do not send flag needs a new allowance. Allowances are
revoked, never deleted; flags are cleared with a reason, never edited or deleted.

A worker can only be allowed once they have an application with the employer. So adding a worker to one of its jobs
(`assertCanAddWorker`) also accepts a live allowance for the job's requirement, when that requirement is the employer's
own: "Allow this requirement" lets staff assign workers and accept partner submissions for its jobs. Each worker still
needs their own allowance (on the application page) before an interview, offer or mobilisation step. For a job without
the employer's requirement the only overrides are clearing the flag or a worker allowance from another application with
the employer. The blocked message names only the overrides that exist for that job.

## URL contract (help requests, contract checks)

`/admin/employer-watch/new?organizationId=&cv=&source=&reason=` built with `employerWatchNewHref`. Invalid values are
ignored. Show the link only when `featureOn("ops.employer_watch")` and the viewer has `orgs.manage` or
`candidates.manage`.

## Privacy

- Details are free text for staff only: never in audit metadata, notifications or the blocked message.
- The one notification (`employer_watch.changed`) goes to staff with `recruitment.manage` when a Do not send flag is
  added or cleared; it carries the employer name, reason label and who did it.
- `privacy.test.ts` fails if any public, worker, employer, partner, institution or API file imports this module or
  names `employer_watch`.

## Switch off

With `ops.employer_watch` off the guard does nothing, badges and banners disappear, the pages 404 and the actions
refuse. The menu item and the help guide section (`feature` on the guide section) hide too, so no link leads to a 404. The data stays and comes back when the switch is turned on again.

## Known limits

- A requirement from the public form has no employer account, so it is never blocked; its banner only shows a
  possible match by name (pg_trgm similarity 0.5, at most three).
- Interview days (booking slots of kind interview) name the employer only by a typed name, so they show a possible
  match, never a block. Test and training slots show nothing.

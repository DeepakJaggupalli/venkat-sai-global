# Medical and visa tracker (`src/modules/travel-steps`)

For each selected worker, the steps between selection and travel: **medical** (GCC-approved medical centre,
appointment, result fit / unfit / repeat), **visa** (applied, approved or rejected, number kept encrypted),
**visa stamping**, **emigration clearance** (eMigrate) and the **ticket**, with dates, who saved last, internal notes
and a warning when a step is stuck.

Switch: `ops.medical_visa_tracker` (Recruitment, default on): `requireFeature` on /admin/medical-visa, `assertFeature`
in every action, `featureOff` in the CV card, the worker card and the mobilisation header link; the nav item and the
calendar source carry the feature key. Setting: `medical_visa.stuck_days` (10; 2 to 60, Settings → Recruitment).

## Two tracks, one vocabulary (extends mobilisation, never copies it)

- **Placements** (People Portal applications) already have these steps on `mobilisation_records`. The board READS
  open pre-departure mobilisations (`PRE_DEPARTURE_STATUSES`) and links each to `/admin/mobilisation/<id>`, where it
  is edited as before. Nothing here writes a mobilisation record.
- **Website CVs** cannot live in `mobilisation_records` (`placement_id` is required), so `cv_travel_steps` (one row
  per CV, made on the first save; schema layer 48, migration 0020) is the CV-track twin of the mobilisation step
  columns, with the same names (`EMIGRATION_CLEARANCE_STATUSES` reused, medical and visa aligned).

## Public API

| File | Exports |
|---|---|
| `rules.ts` (pure, client-safe) | `MEDICAL_VISA_PATH`, `MEDICAL_VISA_FEATURE`, `TRAVEL_STEPS_PERMISSION` (`recruitment.mobilisation`), `STUCK_DAYS_SETTING` + bounds, value lists `TRAVEL_*_VALUES`, English labels `TRAVEL_*_LABELS`, `doneSteps(row)`, `currentStepOf(row)` (first step not done: fit / approved / stamped / granted / booked or not required), `blockOf(row)` (unfit or visa rejected), `daysSince`, `clampStuckDays`, `isStuck(step, since, now, days)`, `stepTone`, `TRACKED_CV_STATUSES` / `isTrackedCvStatus` (Selected to Ticket, and Departed), `suggestedCvMove(cvStatus, row)`, `placementStepOf` / `placementBlockOf` (the same steps from a mobilisation record; no separate stamping there), `requirementKey`, `BOARD_LIMIT` |
| `schemas.ts` (client-safe) | `saveTravelStepsSchema` (every field; blank clears, except the visa number: blank keeps, `removeVisaNumber` clears; decision and stamped dates not before applied and submitted), `moveCvForStepSchema`, `travelStepsCvSchema`, `boardFiltersSchema` (bad URL values are dropped) |
| `service.ts` (server-only) | `saveTravelSteps(ctx, input)` (recruitment.mobilisation; CV at Selected to Departed; sets `currentStep` and, when it moves, `stepChangedAt`; audit `travel_steps.updated` with changed field NAMES only), `moveCvForStep(ctx, input)` (candidates.manage; only the move suggested right now, through `setCvSubmissionStatus`), `revealVisaNumber(ctx, cvId)` (candidates.view_documents; `logDataAccess` reveal) |
| `queries.ts` (server-only) | `stuckDaysSetting()`, `getCvTravelStepsCard(ctx, cvId)` (candidates.view; no visa number, only last 4), `listTravelBoard(ctx, filters)` (recruitment.mobilisation; CV rows need candidates.view too), `getWorkerTravelSteps(cvIds)` (worker fields only; ids must come from `getTravelOverview`) |
| `actions.ts` | `saveTravelStepsAction`, `moveCvForStepAction`, `revealVisaNumberAction` |

UI: board `src/app/admin/medical-visa/` (page, loading, error, `_components/board-table.tsx`); CV card
`src/components/admin/travel-steps/cv-travel-steps-card.tsx` (on /admin/cv-submissions/[id]); badges
`step-badges.tsx`; header button `board-link.tsx` (on /admin/mobilisation); worker card
`src/components/talent/travel-steps/worker-step-card.tsx` (on /talent/travel). Calendar source `cv_travel_step`
(`src/modules/office-calendar/sources/travel-steps.ts`): medical appointments and planned travel dates, feed titles
with the CV code only.

## Rules

- **Current step**: the first of medical, visa, stamping, emigration, ticket that is not done; "ready" when all are.
- **Stuck**: CV rows when the step has not moved for more than `medical_visa.stuck_days`; placements when the
  mobilisation record has not changed for as long (`updated_at`, said in the board legend). A CV without saved steps
  counts from its last stage change. Never for "ready" or a departed CV.
- **Blocked**: medical unfit or visa rejected. A red badge only: the CV stage is never changed automatically.
- **Suggested move** (button, confirm first): a booked or repeat medical → Medical; visa, stamping or emigration →
  Visa; ticket or ready → Ticket; only forward and never while blocked.

## Privacy and security

- Every staff read and write re-checks the permission in the service; ids from the client are validated with zod.
- Medical result only (fit / unfit / repeat), never a diagnosis (the notes hint says so).
- Visa number: `encryptField` + last 4, exactly as mobilisation; the full number only through a logged reveal.
- The worker view loads only the step, done flags, medical status, centre, appointment date, travel date and the
  last update; never notes, visa number, eMigrate reference or flight details. Minors see nothing (the page shows
  only a callout). A deleted CV deletes its row (cascade), so erasure needs no change.
- Audit metadata: CV code, changed field names, whether the row was created and whether the step moved.

## Messages

Namespace `worker-travel-steps` (en/hi/te, server-only). eMigrate, ECR, GCC and CV stay in Latin script.
**Needs a native-speaker review**: every Hindi and Telugu string in `src/i18n/messages/{hi,te}/worker-travel-steps.json`
(especially `now.stamping`, `now.emigration`, `blocked` and `neverPay`).

## Left for the orchestrator

- `src/modules/office-calendar/rules.test.ts` ("who sees what"): `cv_travel_step` (candidates.view + switch) now shows
  for every role with candidates.view, so the expected lists for training_coordinator, support_agent and
  compliance_officer need `"cv_travel_step"` after `"cv_departure"` (tests were not edited or run this wave).

## Docs to add

**ADMIN_GUIDE §7 Mobilisation, "Medical and visa tracker"**: Website CVs at Selected to Ticket have a Medical and visa
card on the CV page. Press Start tracking (or Edit steps) and save each step as it happens: medical centre,
appointment and result (fit, unfit or repeat; never a diagnosis), visa applied and decided with the visa number
(stored encrypted; Show needs the documents permission and is logged), visa stamping, emigration clearance on
eMigrate with its reference, and the ticket with the travel date and flight. The card shows the current step, a red
Blocked badge for an unfit medical or a rejected visa, and a Stuck warning when the step has not moved for the days
set in Settings → Recruitment. When the steps are ahead of the CV stage, a Move CV to … button changes the stage
(it never changes by itself). Medical and visa (Recruitment menu, or the button on Mobilisation) lists every website
CV at Selected to Ticket and every placement still being prepared, with filters for employer, requirement, step and
stuck only; placements are edited on their mobilisation record. Medical appointments and travel dates also show in
the office calendar under Travel. Switch: Website controls → Recruitment → Medical and visa tracker.

**USER_GUIDE, "Your travel steps"**: When you are selected through a CV you sent on our website, the Travel documents
page shows your travel steps: medical test, visa, visa stamping, emigration clearance (eMigrate) and ticket. Each step
says Done, Now or Later, with your medical appointment, the medical centre and your travel date when our office has
them. If there is a problem with a step, our office will call you. Venkat Sai never charges a placement fee: if anyone
asks you for money for a visa or a ticket, call our office first.

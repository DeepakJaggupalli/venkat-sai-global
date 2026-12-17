# Candidate pipeline board per requirement (`src/modules/requirement-pipeline`)

One board per client requirement (`requirement_requests`) with everyone attached to it in six columns:
**Shortlisted → Interviewed → Selected → Medical → Visa → Travelled**, filters, and move buttons that call the
existing status actions. A read model only: no table, no new status, no copy of the medical and visa tracker.

Switches (Recruitment, default on): `ops.requirement_pipeline` (page `requireFeature`, link card `featureOff`, move
action `assertFeature`) and `ops.requirement_pipeline_moves` (parent `ops.requirement_pipeline`; off = view only,
the page says so and the action refuses). Setting: `requirement_pipeline.max_cards` (300; 50 to 1000, settings home,
group "Requirement pipeline"). The tracker's `medical_visa.stuck_days` and switch `ops.medical_visa_tracker` decide
the Stuck warning and the step badges (off: no step badges, no "Stuck only" filter).

## Where it shows

| Route / place | File | Who |
|---|---|---|
| `/admin/requirements/[id]/pipeline` (+ `loading.tsx`; errors use `/admin/requirements/error.tsx`) | `src/app/admin/requirements/[id]/pipeline/page.tsx` | requirements.view + candidates.view |
| "Pipeline board" card, first in the aside of `/admin/requirements/[id]` | `src/components/admin/requirement-pipeline/requirement-pipeline-link-card.tsx` | same; renders nothing when off or not allowed |

Components: `pipeline-board.tsx` (columns as `<section aria-labelledby>` lists, sideways scroll inside its own
container, an empty state per column), `pipeline-card.tsx` (one person), `pipeline-move-dialog.tsx` (confirm dialog
with an optional note to the worker: `ActionDialog` + `ActionForm`, which give useActionState, inline errors, toast
and refresh).

## Public API

| File | Exports |
|---|---|
| `stages.ts` (pure, client-safe) | `PIPELINE_FEATURE`, `PIPELINE_MOVES_FEATURE`, `PIPELINE_VIEW_PERMISSIONS`, `CV_MOVE_PERMISSION`, `APPLICATION_MOVE_PERMISSION`, `MAX_CARDS_*`, `clampMaxCards`, `requirementPipelinePath(id)`, `PIPELINE_STAGES` + labels + hints, `PIPELINE_SOURCES` + labels, `stageRank`, `furthestStage`, `cvStatusStage`, `isClosedCvStatus`, `cvNextMove`, `bookingStage`, `applicationStage`, `isClosedApplicationCategory`, `applicationNextMove`, `placementStage`, `travelStepStage` |
| `schemas.ts` (client-safe) | `pipelineFiltersSchema` (q, trade, source, stage, stuck, closed; bad URL values dropped), `PIPELINE_FILTER_KEYS`, `pipelineMoveSchema` (requirementId, kind cv / application, id, to, note ≤ 500) |
| `queries.ts` (server-only) | `loadRequirementPipeline(ctx, requirementId, filters)`, `findPipelineMove(ctx, requirementId, kind, id)`, `maxCardsSetting()`; types `PipelineCard`, `PipelineMove`, `RequirementPipeline` |
| `service.ts` (server-only) | `movePipelineCard(ctx, input)` |
| `actions.ts` | `movePipelineCardAction` |

## Sources and columns (one card per person; the furthest column wins)

- **Employer shortlists** of the requirement (`employer_shortlist_items`): the CV or profile → Shortlisted.
- **Interview days** (`booking_slots.requirementId`, kind interview; bookings not cancelled): matched to a CV or
  profile with the interview-day pack's rule (`listBookingPackLinks` + `packSource`: only under the booking's own
  name, never a group booking or a minor's) → Interviewed, Selected when the result says Selected. A booking with no
  match is a card "Booked: <name>" linking to the interview day (no move). Needs recruitment.assessments; without it
  the page says interview days are hidden.
- **Website CVs**: Selected, Medical, Visa (Ticket as a badge), Departed → Travelled. Received, contacted and trade
  test give no column of their own. A CV stage is global (one CV, every requirement), as the legend says.
- **Applications** to the requirement's jobs (`jobs.requirementId`): shortlisted stage or flag and assessment →
  Shortlisted; interview → Interviewed; decision → Selected for the Selected stage, else Interviewed; offer and
  pre-joining → Selected; joined → Travelled. New and screening applications stay on `/admin/pipeline` until
  shortlisted. A placement's mobilisation gives Medical or Visa from `placementStepOf`, Travelled once departed,
  arrived, completed or joined.
- **Not going ahead** (hidden unless the filter is set, then a badge in the last column reached): CV not suitable or
  on hold (last column from the CV stage history), every application of the profile closed, rejected or withdrawn
  (last column from the application stage history; closed before being shortlisted = never on the board), or an
  interview result Not selected while still at Interviewed.
- **Medical and Visa cards** show the tracker step, Blocked and Stuck with the tracker's own rules (CV: the step's
  last change, or the CV stage change without saved steps; placements: the mobilisation record's last change).
- The cap `requirement_pipeline.max_cards` limits each source and the cards shown (newest first); a callout says so.

## Moves (existing actions only)

- **CV** (candidates.manage): Shortlisted / Interviewed (received, contacted, trade test) → Selected, Selected →
  Medical, Medical → Visa, Visa / Ticket → Departed ("Travelled"), through `setCvSubmissionStatus` (stage history,
  audit, employer-watch guard). The optional note replaces the note the worker sees on the status page; blank keeps it.
- **Application** (recruitment.manage): Shortlisted → the interview stage, Interviewed → Selected, through
  `transitionApplication` with the staff actor (transition matrix, history, the worker's update with the optional
  note). The workflow's stage is found with `resolveStage` (default key, else the first stage of the category).
  From Selected on, medical, visa and travel are updated on the mobilisation record (link on the card). A card whose
  column is already past the application's next stage (for example an interview result of Selected on an application
  still at Shortlisted) shows no move button; the application page changes it.
- **Interview result**: "Record result" links to the interview day; no second outcome form.
- Every move reads the card again as the viewer sees the board now (scope: the person must be on this requirement;
  the move must still be the one offered), else "moved or left the board, reload".
- Revalidates the board, the requirement, `/admin/medical-visa`, and the CV pages or the application pipelines.

## Privacy and security

Cards show the name, CV or application code, trade, stage dates and badges: never a phone number, email, passport or
document, so no `logDataAccess`. Every read checks the permissions again in the query; ids from the client are
validated with zod and re-scoped through the board. Admin only, English only (no worker-facing text, no i18n).

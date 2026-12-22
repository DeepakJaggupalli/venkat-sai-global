# partner-portal

Partner Portal new look, submission tracker and code of conduct reminders (wave 12). No schema of its own: the stage
of a submitted candidate is partner trust's `deriveReferralOutcome`, built from the same facts as the Command Centre
partner trust page, scoped to the member's own organisation.

## Switches and settings

| Key | What it does |
|---|---|
| `partner.new_look` | Cleaner home, requirements, requirement, submit, submissions and submission pages. Off: the previous pages (`_components/classic-*.tsx` next to each page), unchanged. |
| `partner.submission_tracker` | `/recruiter/tracker` (page `requireFeature`, menu item, links on the home and Submissions pages). |
| `partner.conduct_reminders` | The key rules card on the home and submit pages, in both looks (parent `ops.partner_trust`). Never blocks work; the conduct gate is unchanged. |
| `partner_portal.tracker_months` | Months of submissions on the tracker (1 to 36, default 12). |
| `partner_portal.conduct_reminder_days` | Days after an acceptance before the card asks to read the code again (30 to 730, default 180). |

## Public API

- `stages.ts` (client-safe): `TRACKER_STAGES`, `TRACKER_STEPS`, `TRACKER_STAGE_OPTIONS`, `TRACKER_STAGE_HINTS`,
  `trackerStageLabel(stage)`, `trackerStageTone(stage)`, `isTrackerStage(value)`, `stageStrip(stage, interviewed)`.
- `tracker.ts` (server): `listTrackerRows(ctx, { months, stage?, requirement? })` -> rows (code, candidate name,
  requirement and job titles, submitted date, stage, date of the stage where known, partner feedback), counts per
  stage and the requirement options; `stagesForSubmissions(ctx, ids)` -> stage per submission id. Both need
  `partner.submissions.view` and read only `ctx.organization`'s submissions (at most 2000 rows in the window).
- `conduct-reminder.ts` (server): `conductReminder(ctx)` -> `{ version, acceptedAt, due, reminderDays, points }`, or
  null while `partner.conduct_reminders` is off or the member cannot submit candidates.

Components: `src/components/recruiter/new-look/` (`StageStrip`, `ConductReminderCard`, `PartnerHome`,
`RequirementCards`, `RequirementRoles`, `SubmissionCards`).

## Privacy

Partners see their own agency's submissions only, with the words of the stage and Venkat Sai's partner feedback.
Never review notes, employer feedback for staff, money of Venkat Sai or other partners' data.

## Known limits

- The date of "Not selected" is not recorded on its own, so the strip shows the stage without a date.
- Reading the code again does not record anything (no schema this wave): the card keeps asking until a new version is
  accepted. It never blocks a submission.

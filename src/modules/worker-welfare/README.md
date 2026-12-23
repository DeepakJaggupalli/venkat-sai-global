# worker-welfare: worker insurance, PDOT and emergency cases

Switches: `ops.worker_welfare` (cards on CV and mobilisation pages, `/admin/welfare`), `ops.welfare_reminders`
(daily insurance digest), `talent.welfare_card` (People Portal travel page card), `ops.emergencies`
(`/admin/emergencies`), `ops.emergency_from_help` (button on help requests), `ops.emergency_alerts` (opened and stale
alerts). Settings (group "Worker welfare"): `welfare.insurance_warning_days`, `emergencies.stale_hours`.

Tables (`src/db/schema/worker-welfare.ts`): `worker_welfare` (one row per CV or per mobilisation), `emergency_cases`,
`emergency_case_updates` (append-only timeline).

## What it does

- **Insurance**: the policy as printed (PBBY or another), number, insurer, the insurer's helpline, cover dates. The
  policy copy is not uploaded here: CV documents or the mobilisation checklist (category insurance). The system never
  decides who needs PBBY; the official eMigrate and PBBY pages are linked.
- **PDOT**: CV track only (`pdot_*`). Placements keep PDOT on `mobilisation_records.pdos_*`; the mobilisation card
  shows it read only.
- **Emergency cases**: hospital, legal, missing, death and repatriation, other. A checklist per kind
  (`checklists.ts`, reminders only), official contacts (`helpContactsFor` for help lines and the Indian embassy, MADAD
  and eMigrate from the before-you-fly sources, the insurer's helpline from the worker's policy), owner, status and a
  timeline. Opened blank (optionally with a CV code) or from a help request (the request's status is not changed).

## Permissions

| Area | Read | Write |
|---|---|---|
| CV card | `recruitment.mobilisation` + `candidates.view` | + `candidates.manage` |
| Mobilisation card, `/admin/welfare` | `recruitment.mobilisation` | `recruitment.mobilisation` |
| Emergency cases | `candidates.manage` (every read logged with `logDataAccess`) | `candidates.manage` |

## Public API

- `queries.ts`: `getCvWelfareCard`, `getMobilisationWelfareCard`, `getWorkerWelfare` (ids MUST come from
  `getTravelOverview`), `listWelfare`, `listEmergencyCases`, `countEmergencyCases`, `getEmergencyCase`,
  `getHelpRequestCasePrefill`, `casesForHelpRequest`, `welfareWarningDays`, `emergencyStaleHours`, `businessToday`.
- `service.ts`: `saveCvWelfare`, `saveMobilisationWelfare`, `openEmergencyCase`, `editEmergencyCase`,
  `addEmergencyCaseNote`, `toggleEmergencyCaseStep`, `workOnEmergencyCase`, `closeEmergencyCase`, and for the privacy
  module `clearCaseTextForCv(cvSubmissionId, tx)` (clears name, place, employer, reporter, outcome and notes of the
  CV's cases and unlinks the CV; codes, kinds, statuses and dates stay).
- `tasks.ts`: `worker_welfare.daily` (every 60 minutes): the insurance digest once a day from 08:00 business time
  (`welfare.insurance_digest`, codes and dates only; each policy once per end date through
  `insurance_expiry_alerted_for`), and stale case reminders every run (`emergency.case_alert`, code and kind only; one
  per stale period through `stale_alerted_at`).

Audit actions: `worker_welfare.updated` (field names only), `emergency_case.opened`, `.updated`, `.started`,
`.reopened`, `.closed`.

# Operations module (`src/modules/operations`)

The service layer for Venkat Sai's day-to-day operations: the CRM (leads, public enquiries), workforce
requirement requests (public form + Employer Portal + staff processing + approval decisions), the helpdesk
(support tickets, grievances, SLA watch), internal tasks and notes, and message threads between staff and
organisations / candidates. Server-only except `constants.ts`, `schemas.ts`, `types.ts`, `links.ts`, `sla.ts`
and `thread-access.ts` (client-safe).

| File | Contents |
|---|---|
| `constants.ts` | Labels, value lists and state machines (`*_TRANSITIONS`, `canTransition`) |
| `schemas.ts` | Zod schemas for every form / action (public forms carry the honeypot `website`) |
| `links.ts` | Route contract for operations pages (`staffLeadHref`, `requesterTicketHref`, `threadHrefFor`, …) |
| `sla.ts` | Pure SLA rules (`computeTicketSla`, `evaluateSla`, `escalationLevelFor`) |
| `thread-access.ts` | Pure thread access rules (`threadAccess`) |
| `leads.ts` / `leads-queries.ts` | CRM pipeline |
| `enquiries.ts` / `enquiries-queries.ts` | Public contact form + staff processing |
| `requirements.ts` / `requirements-queries.ts` / `requirement-decisions.ts` / `requirement-notify.ts` | Workforce requirements |
| `support.ts` / `support-queries.ts` | Helpdesk, grievances, SLA watch |
| `fraud-reports.ts` | Fake job / agent reports from "Verify our staff" (ticket creation, purge of closed reports) |
| `work.ts` / `work-queries.ts` | Internal tasks, internal notes, reminders |
| `threads.ts` / `threads-queries.ts` | Message threads |
| `entities.ts` | Existence / organisation-ownership checks for polymorphic references |
| `service.ts`, `queries.ts` | Barrels of the write and read API |
| `actions.ts`, `admin-actions.ts` | Server Actions (public / requester / employer / participants; Command Centre) |
| `tasks.ts`, `approval-handlers.ts` | Background tasks, approval decisions |

## Authorisation summary

| Area | Reads | Writes |
|---|---|---|
| Leads | `leads.view` | `leads.manage` (assignees need `leads.view`; conversion also `orgs.view`) |
| Enquiries | `leads.view` (grievance enquiries only with `support.grievances`) | `leads.manage`; converting to a ticket also `support.manage` |
| Requirements (staff) | `requirements.view` | `requirements.manage` (owners need `requirements.manage`); approval via the approval centre (`approvals.decide` + `requirements.manage`) |
| Requirements (employer) | `OrgContext<"employer">`, scoped to `ctx.organization.id`, never `internalNotes` / IP hash / lead / owner | `employer.requirements.manage`; suspended organisations cannot submit; flag `employer.bulk_requirements` |
| Tickets (staff) | `support.view` (grievances `support.grievances`) | `support.manage` (+ `support.grievances` for grievances) |
| Tickets (requester) | own tickets only (`requesterUserId`), internal notes never selected | own tickets only |
| Tasks | `task-access.ts`: own (created or assigned), tasks on record kinds the viewer can open, all with `tasks.team` or super admin | creator, assignee, `tasks.team` or super admin |
| Notes | staff: entity permission (`ENTITY_STAFF_PERMISSION`); org members: their organisation's `org_internal` notes on records their organisation is party to | same; edit = author; delete = author / super admin / org owner |
| Threads | `thread-access.ts` (participants; staff with the context permission; members of the thread's organisation with the portal permission — partners need `partner.messages`) | same; only staff reopen threads, add / remove participants or hide messages |

Every service re-checks the actor it receives, scopes queries, uses a transaction for multi-row writes and
writes `audit()` entries (no message bodies in metadata). Internal helpers that take no actor
(`findOrCreateInboundLead`, `insertTicket`, `loadRequirementLines`, `leadsWithDueFollowUps`) are not part of
the barrels and must only be called from this module's own services.

## Public API

### Leads (`service.ts` / `queries.ts`)

```ts
createLead(ctx: StaffContext, input: LeadCreateInput): Promise<{ id; code }>
updateLead(ctx, input: LeadUpdateInput): Promise<void>
assignLead(ctx, id, assigneeUserId | null): Promise<void>                       // notifies work.assigned
changeLeadStatus(ctx, id, status, { lostReason? }): Promise<void>                // LEAD_TRANSITIONS; lost needs a reason
recordLeadFollowUp(ctx, id, { note?, contactedAt?, nextFollowUpAt? }): Promise<void>  // new → contacted; note kept as staff note
convertLead(ctx, id, organizationId): Promise<void>                              // type must match; status won
listLeads(ctx, filters: LeadListFilters, page): Promise<Paginated<LeadListItem>>
getLead(ctx, id): Promise<LeadDetail | null>
leadPipelineCounts(ctx, { assignedTo? }?): Promise<Record<LeadStatus, number>>
```

### Enquiries

```ts
submitPublicEnquiry(input: PublicEnquiryInput, meta: { ipHash; userId? }): Promise<{ accepted: true; code: string | null }>
assignEnquiry(ctx, id, assigneeUserId | null): Promise<void>
setEnquiryStatus(ctx, id, status, { note? }): Promise<void>                      // ENQUIRY_TRANSITIONS
respondToEnquiry(ctx, id, note): Promise<void>                                   // records the response (status responded)
markEnquirySpam(ctx, id): Promise<void>
closeEnquiry(ctx, id, note?): Promise<void>
convertEnquiryToTicket(ctx, id): Promise<{ ticketId; code }>
linkEnquiryToLead(ctx, id, leadId | null): Promise<{ leadId }>                   // null = create a lead from it
listEnquiries(ctx, filters, page), getEnquiry(ctx, id), enquiryCounts(ctx)
```

Public form controls: honeypot `website` (dropped silently, `form_honeypot_triggered` security event, code
`null`), rate limits per IP hash (5 / 10 min, 20 / day), email and phone (5 / hour), consent to be contacted
required, privacy notice version stored. Employer / partner / institution enquiries create or attach an open
lead of that type (matched by email or phone). Grievance enquiries become grievance tickets immediately.
Staff with `leads.view` get `enquiry.received` (grievances: `support.grievances`); the sender gets the
acknowledgement by email (SMS for phone-only senders).

### Workforce requirements

```ts
submitPublicRequirement(input: PublicRequirementInput, meta): Promise<{ accepted: true; code: string | null }>
submitEmployerRequirement(ctx: OrgContext<"employer">, input: EmployerRequirementInput): Promise<{ id; code; status }>  // asDraft
updateEmployerRequirement(ctx, id, input): Promise<{ status }>                  // drafts only; asDraft:false resubmits
submitEmployerRequirementDraft(ctx, id): Promise<void>
cancelEmployerRequirement(ctx, id, reason): Promise<void>                        // cancels open approvals
changeRequirementStatus(ctx: StaffContext, id, status, { reason? }): Promise<void>   // REQUIREMENT_STAFF_TRANSITIONS
assignRequirementOwner(ctx, id, userId | null), setRequirementQuotation(ctx, id, { amount, currency } | null)
updateRequirementDetails(ctx, input), setRequirementInternalNotes(ctx, id, notes)
upsertRequirementLine(ctx, requirementId, line), removeRequirementLine(ctx, lineId)
linkRequirementLineToJob(ctx, lineId, jobId | null), setRequirementLineFilled(ctx, lineId, filledCount)
listRequirements(ctx, filters, page), getRequirement(ctx, id), requirementStatusCounts(ctx)
listOrgRequirements(ctx: OrgContext<"employer">, { status? }, page), getOrgRequirement(ctx, id)
applyRequirementDecision({ request, decision, reason, actorUserId, tx })        // approval handler body
```

Employer submissions (not drafts) first check `checkEntitlement(orgId, "bulk_requirements")` before the transaction
(`entitlement_exhausted` with the plan's reason). Conversions are recorded server-side after the commit:
`requirement_submitted { kind }` (public form and employer submissions), `employer_enquiry_submitted { formId }`
(enquiry type employer) and `contact_form_submitted { formId, enquiryType }` (every other enquiry type).
The approval handler sets `notifiesSubmitter` (every decision sends `requirement.status_changed`).
`employer_do_not_send` (staff actions only): approving or resuming delivery of a requirement, and moving a CV supplied to
the employer into Selected to Departed, are refused while the employer is marked Do not send on the watch list without
an allowance; see src/modules/employer-watch/README.md.

Flow: submitted requirements go to the approval centre (`requirement_request`, priority from urgency) and staff
with `requirements.view` get `requirement.received` (the owner only, once assigned); the submitter gets an
acknowledgement. Decisions: approved → `approved`; rejected → `cancelled` (reason); changes requested →
`draft` for employer submissions (edit + resubmit reopens the same approval request) or `on_hold` for public
ones (staff move it back to `under_review`, which returns it to the approval centre). Approval is the only
way into the delivery stages; every status change notifies the employer (organisation members with
`employer.requirements.manage`, or the public contact) with `requirement.status_changed`. Money is stored in
minor units with the chosen currency (`toMinorUnits`). Public form rate limits: 3 / hour and 10 / day per IP
hash, 3 / hour per email.

### Support tickets

```ts
createSupportTicket(requester: { kind: "user"; user; portal; organizationId? } | { kind: "guest"; name; email; phone?; locale?; ipHash }, input): Promise<{ id; code; grievanceCode }>
createTicketForRequester(ctx: StaffContext, input: StaffTicketInput)            // phone / email / walk-in
replyToOwnTicket(user, ticketId, { body, attachmentFileIds? }), closeOwnTicket(user, ticketId), rateOwnTicket(user, ticketId, { rating, comment? })
replyToTicket(ctx, ticketId, { body, attachmentFileIds?, internal?, status? })   // internal notes never reach requesters
assignTicket(ctx, ticketId, userId | null), changeTicketStatus(ctx, ticketId, status, { resolution? })
setTicketPriority(ctx, ticketId, priority), escalateTicket(ctx, ticketId, { note, assigneeUserId? })
markTicketAsGrievance(ctx, ticketId, grievanceType), setTicketTags(ctx, ticketId, tags)
runSlaWatch(now?): Promise<SlaWatchSummary>
listMyTickets(user, { status?, organizationId? }, page), getMyTicket(user, ticketId)       // requester-safe
listTickets(ctx, filters, page), getTicket(ctx, ticketId), ticketQueueCounts(ctx), countOpenTicketsPastDue(now?)
```

- SLA: first response = `support.sla_hours_<priority>`; grievances (`category = grievance` or a grievance type)
  get a GRV register code, at least high priority, acknowledgement within `privacy.grievance_ack_hours` (or the
  shorter priority SLA) and resolution within `privacy.grievance_resolution_days` or the statutory timeline
  (content removal 72 h, impersonation / intimate content 24 h). Regular tickets have no resolution deadline.
- The first public staff reply stamps `firstRespondedAt`, assigns the ticket to the replier when unassigned and
  moves it to "awaiting your reply"; requester replies move it to "awaiting support" (a resolved ticket reopens;
  closed ones cannot be replied to). Resolving needs a resolution summary. Ratings only after resolution.
- Attachments (`ticket_attachment` files owned by the author) are validated; staff attachments on public replies
  are shared with the requester's account (`grantFileAccess`); guests cannot receive attachments.
- Notifications: `support.ticket_created` (requester; staff in-app, grievance officers also by email),
  `support.ticket_reply` (both directions), `support.ticket_resolved`, `work.assigned`, `support.sla_breached`.
- Guest form: honeypot, rate limits per IP hash and email (5 / hour), guest categories only, consent required.
- `acknowledge(ticket, tx)` (requester acknowledgement) and `announceNewTicket(ticket, tx)` (support team
  `support.ticket_created`) are exported for other ticket creators in this module.

### Fake job reports (`fraud-reports.ts`, server-only)

```ts
createFraudReportTicket(input: FraudReportTicketInput, tx): Promise<{ id; code }>   // called by staff-check's submitFraudReport
purgeOldFraudReports(before: Date): Promise<{ tickets; files }>                     // called by the staff_check.purge_reports task
FRAUD_REPORT_FILE_SOURCE = "fraud_report"                                            // files.metadata.source of report screenshots
```

- A report is a `fraud_report` ticket (portal public, channel web; not a guest or portal category) created with
  `insertTicket`, an optional staff-only system note (who the reported contact belongs to), audit,
  `acknowledge`, `announceNewTicket` and the business inbox (`support.ticket_created`). Priority is set by the
  caller (urgent when the worker already paid).
- Purge: resolved or closed fraud reports older than `staff_check.report_keep_days` lose the requester's name,
  email, phone and IP hash, the author name of their messages and their screenshots (soft-deleted); the ticket,
  its code and the account link stay. Each ticket is locked and checked again first, so a report reopened while
  the purge runs is kept. Idempotent; audited as `fraud_report.purged`.

### Offer letter checks (`offer-check-tickets.ts`, server-only)

```ts
createOfferCheckTicket(input: OfferCheckTicketInput, tx): Promise<{ id; code }>   // called by offer-check's sendOfferCheckToOffice
purgeOldOfferCheckTickets(before: Date): Promise<{ tickets }>                     // called by the offer_check.purge task
OFFER_CHECK_REMOVED_TEXT = "Removed after the keep period."                       // replaces the worker's own message text
```

- A check sent from `/check-my-offer` is an `offer_check` ticket (portal public, channel web; not a guest or portal
  category) created with `insertTicket`, audit `ticket.created` (`offerCheck: true`, no answers, no phone),
  `acknowledge`, `announceNewTicket` and the business inbox (`support.ticket_created`). Priority is set by the caller
  (high for a serious red flag, otherwise normal). No attachments.
- Purge: resolved or closed checks older than `offer_check.keep_days` lose the requester's name, email, phone and IP
  hash, the author name of their messages, and the text of their messages (replaced by `OFFER_CHECK_REMOVED_TEXT`).
  Staff replies, internal notes, the subject (counts only) and the code stay. Each ticket is locked and checked again
  first, so a check reopened while the purge runs is kept. At most 500 per run; idempotent; audited as
  `offer_check.purged`.

### Internal tasks and notes

```ts
createStaffTask(ctx, input), updateStaffTask(ctx, input), assignStaffTask(ctx, id, userId | null)
setStaffTaskStatus(ctx, id, status, now?), completeStaffTask(ctx, id), snoozeStaffTask(ctx, { id, until } | { id, preset }, now?)
createQuickFollowUp(ctx, { relatedType, relatedId, when }, now?)
listStaffTasks(ctx, { view, priority?, assigneeId?, relatedType?, relatedId? }, page, now?)   // see "Staff tasks and follow-ups"
getStaffTask(ctx, id), myTaskCounts(ctx), taskViewCounts(ctx), listRecordTasks(ctx, type, id, limit), teamTaskLoad(ctx)
recordViewLabel(ctx, type, id), staffTaskStats({ from, to }, now?)
addInternalNote(actor: { kind: "staff"; ctx } | { kind: "org"; ctx }, input), updateInternalNote(actor, id, { body?, pinned? })
deleteInternalNote(actor, id), listInternalNotes(actor, entityType, entityId)
runOperationsReminders(now?): Promise<{ tasks; leads }>
```

### Message threads

```ts
type ThreadActor = { kind: "staff"; ctx: StaffContext } | { kind: "org"; ctx: OrgContext } | { kind: "user"; user: SessionUser };
createThread(actor, input: ThreadCreateInput): Promise<{ id }>                   // staff or org members; candidates use tickets
postThreadMessage(actor, threadId, { body, attachmentFileIds? }): Promise<{ id }>
markThreadRead(actor, threadId), setThreadMuted(actor, threadId, muted), setThreadStatus(actor, threadId, status)
addThreadParticipant(ctx, threadId, userId), removeThreadParticipant(ctx, threadId, userId), hideThreadMessage(ctx, messageId)
listThreads(actor, { status?, contextType?, contextId?, unreadOnly? }, page): Promise<Paginated<ThreadListItem>>   // unreadCount per thread
getThread(actor, threadId): Promise<ThreadDetail | null>
unreadThreadCount(actor): Promise<number>, listThreadsForContext(actor, contextType, contextId)
```

Contexts: general, requirement, partner_assignment, partner_submission, application, placement, organization.
Staff threads with an organisation must use a record that organisation is party to; organisation members can
only use their own records. New messages notify active, unmuted participants (`message.received`, link per
capacity); until someone from the counterpart organisation or the staff side has joined, the eligible members
/ staff with the context permission are notified. Attachments (`message_attachment`) are shared with the
thread's organisation and individual participants.

### Server Actions

`actions.ts`: `submitEnquiryAction`, `submitRequirementAction`, `createGuestTicketAction`,
`createSupportTicketAction` (form `portal` — organisation portals attach the active organisation),
`replyToMyTicketAction`, `closeMyTicketAction`, `rateMyTicketAction`, `submitEmployerRequirementAction`,
`updateEmployerRequirementAction`, `submitEmployerRequirementDraftAction`, `cancelEmployerRequirementAction`,
`createThreadAction`, `postThreadMessageAction`, `markThreadReadAction`, `setThreadMutedAction`,
`setThreadStatusAction`, `addInternalNoteAction`, `updateInternalNoteAction`, `deleteInternalNoteAction`
(thread / note actions take `portal: "admin" | "employer" | "recruiter" | "institution" | "talent"` to pick the
guard). Forms post arrays as `name[]` and nested data as `lines:json` / `line:json`.

`admin-actions.ts` (Command Centre): leads (`createLeadAction`, `updateLeadAction`, `assignLeadAction`,
`changeLeadStatusAction`, `recordLeadFollowUpAction`, `convertLeadAction`), enquiries (`assignEnquiryAction`,
`setEnquiryStatusAction`, `respondToEnquiryAction`, `markEnquirySpamAction`, `convertEnquiryToTicketAction`,
`linkEnquiryToLeadAction`), requirements (`changeRequirementStatusAction`, `assignRequirementOwnerAction`,
`setRequirementQuotationAction`, `updateRequirementDetailsAction`, `setRequirementInternalNotesAction`,
`upsertRequirementLineAction`, `removeRequirementLineAction`, `linkRequirementLineToJobAction`,
`setRequirementLineFilledAction`), tickets (`createTicketForRequesterAction`, `staffReplyToTicketAction`,
`assignTicketAction`, `changeTicketStatusAction`, `setTicketPriorityAction`, `escalateTicketAction`,
`markTicketAsGrievanceAction`, `setTicketTagsAction`), tasks (`createStaffTaskAction`, `updateStaffTaskAction`,
`assignStaffTaskAction`, `setStaffTaskStatusAction`, `snoozeStaffTaskAction`, `snoozeStaffTaskFormAction`,
`quickFollowUpAction`), threads (`addThreadParticipantAction`,
`removeThreadParticipantAction`, `hideThreadMessageAction`).

## Routes linked from notifications (`links.ts`)

`/admin/leads/[id]`, `/admin/leads/enquiries/[id]`, `/admin/requirements/[id]`, `/admin/support/[id]`,
`/admin/messages/[id]`, `/admin/tasks`, `/employer/requirements/[id]`, `/<portal>/support/[id]`,
`/<portal>/messages/[id]` (employer, recruiter, institution, talent). Portal teams implement these pages.

## Background tasks (`tasks.ts`)

| Task | Schedule | What it does |
|---|---|---|
| `support.sla_watch` | hourly (in `schedule.ts`) | stamps `slaBreachedAt` once, escalates grievances (level 1 missed acknowledgement, 2 missed resolution, priority urgent, internal system note), notifies the assignee (or the support team) about deadlines due within 2 hours or missed, and grievance officers about missed grievance deadlines — all with dedupe keys |
| `operations.reminders` | every 30 minutes | task-due reminders `staff_tasks.remind_minutes_before` ahead (once per due time, `reminderSentAt`; a snooze or a new due time re-arms it) and lead follow-up reminders (dedupe per follow-up time) |
| `staff_tasks.morning_summary` | hourly | one counts-only summary per staff member a day (see "Staff tasks and follow-ups") |
| `staff_tasks.cleanup` | daily | deletes finished and cancelled tasks and their notes after `staff_tasks.keep_done_days` |

## Approval handler

`requirement_request` → `applyRequirementDecision` (see the flow above); `adminHref` → `/admin/requirements/[id]`.

## Tests

```powershell
npx vitest run src/modules/operations        # pure: SLA, thread access, enums / state machines, form schemas
node scripts/test-db.mjs vsg_test_opsnotif
$env:DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5433/vsg_test_opsnotif'; npx vitest run src/modules/operations
```

`operations.integration.test.ts`: enquiry spam controls (honeypot, IP and email rate limits, consent), lead
creation / attachment, staff + sender notifications, grievance tickets; public and employer requirements through
approval decisions, employer scoping without internal notes, change requests and resubmission, cancellation;
ticket lifecycle with internal notes hidden from requesters, attachments shared, guest + grievance permissions,
SLA watch (breach once, escalation, no repeated notifications); thread access across organisations, candidates
and partner permissions with unread counts; notes visibility; lead pipeline; task reminders sent once.

## Staff tasks and follow-ups

Extends the internal tasks above (no new module or table). A follow-up is a task linked to a record.

Files: `task-rules.ts` (client-safe rules: views, visibility, editor rule, snooze and follow-up times, repeat dates),
`task-access.ts` (server: `visibleTaskCondition(ctx)`, `staffZone(ctx)`, `userZone(tz)`, `officeZone()`),
`task-summary.ts` (`runTaskMorningSummary(now)`, `runTaskCleanup(now)`), `work.ts`, `work-queries.ts`, `entities.ts`
(`entityOrganizationId`, `entityLabel(s)`), and the UI in `src/components/admin/staff-tasks/`.

- **Links.** `RELATED_ENTITY_TYPES` = the note types plus `cv_submission`, `booking_slot` and `help_request` (notes
  and tickets stay on `NOTE_ENTITY_TYPES`). Linking needs the record's permission (`RELATED_ENTITY_PERMISSION`) and
  an existing record. A linked task takes its organisation from the record (organisation, requirement, lead, job, or
  a booking day's requirement), never from the form.
- **Visibility** (every list, the detail panel, the record cards): super admin or `tasks.team` see all; others see
  tasks they created, tasks assigned to them, and tasks linked to a kind of record they can open. A hidden id is "not
  found". Changing a task (edit, assign, status, snooze): creator, assignee, `tasks.team` or super admin.
- **Views** (`/admin/tasks?view=`): `today` (default: my open tasks due before tonight in my zone, or with no due
  time), `overdue`, `upcoming`, `done` (last 90 days), `created` (open tasks I made for others), `team` (`tasks.team`;
  workload strip and `assignee=` filter), `record` (`type=&id=`: every task on one record; for an organisation also
  the tasks on its other records). The old `view=mine` falls back to `today`. `?task=<id>` opens the detail panel.
- **Snooze** moves `dueAt` (at most 90 days ahead), sets `firstDueAt` once, adds 1 to `snoozeCount` and re-arms the
  reminder. Editing the due time clears `firstDueAt`. The menu presets (`hour`, `tomorrow`, `monday`) are sent as keys
  (`snoozeStaffTaskAction({ id, preset })`) and the server works out the time when the click arrives
  (`snoozePresetUntil`, in the viewer's zone at the morning hour), so a page left open never snoozes to a stale time;
  "Pick a time" sends the instant (`snoozeStaffTaskFormAction`).
- **Repeats** (`none`, `daily`, `mon_sat`, `weekly`, `monthly`; need a due time): marking one done makes the next one
  in the same transaction, due on the rhythm of `firstDueAt ?? dueAt` in the office zone (`nextOccurrence`). The
  unique index `tasks_repeated_from_uq` makes it happen once only (retries, reopen and finish again). Cancelling ends
  a series.
- **Switches.** `ops.staff_tasks`: record cards, one-click follow-ups, snooze and repeats (`assertFeature` in the
  actions; a repeat is refused on create and edit; no next task while off). `ops.staff_tasks_summary` (with
  `ops.staff_tasks`): the morning summary. My tasks itself, reminders, the views and the visibility rule are not
  switchable (they predate the switches; visibility is a security rule).
- **Settings.** `staff_tasks.summary_hour` (9; also the time used for Tomorrow, Next week and the snoozes),
  `staff_tasks.remind_minutes_before` (60), `staff_tasks.keep_done_days` (365).
- **Notifications.** `work.assigned` and `work.reminder` link to `/admin/tasks?task=<id>`. New `work.daily_summary`
  (in-app and email, category approvals): counts only (tasks overdue, tasks due later today, lead follow-ups due today
  or overdue; a 0 is sent as null so its line is left out), dedupe key `task-summary:<userId>:<local date>`, sent
  within 3 hours after the set hour in each person's zone. There is no switch for the summary alone: turning off the
  "Approvals and assigned work" category in a person's notification preferences also stops `work.assigned`,
  `work.reminder` and the approval messages (the portal guide says so).
- **Retention.** `staff_tasks.cleanup` deletes done tasks (by `completedAt`) and cancelled tasks (by `updatedAt`)
  older than the keep period, with their notes, and writes one `task.cleanup` audit row with counts. It runs whatever
  the switches say.
- **Audit.** `task.created`, `task.updated`, `task.assigned`, `task.status_changed`, `task.snoozed { from, to }`,
  `task.repeat_created { fromTaskId }`, `task.cleanup { done, cancelled, notes, keepDays }`. Never titles.
- **For other features.** `staffTaskStats({ from, to }, now?)` from `@/modules/operations/queries`: created,
  completed, open overdue now, and the same per assignee id (no titles or records), for the owner weekly report.
  `createStaffTask(ctx, { title, dueAt, relatedType, relatedId, priority, recurrence: "none" })` for "remind me"
  tasks. Links: `staffTaskHref(id)`, `staffRecordTasksHref(type, id)`.
- **Record cards.** `<RecordTasksCard relatedType relatedId />` on the CV, organisation, requirement, booking and
  help request pages. It renders nothing without a staff context, while the switch is off, without the record
  permission, or when loading fails.

Tests: `task-rules.test.ts` (repeat dates including DST and month ends, snooze and follow-up times, visibility and
editor rules, titles, schemas), `src/components/admin/staff-tasks/record-tasks-card.test.tsx` (markup) and
`staff-tasks.integration.test.ts` on its own DB (`node scripts/test-db.mjs vsg_test_staff_tasks`): links and derived
organisations, visibility, repeats, snooze, the reminder lead time, the morning summary, cleanup, record lists and
stats.

### Docs to add (merged by the integration step)

**ADMIN_GUIDE.md, new section "Tasks and follow-ups":**

> My tasks (`/admin/tasks`) has Today, Overdue, Upcoming, Done and Created by me. Team leads (permission "See,
> reassign and close everyone's tasks", given to administrators and operations managers) also have Team, with each
> person's open and overdue tasks; choose a person to see their list and reassign their tasks.
>
> On a CV, employer, requirement, booking (test, training or interview day) or help request page, the card "Tasks and
> follow-ups" lists the open tasks on that record. Press Tomorrow, In 3 days or Next week to remind yourself at the
> morning hour, or More options to set the time, the person, the priority and a repeat. Use reference codes in task
> titles; do not write phone numbers, passport numbers or health details.
>
> Snooze (In 1 hour, Tomorrow morning, Next Monday morning, Pick a time) moves the due time. The team sees how often a
> task was snoozed and when it was first due. Repeating tasks (every day, Monday to Saturday, every week, every month)
> make the next task when one is marked done; set Repeat to "Does not repeat" to stop.
>
> You see your own tasks, the tasks you created and the tasks on records you can open. Only the creator, the assignee
> and team leads can change a task. Every morning (Settings: "Morning task summary", default 9:00 in your own time
> zone) staff with tasks due today or overdue, or lead follow-ups due today or overdue, get one message with the
> numbers only. It is part of "Approvals and assigned work" in Account, Notifications, Preferences; there is no
> separate switch, so turning that off also stops messages about assigned work, due tasks and approvals. Reminders
> come before the due time (Settings, default 60 minutes). Finished and cancelled tasks are deleted after the keep period (default 365
> days). Switches: "Staff tasks and follow-ups" and "Morning task summary" in Settings, Features.

**DATA_MODEL.md** (layer 9, `tasks`): `recurrence` (none, daily, mon_sat, weekly, monthly; needs `dueAt`),
`repeated_from_task_id` (self FK `tasks_repeated_from_fk`, set null; unique `tasks_repeated_from_uq`),
`snooze_count` (>= 0), `first_due_at` (set by the first snooze, cleared by a due-time edit). `related_type` also
takes `cv_submission`, `booking_slot` and `help_request`.

**SCHEMA_NOTES.md §13** (0019): the four `tasks` columns, `tasks_recurrence_due_chk`, `tasks_snooze_count_chk`, the
self FK and unique index (they make the next repeating task idempotent), and the `tasks.team` grant to the
administrator and operations_manager platform roles.

**DPDP data map**, row "staff tasks": staff working notes about records already held; never shown outside the
Command Centre; finished and cancelled tasks and their notes deleted after `staff_tasks.keep_done_days` (default
365); the morning summary carries counts only.

## Send your CV: documents and packs

- `cv-submissions.ts`: public `submitCvSubmission` (quick apply: name, phone and trade required; email, experience
  abroad / in India, passport, referral code and the CV file optional; returns `hasCv` and a 2-hour `uploadToken`),
  staff list/detail/status/remarks with filters for requirement poster, source and has-CV (full passport numbers in the
  list only with candidates.view_documents, logged), `countApplicantsByPoster`, `listCvSubmissionRequirements`,
  `listCvSubmissionPhones` ("Copy all phone numbers", logged), `attachCvSubmissionFile` (staff add the CV later),
  `listCvSubmissionsForExport` (Excel rows; columns in `src/modules/exports/cv-submissions.ts`).
- `cv-submission-documents.ts`: one-file-per-request documents (`cv_submission_documents`, file purpose
  `cv_submission_document`): `addCvSubmissionDocument` (candidate via signed link, rate limited; or staff with
  candidates.manage), `listCvSubmissionDocuments`, `moveCvSubmissionDocument`, `deleteCvSubmissionDocument`,
  `issueCvDocumentUploadLink` (fresh 7-day link), `resolveCvDocumentLink`, `listDocumentsForLink`.
  Single kinds (passport cover / first / last page, photo) replace the previous file.
- `cv-document-tokens.ts`: HMAC upload tokens (`src/lib/signed-token.ts`, purpose `cv_submission_documents`).
- `cv-pack.ts`: `buildCvSubmissionPack(ctx, id, "cv" | "visa")` — resume (generated resume from the resume service when
  present, else the CV, else a "No CV file" page), certificates, licences, other, passport cover, first page, last page,
  photo; logged download.

## Open items

- Pages for `/admin/messages/[id]`, `/institution/messages/[id]`, `/talent/messages/[id]` are not in
  the navigation contract yet.
- No setting exists for regular-ticket resolution targets or auto-closing tickets awaiting the requester; only
  grievances get a resolution deadline today.

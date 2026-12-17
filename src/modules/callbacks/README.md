# Call-back requests (`src/modules/callbacks`)

Switch: `site.callbacks` (Website). Table: `callback_requests` (schema `src/db/schema/callback-requests.ts`, migration 0020).

A visitor asks our office to phone them from **/call-back** (English, Hindi, Telugu; no account): name, mobile number,
time window (India time, Monday to Saturday), language and topic, with a consent tick. Staff work the **Call-backs**
queue at `/admin/call-backs` (`candidates.manage`).

## Public API

| File | Exports |
|---|---|
| `rules.ts` (client-safe) | `windowFor`, `followUpWindow`, `queueTab`, `applyOutcome`, `clampKeepDays`, `callbackHref({ from, topic })`, `callbackAdminHref(id)`, labels (`CALLBACK_*_LABELS`), `CALLBACK_TABS`, paths, limits |
| `schemas.ts` (client-safe) | `callbackRequestSchema`, `callbackOutcomeSchema`, `callbackCvSchema`, `callbackIdSchema`, `parseCallbackSearch` |
| `types.ts` | `CallbackSubmitResult`, `CallbackFormLabels`, `CallbackListItem`, `CallbackDetail` |
| `i18n.ts` (server-only) | `callbackT(locale)`, `getCallbackT(lang)`, `canonicalCallbackPath`, `callbackFormLabels`, `CALLBACK_LOCALES` |
| `queries.ts` (server-only) | `countCallbackTabs`, `listCallbacks`, `getCallbackDetail` (numbers always masked) |
| `service.ts` (server-only) | `submitCallbackRequest`, `assignCallbackToMe`, `logCallbackOutcome`, `revealCallbackPhone`, `createCallbackTask`, `makeCallbackCv`, `runCallbacksDaily` |
| `actions.ts` (`"use server"`) | Command Centre actions: assign to me, log outcome, reveal number, make task, make or link CV |
| `tasks.ts` | `callbacks.daily` (1440 min) |

The public action is `src/app/(public)/call-back/actions.ts`. The shared link is
`src/components/public/callback/callback-link.tsx` (`<CallbackLink from="/contact" />`, `variant="prompt"` on job
pages); wrap it in `<IfFeature feature="site.callbacks">`.

## Rules

- **Windows:** morning 9 to 12, afternoon 12 to 15, evening 15 to 18, any 9 to 18 (India time). A request is due in
  the next office-day window with at least 30 minutes left (Sunday skipped; after 18:00 it goes to the next day).
- **Tabs:** New (open, never called, window not started), Due now (window running), Overdue (window ended), Called,
  next try later (called before, next window not started), Done (closed).
- **Outcomes:** Reached, Wrong number and Not interested close the request. No answer moves it to the next window at
  least 2 hours later and closes it when the third call is logged. Follow-up keeps it open at a day (Monday to
  Saturday, within 60 days) and window chosen by staff. Every call adds one to `attempts`.
- **Duplicates:** while a number has an open request, the form answers with that request's reference instead of
  making a second one.
- **Employer topic:** creates or joins an employer lead (`findOrCreateInboundLead`, source `website_form`, detail
  `/call-back`); the request stores `leadId`. The lead link shows only with `leads.manage`. No CV for employer requests.
- **Task:** `createStaffTask` (no related record; the task id is stored on the request), title
  "Call back VSG-CBK-000123 (topic)", due at the request's window, assigned to the clicking staff member.
- **CV:** only after staff tick that the person agreed on the call (the form consents to one call only). Links the
  newest CV with the same phone; otherwise inserts one (`source: "staff"`, `nextCode("CV")`, trade
  typed by staff, first stage event) and audits `cv_submission.created` (actor = staff, metadata
  `{ source: "callback", reference }`).

## Privacy

Purpose: one call about the chosen topic. Numbers are masked in lists and on the request page until revealed
(`candidates.view_contact`, `logDataAccess` subject `callback_request`, category contact, access reveal). The staff
alert (`callback.requested`, in-app, `candidates.manage`) carries the reference, topic, window and language only.
Audit metadata never has the name or the number. No account link, so no erasure hook: closed requests are deleted
after `callbacks.keep_days` (Settings, Recruitment; 90 by default, 30 to 730). Open requests whose window ended more
than 30 days ago are closed as No answer by the daily task. No analytics events with form contents.

## Audit actions

`callback.requested`, `callback.assigned`, `callback.outcome_logged` (metadata `{ outcome, attempts }`; counted by the
staff performance report, do not rename), `callback.closed` (`{ outcome, autoClosed }`), `callback.phone_revealed`,
`callback.task_created`, `callback.cv_linked`, `callback.retention_deleted` (`{ count, keepDays }`).

## Translations to review

`src/i18n/messages/hi/worker-callback.json` and `src/i18n/messages/te/worker-callback.json` were written without a
native-speaker check. Please have every string reviewed, especially `form.consent`, `form.minor`, `done.when` (the
day and window are filled in) and `done.retry`.

## Docs to add

**ADMIN_GUIDE, Call-backs queue.** Command Centre, Engagement, Call-backs (needs candidates.manage; switch
Website, Request a call back). People who pressed Request a call back on the website wait here with the time and
language they chose (India time, Monday to Saturday). Due now lists who to call in their window, Overdue those whose
window ended without a call; New are not due yet and Called, next try later are waiting for their next window. Press
Assign to me so nobody calls twice. Open a request and press Reveal to see the number (needs contact details
permission; every view is logged). After the call choose what happened: Reached, Wrong number and Not interested
close it; No answer moves it to the next window and closes it after three calls; Follow-up call planned asks for the
day and time of the next call. Make a task for me adds it to your task list; Make or link a CV (only when the person agreed on the
call that we keep their details for jobs) links the CV that has the same number or makes a new one with the trade
you type. Employer enquiries also create a lead (Leads &
enquiries). Closed requests are deleted after the days set in Settings, Recruitment (Call-back requests: keep closed
requests for).

**USER_GUIDE, Ask us to call you back.** On any page, press Request a call back (at the bottom of the page, on the
contact page, or on a job or requirement). Type your name and mobile number (with the country code if it is not an
Indian number), choose when we should call (India time, Monday to Saturday), the language and what the call is about,
tick the box and press Request a call back. You get a reference number and the day and time we plan to call. It is
free and you do not need an account. If we cannot reach you we try again later, up to three times. Our staff always
say their name and that they are calling from Venkat Sai Global.

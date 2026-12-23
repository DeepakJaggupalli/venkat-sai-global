# Online interviews with employers (wave 14, s4)

An interview day (`booking_slots.kind = "interview"`) can be held by video. Staff paste the employer's meeting link
(never made by the system), choose the employer's time zone and where workers join (our office or their own phone),
give each booked person a time, send reminders and note how each call went. Times are venue (India) clock times like
`booking_slots.startTime` and are shown in both zones. Attendance (`slot_bookings.status`) and results stay in the
bookings module; scores stay on the interview score sheet (`interview_scores`).

Tables (migration 0028, `src/db/schema/online-interviews.ts`): `online_interviews` (one per day),
`online_interview_times` (one per booking).

## Public API

| Export | File | What it does |
|---|---|---|
| `ONLINE_FEATURES`, `ONLINE_PERMISSION`, `ONLINE_ADMIN_PATH`, labels, zod schemas | `schemas.ts` (client-safe) | Switch pair (`ops.online_interviews` + `ops.interview_days`), `recruitment.assessments`, form schemas (https link, IANA zone, `times.<booking id>` fields). |
| `toMinutes`, `fromMinutes`, `timeFitsDay`, `dayWindowText`, `fillMissingTimes`, `formatInZone`, `formatIndia`, `zoneCity`, `zoneDifferenceText`, `dayStart`, `reminderDue`, `clampSetting` | `rules.ts` (pure) | Time arithmetic, suggested times, both-zone wording (offsets from the zone data, never hardcoded), reminder windows. |
| `loadSlotOnline(ctx, slotId)`, `listOnlineDays(ctx, when, page)` | `queries.ts` | Staff reads (recruitment.assessments). |
| `passNoteView(bookingCode)` | `queries.ts` | Entry pass note: the person's own time; the link and note only when workers join on their own phone. |
| `sheetNoteView(slotId)` | `queries.ts` | Score sheet note: link, note, each visible "Candidate N" number's time (sheet's own hiding rules, no names). |
| `saveOnlineDetails`, `saveOnlineTimes`, `fillOnlineTimes`, `setJoinResult`, `markWorkerReminded` | `service.ts` | Audited writes; interview days only, never cancelled ones. Joined / No answer also call `setBookingStatus` (attended / no_show). Changing the link, note, zone or email after the employer email went sends it again while still due. |
| `sendDueReminders(now)` | `service.ts` | Staff in-app (`online_interview.starting`) and the employer email (`sendEmail`, branded look via `loadEmailLook`), each once (`staffRemindedAt`, `employerRemindedAt`); a failed email releases its claim. |
| `interviewT`, `whatsappReminder` | `i18n.ts` (server-only) | Worker words (`worker-interview`, en/hi/te) for the pass note and the WhatsApp reminder. |
| `buildEmployerEmail`, `timeLines` | `email.ts` | The employer email (English): link, note, times in their zone; no workers' names. |

Task: `online_interviews.reminders` (every 15 minutes, switch `ops.online_interview_reminders`; the handler also
checks `ops.interview_days`).

## UI

- `/admin/online-interviews`: upcoming and past online days (people with a time, joined, employer email state).
- `OnlineInterviewCard` (`src/components/admin/online-interviews`) on `/admin/bookings/[id]` under the score sheet
  card: details form, times form (India time and the employer's clock), calls table with Joined / No answer /
  Connection problem, WhatsApp reminder links in the person's account language first (behind
  `ops.online_interview_whatsapp`; phones only with candidates.view_contact, the page logs the view).
- `OnlineInterviewPassNote` on `/book/pass/[token]` (`site.online_interview_pass`, worker language).
- `OnlineInterviewSheetNote` on `/interview-scores/[token]` (`ops.online_interview_sheet`).

## Switches and settings

`ops.online_interviews` (master), `ops.online_interview_reminders`, `ops.online_interview_whatsapp`,
`site.online_interview_pass`, `ops.online_interview_sheet`. Settings group "Online interviews":
`online_interviews.default_minutes`, `online_interviews.staff_remind_minutes`, `online_interviews.employer_remind_hours`.
Off: the card, the list, the notes and the reminders disappear; saved details are kept.

## Privacy

The meeting link reaches a worker only on their own entry pass when they join on their own phone, or in the WhatsApp
message staff send them. Workers never see the employer's email or other people's times. The employer email and the
score sheet note carry times and numbers, never names, phones or documents. Notifications carry counts only.

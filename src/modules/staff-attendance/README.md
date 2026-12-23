# staff-attendance

Staff check in / check out once per office day, leave requests with a manager's decision, approved leave on the
office calendar and a month sheet in Excel (wave 15, t4). Tables `staff_attendance` and `staff_leave_requests`
(`src/db/schema/staff-attendance.ts`, migration 0029, layer 71). English only (Command Centre).

## Switches

| Key | Controls |
|---|---|
| `hr.attendance` | `/admin/attendance`, its nav item, the check in / out / note / correction actions. |
| `hr.attendance_home_card` (parent `hr.attendance`) | The Check in / Check out card on `/admin`, under the help requests alert. Off: the home page as before. |
| `hr.attendance_sheet` (parent `hr.attendance`) | The month sheet download (`/admin/attendance/sheet`, 404 when off) and its button. |
| `hr.leave` | `/admin/leave`, its nav item, the request / decide / cancel actions. |
| `hr.leave_calendar` (parents `hr.leave`, `ops.office_calendar`) | The `staff_leave` calendar source. |
| `hr.leave_alerts` (parent `hr.leave`) | `leave.requested` (managers) and `leave.decided` (requester). |

Settings (group "Staff attendance and leave"): `attendance.late_minutes`, `leave.max_days`, `leave.notice_days`,
`leave.year_allowance` (shown for comparison only; never used to refuse leave).

## Permissions

Own days and own leave: any staff member (`requireStaff()`); ids come from the session. Team today, corrections, leave
decisions, the kind on the month list and the month sheet: `tasks.team`. Nobody corrects their own day or decides
their own request.

## Public API

- `labels.ts` (client-safe): switches, paths, `TEAM_PERMISSION`, kind / status / part labels, team day states.
- `rules.ts` (client-safe, pure): `officeWeek`, `isWorkingDay` (office hours + closed days; with no weekly hours
  Monday to Saturday), `workingDaysBetween`, `leaveDaysFor` (0.5 for a half day), `minutesLate` (opening +
  late minutes; never late with no weekly hours or 0), `workedMinutes`, `formatDuration`, `clockTime`, `instantOn`,
  `leaveDatesText`, `daysText`, month helpers, `canCancelLeave`, `noticeHint`, `yearTotals`,
  `teamDayState`.
- `schemas.ts` (client-safe zod): `attendanceNoteSchema`, `correctDaySchema`, `leaveRequestSchema`,
  `leaveDecisionSchema`, `leaveIdSchema`, `monthParamSchema`, tab schemas.
- `queries.ts` (server-only): `loadOfficeWeek`, `attendanceContext`, `myToday`, `myDays(month)`, `teamToday`,
  `staffChoices`, `myLeave`, `pendingLeave`, `countPendingLeave`, `approvedLeaveInMonth`, `leaveForRange` (calendar),
  `monthSheet`.
- `service.ts` (server-only): `checkIn`, `checkOut`, `saveTodayNote`, `correctDay`, `requestLeave`, `decideLeave`,
  `cancelLeave`.
- `actions.ts`: one Server Action per service write (switch first, then `requireStaff`).
- `export.ts`: `attendanceMonthWorkbook` (backup workbook layout).
- `notify.ts`: `notifyLeaveRequested` (name, dates, days), `notifyLeaveDecided` (decision, dates, note).

## Rules

- Check in once per office day (office time zone, `officeZone()`); a manager-made row with no time can still be
  checked into. Check out needs today's check in. The branch is the staff member's branch while `ops.branches` is on.
- Corrections need a reason (kept with the day, never in the audit metadata). A future day cannot be corrected.
- Leave days are working days counted when the request is made and stored. Sick leave is never held to the notice.
  A request may not overlap one's own pending or approved leave. Cancel: pending, or approved and not started.
- Audit: `attendance.corrected`, `leave.requested`, `leave.decided`, `leave.cancelled` (dates and counts only).
- Privacy: only the button time is kept (no location, photo or device). The calendar item is "On leave: name"
  (+ half day); the calendar link says "Staff leave" only. Kinds and reasons go to the person and managers only.

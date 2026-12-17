# office-hours

Office hours and holidays set by the owner (switch `site.office_hours`), shown on `/contact` with an Open now badge
(switch `site.open_now`, parent `site.office_hours`). Admin page `/admin/settings/office-hours` (settings.view; changes
need settings.manage). Table `office_holidays` (migration 0023); the weekly hours are the `office.weekly_hours` setting.

## Public API

- `rules.ts` (client-safe, pure): `officeStatus({ now, zone, weekly, holidays, closingSoonMinutes })` ->
  `not_set` | `open` / `closing_soon` (`closesAt`) | `closed` (`opensAt { day, weekday, time, inDays }` or null), with
  today's `holiday`; `weeklyHoursSet`, `hoursOn`, `officeStatusText`, `formatOfficeTime`, `formatDayMonth`,
  `WEEKDAYS`, `WEEKDAY_LABELS`, `weekdayOf`, `addDays`.
- `schemas.ts`: `weeklyHoursSchema` (per weekday `<day>_closed`, `<day>_open`, `<day>_close`; output = the setting
  value), `holidaySchema` (kind rules as the database check), `holidayIdSchema`.
- `queries.ts` (server-only): `getOfficeHours()` (setting + exceptions from today, office zone `env().DEFAULT_TIMEZONE`,
  the status now, the dates listed within `office.holidays_ahead_days`), `loadContactOfficeHours()` (null while the
  switch is off or no weekly hours are set; `showBadge` follows `site.open_now`), `listHolidays("upcoming" | "past")`,
  `getHoliday(id)`.
- `service.ts` (server-only): `saveWeeklyHours`, `saveHoliday` (create or edit; a second row for a date is a field
  error), `deleteHoliday`. Audit: `office_hours.saved`, `office_holiday.saved`, `office_holiday.deleted`.
- `actions.ts`: `saveWeeklyHoursAction`, `saveHolidayAction`, `deleteHolidayAction` (settings.manage +
  `assertFeature("site.office_hours")`; revalidate the admin page and `/contact`).

## Rules

- A day counts as open only with both times and opening before closing; a date in `office_holidays` replaces the
  weekly hours for that date (closed all day, or special hours).
- Off, or no weekly hours set: `/contact` is exactly as before (the business hours text from Content). On: the hours
  card replaces that text in the contact details. The footer and the homepage LocalBusiness data keep the Content text.
- Holiday names and notes are public office text, never personal data. Nothing is seeded; past rows are kept.
- `office.weekly_hours` is saved only by this module's action, never by the generic settings form.
- Follow-up (not this wave): holidays as an office calendar source.

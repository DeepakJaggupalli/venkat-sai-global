# time-converter

India and Gulf time converter for workers and families (`/tools/time-converter`, switch `site.time_converter`). Public,
English / Hindi / Telugu (`?lang=`, the worker-tools pattern), no schema, no form posts, nothing stored: everything runs
in the browser. A card on the worker tools hub (`WORKER_TOOLS` id `time`, group check).

## Public API

- `zones.ts` (client-safe, pure): `INDIA_ZONE`, `GULF_ZONES` (IANA zone per Gulf country code), `isGulfCountryCode`,
  `zonedParts`, `zoneOffsetMinutes`, `zonedDay`, `zonedTimeToInstant`, `minutesOf("HH:MM")`, `timeOf(minutes)`,
  `dayDifference`. Every wall-clock time comes from `Intl.DateTimeFormat` with `timeZone`; no offset is written down.
  Also used by `office-hours/rules.ts` for the office time zone.
- `calls.ts` (client-safe, pure): `goodCallTimes({ workFrom, workUntil, sleepFrom?, zone, familyFrom, familyUntil, now })`
  -> ranges `{ startMs, endMs, minutes, worker: { from, until }, india: { from, until }, isNow }`. 15-minute steps over
  the worker's day; shifts and bedtimes that cross midnight and a range across the worker's midnight are handled.
- `i18n.ts` (server-only): `getTimeConverterT(lang)` (worker-time namespace wrapped by `overrideT`, so the owner can
  edit the words in Website text), `timeCountryOptions(intlLocale)` (the reviewed Gulf `COUNTRIES`, named by
  `Intl.DisplayNames`), `timeConverterLabels(t)`.
- `types.ts`: `TimeConverterLabels`, `TimeCountryOption`.

## Settings

`time_tool.call_from_hour` (7) and `time_tool.call_until_hour` (22): the family's usual waking hours in India time, the
starting values of the call planner (the visitor can change them on the page). Settings home, group "Time converter".

## Rules

- No facts about countries beyond their time zone. Clocks update once a minute and are not a live region.
- The page shows the never-pay line and the shared worker-tools print rules.

## Owner review

- Hindi and Telugu in `src/i18n/messages/{hi,te}/worker-time.json` were written by developers and need a
  native-speaker review (all keys).

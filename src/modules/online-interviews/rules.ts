/**
 * Pure online interview helpers (client-safe): "HH:MM" arithmetic at the venue, suggested times, both-zone wording
 * and the reminder windows. Times are stored as venue (India) clock times like booking_slots.startTime; the employer's
 * clock is worked out from the time-zone data (never a fixed offset), so a zone that changes its clock is followed.
 * Clock text goes through formatClock, so the server and the browser print the same words.
 */
import { formatClock, formatSlotDate, venueDateTimeToUtc, VENUE_UTC_OFFSET_MINUTES } from "@/modules/bookings/rules";
import { zonedParts, zoneOffsetMinutes } from "@/modules/time-converter/zones";

const DAY_MINUTES = 24 * 60;
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "09:30" → 570 (null for anything else). */
export function toMinutes(hhmm: string): number | null {
  const m = HHMM.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** 570 → "09:30" (within one day). */
export function fromMinutes(total: number): string {
  const m = ((total % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** A person's time must be at or after the day's start and, when the day has an end time, before it. */
export function timeFitsDay(time: string, day: { startTime: string; endTime: string | null }): boolean {
  const t = toMinutes(time);
  const start = toMinutes(day.startTime.slice(0, 5));
  if (t === null || start === null) return false;
  const end = day.endTime ? toMinutes(day.endTime.slice(0, 5)) : null;
  return t >= start && (end === null ? t < DAY_MINUTES : t < end);
}

/** "Between 9:30 am and 1:00 pm" / "From 9:30 am": the hint and the error of a time outside the day. */
export function dayWindowText(day: { startTime: string; endTime: string | null }): string {
  return day.endTime ? `Between ${formatClock(day.startTime)} and ${formatClock(day.endTime)}` : `From ${formatClock(day.startTime)}`;
}

/**
 * Times for the people who have none, in list order: the day's start, then every `minutes`, skipping times somebody
 * already has. People who no longer fit before the end of the day (or midnight) keep no time and are counted in `left`.
 */
export function fillMissingTimes(
  people: readonly { id: string; time: string | null }[],
  day: { startTime: string; endTime: string | null; minutes: number },
): { assigned: Map<string, string>; left: number } {
  const assigned = new Map<string, string>();
  const taken = new Set(people.map((p) => p.time).filter((t): t is string => Boolean(t)));
  const step = Math.max(1, Math.round(day.minutes));
  let cursor = toMinutes(day.startTime.slice(0, 5)) ?? 0;
  let left = 0;
  for (const person of people) {
    if (person.time) continue;
    while (cursor < DAY_MINUTES && taken.has(fromMinutes(cursor))) cursor += step;
    const time = cursor < DAY_MINUTES ? fromMinutes(cursor) : null;
    if (!time || !timeFitsDay(time, day)) {
      left += 1;
      continue;
    }
    assigned.set(person.id, time);
    taken.add(time);
    cursor += step;
  }
  return { assigned, left };
}

/** "Asia/Dubai" → "Dubai", "America/New_York" → "New York". */
export function zoneCity(zone: string): string {
  return (zone.split("/").pop() ?? zone).replace(/_/g, " ");
}

/**
 * A venue time on the day in another zone: "11:30 am Dubai time", with the date in front when it falls on another
 * calendar day there ("Thu 4 Dec, 11:30 pm New York time").
 */
export function formatInZone(date: string, hhmm: string, zone: string): string {
  const instant = venueDateTimeToUtc(date, hhmm);
  const p = zonedParts(instant, zone);
  const local = `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
  const day = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
  const clock = `${formatClock(local)} ${zoneCity(zone)} time`;
  return day === date ? clock : `${formatSlotDate(day, "short")}, ${clock}`;
}

/** "11:30 am India time". */
export function formatIndia(hhmm: string): string {
  return `${formatClock(hhmm)} India time`;
}

/** "1 hour 30 minutes behind India", "2 hours ahead of India", "the same time as India" (on the interview day). */
export function zoneDifferenceText(date: string, startTime: string, zone: string): string {
  const diff = zoneOffsetMinutes(venueDateTimeToUtc(date, startTime), zone) - VENUE_UTC_OFFSET_MINUTES;
  if (diff === 0) return "the same time as India";
  const abs = Math.abs(diff);
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  const parts = [hours ? `${hours} ${hours === 1 ? "hour" : "hours"}` : null, minutes ? `${minutes} minutes` : null].filter(Boolean).join(" ");
  return diff < 0 ? `${parts} behind India` : `${parts} ahead of India`;
}

/** The day's start as an instant (venue date and start time). */
export function dayStart(day: { date: string; startTime: string }): Date {
  return venueDateTimeToUtc(day.date, day.startTime.slice(0, 5));
}

/** A reminder sent `leadMinutes` before the start is due from then until the start (never after it). */
export function reminderDue(start: Date, leadMinutes: number, now: Date): boolean {
  const at = start.getTime() - leadMinutes * 60_000;
  return now.getTime() >= at && now.getTime() < start.getTime();
}

/** Settings are bounded in the admin form; clamp again so a bad stored value cannot misfire. */
export function clampSetting(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Time zones of India and the Gulf countries (client-safe, pure). Every wall-clock time is worked out by the
 * browser's or the server's own time zone data through `Intl.DateTimeFormat` with `timeZone`; no offset is written
 * here, so a country that changes its clock is followed without a code change.
 */

export const INDIA_ZONE = "Asia/Kolkata";

/** IANA zone per Gulf country code (the countries of the reviewed /jobs-abroad pages). */
export const GULF_ZONES = {
  AE: "Asia/Dubai",
  SA: "Asia/Riyadh",
  QA: "Asia/Qatar",
  KW: "Asia/Kuwait",
  OM: "Asia/Muscat",
  BH: "Asia/Bahrain",
} as const;

export type GulfCountryCode = keyof typeof GULF_ZONES;

export function isGulfCountryCode(code: string): code is GulfCountryCode {
  return Object.hasOwn(GULF_ZONES, code);
}

/** Wall-clock parts of an instant in a zone. `weekday` 0 = Sunday. */
export type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; weekday: number };

const PARTS_FORMATTERS = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(zone: string): Intl.DateTimeFormat {
  let formatter = PARTS_FORMATTERS.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" });
    PARTS_FORMATTERS.set(zone, formatter);
  }
  return formatter;
}

export function zonedParts(instant: Date | number, zone: string): ZonedParts {
  const parts = Object.fromEntries(
    partsFormatter(zone)
      .formatToParts(instant)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<string, number>;
  const hour = parts.hour === 24 ? 0 : (parts.hour ?? 0);
  const weekday = new Date(Date.UTC(parts.year!, parts.month! - 1, parts.day!)).getUTCDay();
  return { year: parts.year!, month: parts.month!, day: parts.day!, hour, minute: parts.minute ?? 0, weekday };
}

/** Minutes the zone's clock is ahead of UTC at that instant (from the zone data, never hardcoded). */
export function zoneOffsetMinutes(instant: Date | number, zone: string): number {
  const ms = typeof instant === "number" ? instant : instant.getTime();
  const p = zonedParts(ms, zone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((asUtc - (ms - (ms % 60_000))) / 60_000);
}

/** "YYYY-MM-DD" of the instant in the zone. */
export function zonedDay(instant: Date | number, zone: string): string {
  const p = zonedParts(instant, zone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** The instant (epoch ms) when the zone's clock shows that day ("YYYY-MM-DD") and minute of the day. */
export function zonedTimeToInstant(day: string, minuteOfDay: number, zone: string): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const wall = Date.UTC(y, m - 1, d, 0, minuteOfDay);
  let instant = wall - zoneOffsetMinutes(wall, zone) * 60_000;
  // A second pass settles an instant next to a clock change in the zone.
  instant = wall - zoneOffsetMinutes(instant, zone) * 60_000;
  return instant;
}

/** "HH:MM" -> minutes after midnight, or null. */
export function minutesOf(time: string): number | null {
  const match = /^([01]?[0-9]|2[0-3]):([0-5][0-9])$/.exec(time.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Minutes after midnight -> "HH:MM" (24-hour). */
export function timeOf(minuteOfDay: number): string {
  const m = ((minuteOfDay % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Whole days between two "YYYY-MM-DD" values (b - a). */
export function dayDifference(a: string, b: string): number {
  const toUtc = (v: string) => {
    const [y, m, d] = v.split("-").map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

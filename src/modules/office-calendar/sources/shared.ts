import "server-only";

import { sql, type AnyColumn, type SQL } from "drizzle-orm";

import { addDays, localDate } from "@/modules/analytics/range";

import type { CalendarItem, SourceQuery } from "../types";

/**
 * Helpers shared by the calendar's read-only loaders. Every loader asks for `limit + 1` rows so it can say that a
 * kind was cut short (the page shows a notice instead of losing items silently).
 */

/**
 * 00:00 of a day in a zone. The zone is a bound parameter (the caller checked it with isValidTimeZone), and PostgreSQL
 * works out the instant, daylight saving included (the analytics rangeBounds idea, written locally).
 */
function dayStart(date: string, zone: string): SQL {
  return sql`((${date}::date)::timestamp at time zone ${zone})`;
}

/** A timestamptz column (or aggregate) inside the viewer's days: [from 00:00, to + 1 day 00:00) in q.zone. */
export function withinDays(column: AnyColumn | SQL, q: Pick<SourceQuery, "from" | "to" | "zone">): SQL {
  return sql`(${column} >= ${dayStart(q.from, q.zone)} and ${column} < ${dayStart(addDays(q.to, 1), q.zone)})`;
}

/** A timestamptz column at or after 00:00 of the range's first day in q.zone (no upper edge). */
export function fromRangeStart(column: AnyColumn | SQL, q: Pick<SourceQuery, "from" | "zone">): SQL {
  return sql`${column} >= ${dayStart(q.from, q.zone)}`;
}

/** The first `limit` rows and whether more were found. */
export function capped<T>(rows: T[], limit: number): { rows: T[]; truncated: boolean } {
  return { rows: rows.slice(0, limit), truncated: rows.length > limit };
}

/** The viewer's calendar day of an instant. */
export function dayOf(at: Date, zone: string): string {
  return localDate(at, zone);
}

/** Items whose day falls inside the asked range (loaders that read a day wider to catch other zones). */
export function insideRange(items: CalendarItem[], q: Pick<SourceQuery, "from" | "to">): CalendarItem[] {
  return items.filter((item) => item.date >= q.from && item.date <= q.to);
}

/** Today in the viewer's zone (expired passports and papers). */
export function todayOf(q: Pick<SourceQuery, "now" | "zone">): string {
  return localDate(q.now, q.zone);
}

/** Drizzle returns timestamps from a subquery or raw SQL as strings; this turns either into a Date. */
export function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

import "server-only";

import { and, asc, desc, eq, gte, lt, lte } from "drizzle-orm";

import type { OfficeWeeklyHoursSetting } from "@/config/settings";
import { db } from "@/db";
import { officeHolidays } from "@/db/schema";
import type { OfficeHolidayRow } from "@/db/schema/office-hours";
import { env } from "@/lib/env";
import { getSettings } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { zonedDay } from "@/modules/time-converter/zones";

import { addDays, officeStatus, weeklyHoursSet, type OfficeDayException, type OfficeStatus } from "./rules";

/** Exceptions loaded for the status (the next opening can be past the listed days). */
const STATUS_DAYS_AHEAD = 120;
const PAST_LIMIT = 50;

export type OfficeHours = {
  zone: string;
  today: string;
  weekly: OfficeWeeklyHoursSetting;
  set: boolean;
  closingSoonMinutes: number;
  aheadDays: number;
  /** Closed days and special hours from today to today + office.holidays_ahead_days (what the contact page lists). */
  listed: OfficeDayException[];
  status: OfficeStatus;
};

function toException(row: Pick<OfficeHolidayRow, "day" | "name" | "kind" | "opensAt" | "closesAt" | "note">): OfficeDayException {
  return { day: row.day, name: row.name, kind: row.kind, opensAt: row.opensAt, closesAt: row.closesAt, note: row.note };
}

/** The office time zone (as the notification quiet hours). */
export function officeZone(): string {
  return env().DEFAULT_TIMEZONE;
}

/** Weekly hours, the coming exceptions and the status now, in the office time zone. */
export async function getOfficeHours(now: Date = new Date()): Promise<OfficeHours> {
  const zone = officeZone();
  const today = zonedDay(now, zone);
  const [settings, rows] = await Promise.all([
    getSettings(["office.weekly_hours", "office.closing_soon_minutes", "office.holidays_ahead_days"]),
    db
      .select({ day: officeHolidays.day, name: officeHolidays.name, kind: officeHolidays.kind, opensAt: officeHolidays.opensAt, closesAt: officeHolidays.closesAt, note: officeHolidays.note })
      .from(officeHolidays)
      .where(and(gte(officeHolidays.day, today), lte(officeHolidays.day, addDays(today, STATUS_DAYS_AHEAD))))
      .orderBy(asc(officeHolidays.day)),
  ]);
  const weekly = settings["office.weekly_hours"] ?? {};
  const closingSoonMinutes = settings["office.closing_soon_minutes"];
  const aheadDays = settings["office.holidays_ahead_days"];
  const exceptions = rows.map(toException);
  const lastListed = addDays(today, aheadDays);
  return {
    zone,
    today,
    weekly,
    set: weeklyHoursSet(weekly),
    closingSoonMinutes,
    aheadDays,
    listed: aheadDays > 0 ? exceptions.filter((e) => e.day <= lastListed) : [],
    status: officeStatus({ now, zone, weekly, holidays: exceptions, closingSoonMinutes }),
  };
}

export type ContactOfficeHours = OfficeHours & { showBadge: boolean };

/**
 * For /contact: null while site.office_hours is off or no weekly hours are set (the page then shows the business
 * hours text from Content as before). `showBadge` follows site.open_now.
 */
export async function loadContactOfficeHours(): Promise<ContactOfficeHours | null> {
  const on = await enabledFeatures();
  if (!on.has("site.office_hours")) return null;
  const hours = await getOfficeHours();
  if (!hours.set) return null;
  return { ...hours, showBadge: on.has("site.open_now") };
}

/** Staff list: upcoming (today on, soonest first) or past (latest first, the last 50). */
export async function listHolidays(when: "upcoming" | "past"): Promise<OfficeHolidayRow[]> {
  const today = zonedDay(new Date(), officeZone());
  if (when === "upcoming") return db.select().from(officeHolidays).where(gte(officeHolidays.day, today)).orderBy(asc(officeHolidays.day));
  return db.select().from(officeHolidays).where(lt(officeHolidays.day, today)).orderBy(desc(officeHolidays.day)).limit(PAST_LIMIT);
}

export async function getHoliday(id: string): Promise<OfficeHolidayRow | null> {
  const [row] = await db.select().from(officeHolidays).where(eq(officeHolidays.id, id)).limit(1);
  return row ?? null;
}

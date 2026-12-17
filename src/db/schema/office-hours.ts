/**
 * Office holidays and special hours (site.office_hours, site.open_now). Layer 56 — references users (core) only;
 * imports nothing from a later layer.
 *
 * The weekly opening hours are a setting (`office.weekly_hours`, edited on /admin/settings/office-hours); this table
 * holds the dates that differ from them: a day the office is closed (a festival, a public holiday) or open at other
 * times. One row per calendar date in the office time zone. `name` and `note` are typed by staff in English and shown
 * on the public contact page, so they never hold personal data. Past rows are kept (the office's own record). Never
 * seeded: the owner adds the real dates.
 */
import { sql } from "drizzle-orm";
import { check, date, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps } from "./_shared";
import { users } from "./core";

/** closed = the whole day; special_hours = open, but only between opensAt and closesAt. */
export const OFFICE_HOLIDAY_KINDS = ["closed", "special_hours"] as const;
export type OfficeHolidayKind = (typeof OFFICE_HOLIDAY_KINDS)[number];

export const OFFICE_HOLIDAY_NAME_MAX = 80;
export const OFFICE_HOLIDAY_NOTE_MAX = 200;

/** "HH:MM", 24-hour clock, office time (the same form as the weekly hours setting). */
export const OFFICE_TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export const officeHolidays = pgTable(
  "office_holidays",
  {
    id: pk(),
    /** The date in the office time zone (YYYY-MM-DD). */
    day: date({ mode: "string" }).notNull(),
    /** e.g. "Sankranti". Shown on the contact page. */
    name: text().notNull(),
    kind: text({ enum: OFFICE_HOLIDAY_KINDS }).notNull().default("closed"),
    opensAt: text(),
    closesAt: text(),
    /** Optional public line, e.g. "WhatsApp messages are answered the next working day." */
    note: text(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("office_holidays_day_uq").on(t.day),
    index("office_holidays_created_by_idx").on(t.createdByUserId),
    index("office_holidays_updated_by_idx").on(t.updatedByUserId),
    check("office_holidays_name_len_chk", sql`char_length(btrim(${t.name})) between 1 and 80`),
    check("office_holidays_note_len_chk", sql`${t.note} is null or char_length(${t.note}) <= 200`),
    check("office_holidays_opens_fmt_chk", sql`${t.opensAt} is null or ${t.opensAt} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
    check("office_holidays_closes_fmt_chk", sql`${t.closesAt} is null or ${t.closesAt} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
    check(
      "office_holidays_kind_hours_chk",
      sql`(${t.kind} = 'closed' and ${t.opensAt} is null and ${t.closesAt} is null) or (${t.kind} = 'special_hours' and ${t.opensAt} is not null and ${t.closesAt} is not null and ${t.opensAt} < ${t.closesAt})`,
    ),
  ],
);

export type OfficeHolidayRow = typeof officeHolidays.$inferSelect;

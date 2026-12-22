/**
 * Export centre: weekly scheduled exports (exports.schedules). Layer 64, after core (users); imports nothing from a
 * later layer.
 *
 * A schedule names one list of the export centre (list key from src/modules/exports, not a database enum), the
 * columns and the list's own whitelisted filters, the format, the weekday and hour (India time) and the staff who
 * get it. Each week the exports.weekly task sends every recipient an email and in-app notice with a link; the file
 * is built only when that person opens the link, with their own permissions and masking at that moment. No file and
 * no row data are stored: a schedule holds settings only.
 */
import { sql } from "drizzle-orm";
import { boolean, check, date, index, pgTable, smallint, text, uuid } from "drizzle-orm/pg-core";

import { emptyTextArray, pk, timestamps, tstz } from "./_shared";
import { users } from "./core";

export const EXPORT_FORMATS = ["xlsx", "csv"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/** Export centre list keys ("cv_submissions", "call_backs"): the registry in src/modules/exports owns the values. */
export const EXPORT_LIST_KEY_RE = /^[a-z][a-z0-9_]{1,39}$/;
export const EXPORT_SCHEDULE_NAME_MAX = 80;
/** Longest saved filter query (the list's whitelisted parameters only, without "?"). */
export const EXPORT_SCHEDULE_QUERY_MAX = 1000;
export const EXPORT_SCHEDULE_COLUMNS_MAX = 60;
export const EXPORT_SCHEDULE_RECIPIENTS_MAX = 20;

export const exportSchedules = pgTable(
  "export_schedules",
  {
    id: pk(),
    name: text().notNull(),
    listKey: text().notNull(),
    /** Column ids chosen (empty = every column of the list). Unknown ids are ignored when the file is built. */
    columns: text().array().notNull().default(emptyTextArray),
    /** The list's own filter parameters as a query string (empty = all rows). */
    query: text().notNull().default(""),
    format: text({ enum: EXPORT_FORMATS }).notNull().default("xlsx"),
    /** ISO weekday in India time: 1 = Monday ... 7 = Sunday. */
    weekday: smallint().notNull(),
    /** Hour of the day in India time (0-23). */
    hour: smallint().notNull().default(8),
    /** Staff user ids (no FK on array elements; the service keeps only active staff who may open the list). */
    recipientUserIds: uuid().array().notNull(),
    enabled: boolean().notNull().default(true),
    /** Monday (India date) of the last week the notices went out: one send per schedule per week. */
    lastSentWeekStart: date({ mode: "string" }),
    lastSentAt: tstz(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("export_schedules_due_idx").on(t.weekday, t.hour).where(sql`${t.enabled}`),
    index("export_schedules_list_idx").on(t.listKey),
    index("export_schedules_created_by_idx").on(t.createdByUserId),
    index("export_schedules_updated_by_idx").on(t.updatedByUserId),
    check("export_schedules_name_chk", sql`btrim(${t.name}) <> '' and char_length(${t.name}) <= 80`),
    check("export_schedules_list_key_chk", sql`${t.listKey} ~ '^[a-z][a-z0-9_]{1,39}$'`),
    check("export_schedules_query_chk", sql`char_length(${t.query}) <= 1000`),
    check("export_schedules_columns_chk", sql`cardinality(${t.columns}) <= 60`),
    check("export_schedules_weekday_chk", sql`${t.weekday} between 1 and 7`),
    check("export_schedules_hour_chk", sql`${t.hour} between 0 and 23`),
    check("export_schedules_recipients_chk", sql`cardinality(${t.recipientUserIds}) between 1 and 20`),
  ],
);

export type ExportScheduleRow = typeof exportSchedules.$inferSelect;

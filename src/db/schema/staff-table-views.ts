/**
 * Command Centre table views (admin.table_tools). Layer 59 — after core (users); imports nothing from a later layer.
 *
 * One row per staff member and main list: the columns they hid, their row density and their saved filters. Personal
 * working preferences only: a saved filter is the list's own whitelisted search parameters (status, owner, country and
 * so on), never row data. Deleted with the user. Nothing here changes who can see a list or a column: the list's own
 * permission and masking rules still apply.
 */
import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";

import { emptyJsonArray, emptyTextArray, timestamps } from "./_shared";
import { users } from "./core";

/** The main Command Centre lists that offer column choice, density and saved filters. */
export const STAFF_TABLE_KEYS = ["cv_submissions", "candidates", "requirements", "jobs", "leads"] as const;
export type StaffTableKey = (typeof STAFF_TABLE_KEYS)[number];

export const STAFF_TABLE_DENSITIES = ["comfortable", "compact"] as const;
export type StaffTableDensity = (typeof STAFF_TABLE_DENSITIES)[number];

export const STAFF_SAVED_FILTER_NAME_MAX = 60;
/** Longest saved query string (whitelisted parameters only, without "?"). */
export const STAFF_SAVED_FILTER_QUERY_MAX = 1000;

/** A saved filter: id (random, client-safe), name typed by the staff member, query string of the list's filters. */
export type StaffSavedFilter = { id: string; name: string; query: string };

export const staffTableViews = pgTable(
  "staff_table_views",
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tableKey: text({ enum: STAFF_TABLE_KEYS }).notNull(),
    /** Column ids hidden by this staff member (unknown ids are ignored when read; required columns always show). */
    hiddenColumns: text().array().notNull().default(emptyTextArray),
    /** Null = the office default (Settings: Command Centre tables). */
    density: text({ enum: STAFF_TABLE_DENSITIES }),
    savedFilters: jsonb().$type<StaffSavedFilter[]>().notNull().default(emptyJsonArray),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.tableKey] }),
    index("staff_table_views_table_idx").on(t.tableKey),
    check("staff_table_views_saved_filters_chk", sql`jsonb_typeof(${t.savedFilters}) = 'array'`),
    check("staff_table_views_hidden_columns_chk", sql`cardinality(${t.hiddenColumns}) <= 40`),
  ],
);

export type StaffTableViewRow = typeof staffTableViews.$inferSelect;

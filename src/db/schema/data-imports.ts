/**
 * Import centre (admin.import_centre). Layer 72 — after core (users) and operations (leads, requirement_requests);
 * imports nothing from a later layer. The CV import keeps its own table (cv_import_batches) and page.
 *
 *  - data_import_batches: one row per Excel file imported from /admin/imports: what kind of rows it held (employers and
 *    contacts go to Leads; requirements go to Requirements as source "import"), the file name for display, the counts
 *    and who imported it. The workbook itself is never stored; rows with problems are listed on the preview only.
 *  - data_import_rows: the records an import created (exactly one of leadId / requirementId), so the batch can show
 *    them and an undo within the hours set in Settings removes only rows nobody has changed since. A record deleted
 *    elsewhere drops its row here (cascade).
 */
import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAtOnly, pk, tstz } from "./_shared";
import { users } from "./core";
import { leads, requirementRequests } from "./operations";

/** leads = employers and contacts (to Leads) · requirements = workforce requirements. */
export const DATA_IMPORT_KINDS = ["leads", "requirements"] as const;
export type DataImportKind = (typeof DATA_IMPORT_KINDS)[number];

export const dataImportBatches = pgTable(
  "data_import_batches",
  {
    id: pk(),
    kind: text({ enum: DATA_IMPORT_KINDS }).notNull(),
    /** Original file name (display only). */
    fileName: text().notNull(),
    totalRows: integer().notNull().default(0),
    createdCount: integer().notNull().default(0),
    /** Rows left out: possible duplicates the staff member did not tick, and rows with problems. */
    skippedCount: integer().notNull().default(0),
    errorCount: integer().notNull().default(0),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    undoneAt: tstz(),
    undoneByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Records the undo removed (records changed since the import are kept and counted as kept). */
    undoneCount: integer(),
    ...createdAtOnly,
  },
  (t) => [
    index("data_import_batches_kind_idx").on(t.kind, t.createdAt),
    index("data_import_batches_created_by_idx").on(t.createdByUserId),
    index("data_import_batches_undone_by_idx").on(t.undoneByUserId),
    check(
      "data_import_batches_counts_chk",
      sql`${t.totalRows} >= 0 and ${t.createdCount} >= 0 and ${t.skippedCount} >= 0 and ${t.errorCount} >= 0 and coalesce(${t.undoneCount}, 0) >= 0`,
    ),
    check("data_import_batches_file_name_chk", sql`char_length(${t.fileName}) between 1 and 255`),
    check("data_import_batches_undone_chk", sql`(${t.undoneAt} is null) = (${t.undoneCount} is null)`),
  ],
);

export const dataImportRows = pgTable(
  "data_import_rows",
  {
    id: pk(),
    batchId: uuid()
      .notNull()
      .references(() => dataImportBatches.id, { onDelete: "cascade" }),
    /** Row number in the sheet (header = 1), for "row 14" messages. */
    rowNumber: integer().notNull(),
    leadId: uuid().references(() => leads.id, { onDelete: "cascade" }),
    requirementId: uuid().references(() => requirementRequests.id, { onDelete: "cascade" }),
    ...createdAtOnly,
  },
  (t) => [
    index("data_import_rows_batch_idx").on(t.batchId, t.rowNumber),
    uniqueIndex("data_import_rows_lead_uq").on(t.leadId).where(sql`${t.leadId} is not null`),
    uniqueIndex("data_import_rows_requirement_uq").on(t.requirementId).where(sql`${t.requirementId} is not null`),
    check("data_import_rows_target_chk", sql`num_nonnulls(${t.leadId}, ${t.requirementId}) = 1`),
    check("data_import_rows_row_chk", sql`${t.rowNumber} >= 2`),
  ],
);

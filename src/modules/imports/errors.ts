import "server-only";

import { prepareSheet, writeBackupWorkbook } from "@/modules/backup/workbook";

import { importColumns, IMPORT_KIND_LABELS, type DataImportKind } from "./fields";
import type { ImportRowTexts } from "./parse";

/**
 * The "rows to fix" download: the problem rows of a checked file, as they were typed, with a Problem column (built
 * with the backup workbook writer like every staff download). The column names are the template's, so staff can fix
 * the rows in this file and import it again (the extra Row and Problem columns are not read). Made on request from
 * the file the browser sends again; nothing is stored.
 */

export type ImportProblemRow = { row: number; texts: ImportRowTexts; problems: readonly string[] };

export async function importProblemsWorkbook(kind: DataImportKind, fileName: string, rows: readonly ImportProblemRow[]): Promise<Uint8Array> {
  const columns = importColumns(kind);
  const sheet = prepareSheet({
    sheetName: "Rows to fix",
    title: `${IMPORT_KIND_LABELS[kind]}: rows to fix from ${fileName}`,
    rows,
    total: rows.length,
    columns: [
      { header: "Row in your file", value: (r) => r.row },
      ...columns.map((c) => ({ header: c.header, value: (r: ImportProblemRow) => r.texts[c.field] ?? "", wrap: c.field === "notes" || c.field === "interest" })),
      { header: "Problem", value: (r) => r.problems.join("; "), wrap: true },
    ],
  });
  const { bytes } = await writeBackupWorkbook({ sheets: [sheet] });
  return bytes;
}

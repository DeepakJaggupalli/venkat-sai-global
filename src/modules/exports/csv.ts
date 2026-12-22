import "server-only";

import { EXPORT_MAX_ROWS, exportFilename, formatExportDateTime, neutraliseFormula, type XlsxCellValue, type XlsxColumn } from "@/lib/xlsx-export";

/**
 * CSV version of a staff export (exports.csv): the header row (S.No first) and the data rows of the Excel file, without
 * its company and title rows. UTF-8 with a byte order mark (so Excel opens Telugu and Hindi names correctly), CRLF line
 * ends, the same formula neutralising and the same row cap as the Excel file.
 */

export const CSV_MIME = "text/csv; charset=utf-8";

function cellText(value: XlsxCellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : formatExportDateTime(value);
  return neutraliseFormula(value.replace(/\r\n?/g, "\n"));
}

function csvField(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildCsv<T>(input: { rows: readonly T[]; columns: readonly XlsxColumn<T>[]; maxRows?: number }): Uint8Array {
  const rows = input.rows.slice(0, input.maxRows ?? EXPORT_MAX_ROWS);
  const lines = [["S.No", ...input.columns.map((c) => c.header)].map((h) => csvField(neutraliseFormula(h))).join(",")];
  rows.forEach((row, i) => {
    lines.push([String(i + 1), ...input.columns.map((c) => csvField(cellText(c.value(row))))].join(","));
  });
  return new TextEncoder().encode(`\uFEFF${lines.join("\r\n")}\r\n`);
}

/** venkat-sai-<slug>-YYYY-MM-DD.csv (same name as the Excel file). */
export function csvFilename(slug: string, generatedAt: Date = new Date()): string {
  return exportFilename(slug, generatedAt).replace(/\.xlsx$/, ".csv");
}

export function csvResponse(bytes: Uint8Array, filename: string): Response {
  return new Response(bytes as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": CSV_MIME,
      "Content-Disposition": `attachment; filename="${filename.replace(/[^A-Za-z0-9._-]/g, "_")}"`,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

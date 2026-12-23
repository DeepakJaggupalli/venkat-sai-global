import "server-only";

import { formatExportDate, formatExportDateTime } from "@/lib/xlsx-export";
import { prepareSheet, writeBackupWorkbook } from "@/modules/backup/workbook";
import { WEEKDAY_LABELS, weekdayOf } from "@/modules/office-hours/rules";

import { STAFF_LEAVE_KIND_LABELS, STAFF_LEAVE_PART_SHORT } from "./labels";
import type { SheetRow } from "./queries";
import { clockTime, hoursNumber, monthLabel } from "./rules";

/**
 * The month sheet of staff attendance and leave (managers, hr.attendance_sheet): one row per staff member per day up
 * to today, in the office time zone. Same layout as every staff download (company row, description row, header row).
 * Leave shows the kind and part (managers see kinds); reasons and notes of the decision are never in the file.
 */

/** Rows a month can need: a large office of 150 staff over 31 days. */
export const SHEET_MAX_ROWS = 5000;

export async function attendanceMonthWorkbook(input: { month: string; zone: string; rows: readonly SheetRow[] }): Promise<Uint8Array> {
  const { zone } = input;
  const sheet = prepareSheet(
    {
      sheetName: "Attendance",
      title: `Staff attendance and leave, ${monthLabel(input.month)} (times in ${zone})`,
      rows: input.rows,
      total: input.rows.length,
      columns: [
        { header: "Date", value: (r) => formatExportDate(r.day) },
        { header: "Day", value: (r) => WEEKDAY_LABELS[weekdayOf(r.day)] },
        { header: "Office open", value: (r) => (r.working ? "Yes" : "No") },
        { header: "Staff member", value: (r) => r.name },
        { header: "Branch", value: (r) => r.record?.branchName ?? "" },
        { header: "Checked in", value: (r) => (r.record?.checkInAt ? clockTime(r.record.checkInAt, zone) : "") },
        { header: "Checked out", value: (r) => (r.record?.checkOutAt ? clockTime(r.record.checkOutAt, zone) : "") },
        { header: "Hours", value: (r) => (r.workedMinutes === null ? "" : hoursNumber(r.workedMinutes)) },
        { header: "Late (minutes after opening)", value: (r) => r.lateMinutes ?? "" },
        { header: "Leave", value: (r) => (r.leave ? [STAFF_LEAVE_KIND_LABELS[r.leave.kind], STAFF_LEAVE_PART_SHORT[r.leave.part]].filter(Boolean).join(", ") : "") },
        { header: "Note", value: (r) => r.record?.note ?? "", wrap: true },
        { header: "Corrected by a manager", value: (r) => (r.record?.correctedAt ? `Yes, ${formatExportDateTime(r.record.correctedAt)}` : "") },
      ],
    },
    { maxRows: SHEET_MAX_ROWS },
  );
  const { bytes } = await writeBackupWorkbook({ sheets: [sheet] });
  return bytes;
}

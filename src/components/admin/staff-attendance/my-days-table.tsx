import { CalendarDays } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import type { MyDayRow } from "@/modules/staff-attendance/queries";
import { clockTime, dayLabel, formatDuration } from "@/modules/staff-attendance/rules";

import { DayNotes } from "./status";

const notRecorded = <span className="text-muted-foreground">Not recorded</span>;

/** The signed-in staff member's month: one row per working day (and any other day with a check in or leave). */
export function MyDaysTable({ rows, zone, monthName }: { rows: MyDayRow[]; zone: string; monthName: string }) {
  const columns: DataTableColumn<MyDayRow>[] = [
    {
      id: "day",
      header: "Day",
      primary: true,
      nowrap: true,
      cell: (r) => (
        <span className="font-medium">
          {dayLabel(r.day)}
          {r.working ? null : <span className="block text-xs font-normal text-muted-foreground">Office closed</span>}
        </span>
      ),
    },
    { id: "in", header: "Checked in", nowrap: true, cell: (r) => (r.record?.checkInAt ? clockTime(r.record.checkInAt, zone) : notRecorded) },
    { id: "out", header: "Checked out", nowrap: true, cell: (r) => (r.record?.checkOutAt ? clockTime(r.record.checkOutAt, zone) : notRecorded) },
    { id: "hours", header: "Hours", nowrap: true, cell: (r) => (r.workedMinutes === null ? "" : formatDuration(r.workedMinutes)) },
    {
      id: "notes",
      header: "Leave, late and notes",
      cell: (r) => <DayNotes leave={r.leave} lateMinutes={r.lateMinutes} correctedAt={r.record?.correctedAt ?? null} note={r.record?.note ?? null} />,
    },
  ];
  return (
    <DataTable
      caption={`My attendance, ${monthName}`}
      rows={rows}
      getRowId={(r) => r.day}
      bordered={false}
      columns={columns}
      empty={<EmptyState icon={<CalendarDays />} size="sm" variant="plain" title="No days yet" description="Your check ins and leave for this month appear here." />}
    />
  );
}

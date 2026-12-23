import { Users } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import type { TeamTodayRow } from "@/modules/staff-attendance/queries";
import { clockInput, clockTime } from "@/modules/staff-attendance/rules";

import { CorrectDayDialog } from "./correct-day-dialog";
import { DayNotes, DayStateBadge } from "./status";

/** Managers: every active staff member today with their state, times, leave and a Correct button (not on one's own row). */
export function TeamTodayTable({ rows, zone, today, viewerId }: { rows: TeamTodayRow[]; zone: string; today: string; viewerId: string }) {
  const columns: DataTableColumn<TeamTodayRow>[] = [
    { id: "name", header: "Staff member", primary: true, cell: (r) => <span className="font-medium">{r.name}</span> },
    { id: "state", header: "Today", cell: (r) => <DayStateBadge state={r.state} /> },
    { id: "in", header: "Checked in", nowrap: true, cell: (r) => (r.record?.checkInAt ? clockTime(r.record.checkInAt, zone) : "") },
    { id: "out", header: "Checked out", nowrap: true, cell: (r) => (r.record?.checkOutAt ? clockTime(r.record.checkOutAt, zone) : "") },
    { id: "branch", header: "Branch", hideOnMobile: true, cell: (r) => r.record?.branchName ?? "" },
    {
      id: "notes",
      header: "Leave, late and notes",
      cell: (r) => <DayNotes leave={r.leave} lateMinutes={r.lateMinutes} correctedAt={r.record?.correctedAt ?? null} note={r.record?.note ?? null} />,
    },
    {
      id: "actions",
      header: <span className="sr-only">Actions</span>,
      mobileLabel: "Actions",
      hideable: false,
      cell: (r) =>
        r.userId === viewerId ? (
          <span className="text-xs text-muted-foreground">Another manager corrects your day</span>
        ) : (
          <CorrectDayDialog
            person={{ userId: r.userId, name: r.name, day: today }}
            today={today}
            defaults={{ checkIn: clockInput(r.record?.checkInAt ?? null, zone), checkOut: clockInput(r.record?.checkOutAt ?? null, zone) }}
          />
        ),
    },
  ];
  return (
    <DataTable
      caption="The team today"
      rows={rows}
      getRowId={(r) => r.userId}
      bordered={false}
      columns={columns}
      empty={<EmptyState icon={<Users />} size="sm" variant="plain" title="No active staff members" description="Staff accounts appear here once they are active." />}
    />
  );
}

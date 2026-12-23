import { CalendarOff, Inbox } from "lucide-react";

import { ActionButton } from "@/components/admin/action-button";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { STAFF_LEAVE_KINDS, type StaffLeaveKind } from "@/db/schema/staff-attendance";
import { formatDateTime } from "@/lib/format";
import { cancelLeaveAction } from "@/modules/staff-attendance/actions";
import { STAFF_LEAVE_KIND_LABELS } from "@/modules/staff-attendance/labels";
import type { ApprovedLeaveItem, LeaveRequestItem, PendingLeaveItem } from "@/modules/staff-attendance/queries";
import { canCancelLeave, daysText, leaveDatesText, type YearTotals } from "@/modules/staff-attendance/rules";

import { DecideLeaveDialog } from "./leave-dialogs";
import { LeaveStatusBadge } from "./status";

/** The signed-in staff member's requests, with the decision and note, and Cancel while allowed. */
export function MyLeaveTable({ rows, today }: { rows: LeaveRequestItem[]; today: string }) {
  const columns: DataTableColumn<LeaveRequestItem>[] = [
    { id: "dates", header: "Dates", primary: true, cell: (r) => <span className="font-medium">{leaveDatesText(r)}</span> },
    { id: "kind", header: "Kind", cell: (r) => STAFF_LEAVE_KIND_LABELS[r.kind] },
    { id: "days", header: "Working days", nowrap: true, cell: (r) => daysText(r.days) },
    { id: "status", header: "Status", cell: (r) => <LeaveStatusBadge status={r.status} /> },
    {
      id: "decision",
      header: "Decision",
      hideOnMobile: true,
      cell: (r) =>
        r.decidedAt ? (
          <span className="text-sm">
            {r.decidedByName ?? "A manager"}, {formatDateTime(r.decidedAt)}
            {r.decisionNote ? <span className="block text-muted-foreground">{r.decisionNote}</span> : null}
          </span>
        ) : (
          ""
        ),
    },
    {
      id: "actions",
      header: <span className="sr-only">Actions</span>,
      mobileLabel: "Actions",
      hideable: false,
      cell: (r) =>
        canCancelLeave(r, today) ? (
          <ActionButton
            action={cancelLeaveAction.bind(null, { id: r.id })}
            variant="ghost"
            confirm={{ title: "Cancel this leave request?", description: leaveDatesText(r), confirmLabel: "Cancel request", destructive: true }}
          >
            Cancel<span className="sr-only"> leave for {leaveDatesText(r)}</span>
          </ActionButton>
        ) : null,
    },
  ];
  return (
    <DataTable
      caption="My leave requests"
      rows={rows}
      getRowId={(r) => r.id}
      bordered={false}
      columns={columns}
      empty={<EmptyState icon={<CalendarOff />} size="sm" variant="plain" title="No leave requests yet" description="Press Ask for leave to send one to the managers." />}
    />
  );
}

/** Managers: requests waiting for a decision, oldest first; one's own request is decided by another manager. */
export function DecideLeaveTable({ rows, viewerId }: { rows: PendingLeaveItem[]; viewerId: string }) {
  const columns: DataTableColumn<PendingLeaveItem>[] = [
    { id: "name", header: "Staff member", primary: true, cell: (r) => <span className="font-medium">{r.name}</span> },
    { id: "dates", header: "Dates", cell: (r) => leaveDatesText(r) },
    { id: "kind", header: "Kind", cell: (r) => STAFF_LEAVE_KIND_LABELS[r.kind] },
    { id: "days", header: "Working days", nowrap: true, cell: (r) => daysText(r.days) },
    { id: "taken", header: "Approved this year", nowrap: true, hideOnMobile: true, cell: (r) => daysText(r.takenThisYear) },
    { id: "reason", header: "Reason", cell: (r) => (r.reason ? <span className="text-sm">{r.reason}</span> : <span className="text-muted-foreground">None given</span>) },
    { id: "asked", header: "Asked", nowrap: true, hideOnMobile: true, cell: (r) => formatDateTime(r.createdAt) },
    {
      id: "actions",
      header: <span className="sr-only">Actions</span>,
      mobileLabel: "Actions",
      hideable: false,
      cell: (r) => (r.userId === viewerId ? <span className="text-xs text-muted-foreground">Another manager decides your leave</span> : <DecideLeaveDialog request={r} />),
    },
  ];
  return (
    <DataTable
      caption="Leave requests waiting for a decision"
      rows={rows}
      getRowId={(r) => r.id}
      bordered={false}
      columns={columns}
      empty={<EmptyState icon={<Inbox />} size="sm" variant="plain" title="Nothing to decide" description="New leave requests appear here." />}
    />
  );
}

/** Approved leave this month for everyone: names and dates (the kind only for managers). */
export function MonthLeaveTable({ rows, monthName, showKind }: { rows: ApprovedLeaveItem[]; monthName: string; showKind: boolean }) {
  const columns: DataTableColumn<ApprovedLeaveItem>[] = [
    { id: "name", header: "Staff member", primary: true, cell: (r) => <span className="font-medium">{r.name}</span> },
    { id: "dates", header: "Dates", cell: (r) => leaveDatesText(r) },
    { id: "days", header: "Working days", nowrap: true, cell: (r) => daysText(r.days) },
    ...(showKind ? [{ id: "kind", header: "Kind", cell: (r: ApprovedLeaveItem) => (r.kind ? STAFF_LEAVE_KIND_LABELS[r.kind] : "") }] : []),
  ];
  return (
    <DataTable
      caption={`Approved leave, ${monthName}`}
      rows={rows}
      getRowId={(r) => r.id}
      bordered={false}
      columns={columns}
      empty={<EmptyState icon={<CalendarOff />} size="sm" variant="plain" title="No approved leave" description={`Approved leave in ${monthName} appears here.`} />}
    />
  );
}

type TotalsRow = { kind: StaffLeaveKind; approved: number; pending: number };

/** This year's days per kind: approved and waiting (declined and cancelled requests do not count). */
export function YearTotalsTable({ totals, year }: { totals: YearTotals; year: number }) {
  const rows: TotalsRow[] = STAFF_LEAVE_KINDS.map((kind) => ({ kind, ...totals.byKind[kind] })).filter((r) => r.approved || r.pending);
  const columns: DataTableColumn<TotalsRow>[] = [
    { id: "kind", header: "Kind", primary: true, cell: (r) => <span className="font-medium">{STAFF_LEAVE_KIND_LABELS[r.kind]}</span> },
    { id: "approved", header: "Approved", align: "right", cell: (r) => daysText(r.approved) },
    { id: "pending", header: "Waiting for a decision", align: "right", cell: (r) => (r.pending ? daysText(r.pending) : "") },
  ];
  return (
    <DataTable
      caption={`My leave in ${year} by kind`}
      rows={rows}
      getRowId={(r) => r.kind}
      bordered={false}
      columns={columns}
      empty={<EmptyState icon={<CalendarOff />} size="sm" variant="plain" title={`No leave in ${year} yet`} description="Approved and waiting days are counted here." />}
    />
  );
}

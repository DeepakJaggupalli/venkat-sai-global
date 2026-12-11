import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { TICKET_CATEGORY_LABELS, TICKET_PRIORITY_LABELS, TICKET_STATUS_LABELS } from "@/modules/operations/constants";
import { staffTicketHref } from "@/modules/operations/links";
import type { PartnerComplaintRow } from "@/modules/partner-trust/types";

/**
 * Complaints, grievances and money reports linked to a partner: code, kind, priority and status only. Rows open the
 * ticket for staff with support.view (`canOpen`), where the report itself and the staff-only note are.
 */
export function ComplaintsTable({ rows, canOpen, timeZone }: { rows: PartnerComplaintRow[]; canOpen: boolean; timeZone: string }) {
  return (
    <DataTable
      caption="Complaints and money reports linked to this partner"
      bordered={false}
      rows={rows}
      getRowId={(r) => r.ticketId}
      rowLink={canOpen ? (r) => ({ href: staffTicketHref(r.ticketId), label: `Open ${r.code}` }) : undefined}
      columns={[
        { id: "code", header: "Reference", primary: true, cell: (r) => <span className="font-mono text-sm">{r.code}</span> },
        {
          id: "kind",
          header: "Kind",
          cell: (r) =>
            r.moneyReport ? (
              <StatusBadge size="sm" tone="danger">
                Money demand report
              </StatusBadge>
            ) : (
              <span>{r.isGrievance && r.category !== "grievance" ? `${TICKET_CATEGORY_LABELS[r.category]} (grievance)` : TICKET_CATEGORY_LABELS[r.category]}</span>
            ),
        },
        { id: "priority", header: "Priority", cell: (r) => TICKET_PRIORITY_LABELS[r.priority] },
        { id: "status", header: "Status", cell: (r) => TICKET_STATUS_LABELS[r.status] },
        { id: "created", header: "Received", hideOnMobile: true, cell: (r) => <DateText value={r.createdAt} timeZone={timeZone} /> },
      ]}
      empty={<EmptyState size="sm" variant="plain" title="No complaints or money reports" description="Reports from the Verify our staff page and complaints linked to this partner appear here." />}
    />
  );
}

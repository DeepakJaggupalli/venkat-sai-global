import { Stamp } from "lucide-react";
import Link from "next/link";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { REQUIREMENTS_PATH } from "@/modules/compliance/labels";
import type { EmigrateListRow } from "@/modules/compliance/queries";
import { clearedLabel } from "@/modules/compliance/rules";

import { PermissionDates, PermissionReference, PermissionScan, PermissionStatus } from "./permission-cells";

/** Every recorded eMigrate permission; edits happen on the requirement's card. */
export function EmigratePermissionsTable({ rows, filtered }: { rows: EmigrateListRow[]; filtered: boolean }) {
  const columns: DataTableColumn<EmigrateListRow>[] = [
    {
      id: "requirement",
      header: "Requirement",
      primary: true,
      cell: (p) => (
        <div className="min-w-0">
          <Link href={`${REQUIREMENTS_PATH}/${p.requirementId}`} className="font-medium text-foreground underline underline-offset-4">
            {p.requirementCode}
          </Link>
          <p className="text-sm break-words text-muted-foreground">{p.requirementTitle}</p>
        </div>
      ),
    },
    { id: "reference", header: "Demand and permission", cell: (p) => <PermissionReference p={p} /> },
    { id: "status", header: "Status", cell: (p) => <PermissionStatus p={p} /> },
    { id: "dates", header: "Dates", cell: (p) => <PermissionDates p={p} /> },
    {
      id: "workers",
      header: "Workers",
      cell: (p) => (
        <span className="flex flex-col gap-1 text-sm">
          <span>{p.approvedWorkers != null ? `${p.approvedWorkers.toLocaleString("en-IN")} approved on this permission` : "Approved number not recorded"}</span>
          <span className="text-muted-foreground">Requirement: {clearedLabel(p.cleared)}</span>
          {p.cleared.over ? (
            <StatusBadge size="sm" tone="warning">
              More cleared than approved
            </StatusBadge>
          ) : null}
        </span>
      ),
    },
    { id: "scan", header: "Scan", cell: (p) => <PermissionScan p={p} /> },
  ];
  return (
    <DataTable
      caption="eMigrate permissions"
      rows={rows}
      getRowId={(p) => p.id}
      bordered={false}
      columns={columns}
      empty={
        <EmptyState
          icon={<Stamp />}
          size="sm"
          variant="plain"
          title={filtered ? "No permissions here" : "No eMigrate permissions recorded"}
          description={filtered ? "Choose another view to see the rest." : "Record the demand and permission on each requirement page, in the eMigrate permissions card."}
        />
      }
    />
  );
}

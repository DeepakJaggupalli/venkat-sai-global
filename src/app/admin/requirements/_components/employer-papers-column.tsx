import type { DataTableColumn } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { requirementPaperSummaries } from "@/modules/employer-papers/queries";
import { paperBadge, type PaperRequirementRef } from "@/modules/employer-papers/rules";
import type { StaffContext } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * The "Papers" column of the requirements table: missing, expired or expiring papers, pending attestation, or all in.
 * One query for the rows on the page; no column while the switch is off.
 */
export async function employerPapersColumns<T extends PaperRequirementRef>(ctx: StaffContext, rows: readonly T[]): Promise<DataTableColumn<T>[]> {
  if (!rows.length || !(await featureOn("ops.employer_papers"))) return [];
  const summaries = await requirementPaperSummaries(ctx, rows);
  return [
    {
      id: "papers",
      header: "Papers",
      hideOnMobile: true,
      nowrap: true,
      cell: (r) => {
        const badge = paperBadge(summaries.get(r.id));
        return badge ? (
          <StatusBadge size="sm" tone={badge.tone} srPrefix="Employer papers:">
            {badge.label}
          </StatusBadge>
        ) : null;
      },
    },
  ];
}

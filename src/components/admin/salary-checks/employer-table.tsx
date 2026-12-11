import { Building2 } from "lucide-react";
import Link from "next/link";

import { WatchBadge } from "@/components/admin/employer-watch/watch-badge";
import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { watchLevelsFor } from "@/modules/employer-watch/queries";
import type { StaffContext } from "@/modules/identity/authz";
import type { SalaryEmployerRow } from "@/modules/salary-checks/queries";
import { EMPLOYER_WINDOW_MONTHS, salaryTabHref } from "@/modules/salary-checks/rules";

import { SalaryWatchListLink } from "./watch-list-link";

/**
 * The watch-list reason from the employer's problem months, like watchReasonFor: not paid or paid less suggest unpaid
 * wages, late pay otherwise. Null without a problem month (months closed as "no real problem" do not count).
 */
function reasonFor(row: SalaryEmployerRow): "late_pay" | "unpaid_wages" | null {
  if (row.unpaidProblems > 0) return "unpaid_wages";
  return row.lateProblems > 0 ? "late_pay" : null;
}

/**
 * By employer: counts over the last salary months per employer the workers were supplied to when asked (numbers only,
 * never worker names). Staff only: small numbers can point to one worker. Open problems link to the filtered list.
 */
export async function SalaryEmployerTable({ ctx, rows }: { ctx: StaffContext; rows: SalaryEmployerRow[] }) {
  const levels = await watchLevelsFor(
    ctx,
    rows.flatMap((r) => (r.organizationId ? [r.organizationId] : [])),
  );
  return (
    <DataTable
      caption={`Salary checks by employer, last ${EMPLOYER_WINDOW_MONTHS} months`}
      rows={rows}
      getRowId={(r) => r.organizationId ?? "not-recorded"}
      columns={[
        {
          id: "employer",
          header: "Employer",
          primary: true,
          cell: (r) =>
            r.organizationId ? (
              <span className="flex flex-wrap items-center gap-2">
                <Link href={`/admin/organizations/${r.organizationId}`} className="font-medium text-navy underline underline-offset-4">
                  {r.name ?? "Employer"}
                </Link>
                <WatchBadge level={levels.get(r.organizationId)} />
              </span>
            ) : (
              <span className="text-muted-foreground">Employer not recorded</span>
            ),
        },
        { id: "workers", header: "Workers", align: "right", cell: (r) => r.workers },
        { id: "answers", header: "Answers", align: "right", hideOnMobile: true, cell: (r) => `${r.answers} of ${r.asked}` },
        { id: "onTime", header: "On time", align: "right", cell: (r) => r.onTime },
        { id: "late", header: "Late", align: "right", cell: (r) => r.late },
        { id: "notPaid", header: "Not paid", align: "right", cell: (r) => r.notPaid },
        { id: "paidLess", header: "Paid less", align: "right", cell: (r) => r.paidLess },
        { id: "noAnswer", header: "No answer", align: "right", hideOnMobile: true, cell: (r) => r.noAnswer },
        {
          id: "open",
          header: "Open problems",
          align: "right",
          cell: (r) =>
            r.open && r.organizationId ? (
              <Link href={salaryTabHref("problems", r.organizationId)} className="font-semibold text-navy underline underline-offset-4" aria-label={`${r.open} open problems for ${r.name ?? "this employer"}`}>
                {r.open}
              </Link>
            ) : (
              r.open
            ),
        },
        {
          id: "watch",
          header: "Watch list",
          hideOnMobile: true,
          cell: (r) => {
            const reason = reasonFor(r);
            return reason && r.organizationId ? <SalaryWatchListLink ctx={ctx} organizationId={r.organizationId} employer={r.name} reason={reason} /> : null;
          },
        },
      ]}
      empty={
        <EmptyState
          icon={<Building2 />}
          title="No salary checks yet"
          description={`Counts appear here once workers abroad are asked about their salary. They cover the last ${EMPLOYER_WINDOW_MONTHS} salary months.`}
        />
      }
    />
  );
}

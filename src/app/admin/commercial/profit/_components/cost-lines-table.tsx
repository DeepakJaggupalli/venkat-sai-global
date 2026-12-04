import { ReceiptText } from "lucide-react";
import Link from "next/link";

import { FileLink } from "@/components/files";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { Pagination } from "@/components/shared/pagination";
import type { Paginated, SearchParams } from "@/lib/http";
import { COST_CATEGORY_LABELS, NO_EMPLOYER_LABEL } from "@/modules/requirement-costs/labels";
import type { CostAmount } from "@/modules/requirement-costs/profit";
import type { CostLine } from "@/modules/requirement-costs/types";

import { PROFIT_BASE } from "./profit-tables";

/** "All costs" view: every cost line the filters match, newest date paid first, with totals per currency. */
export function CostLinesTable({ result, searchParams, filtered }: { result: Paginated<CostLine> & { totals: CostAmount[] }; searchParams: SearchParams; filtered: boolean }) {
  return (
    <DataTable
      caption="Cost lines"
      rows={result.items}
      getRowId={(c) => c.id}
      bordered={false}
      columns={[
        { id: "spentOn", header: "Date paid", nowrap: true, cell: (c) => <DateText value={c.spentOn} dateOnly /> },
        {
          id: "requirement",
          header: "Requirement",
          cell: (c) => (
            <div className="min-w-0">
              <Link className="font-medium text-teal-strong tabular-nums underline underline-offset-4" href={`${PROFIT_BASE}/requirements/${c.requirementId}`}>
                {c.requirementCode}
              </Link>
              <p className="text-xs break-words text-muted-foreground">{c.requirementTitle}</p>
            </div>
          ),
        },
        { id: "employer", header: "Employer", hideOnMobile: true, cell: (c) => c.employerName ?? <span className="text-muted-foreground">{NO_EMPLOYER_LABEL}</span> },
        { id: "category", header: "What for", cell: (c) => COST_CATEGORY_LABELS[c.category] },
        {
          id: "paidTo",
          header: "Paid to",
          primary: true,
          cell: (c) => (
            <div className="min-w-0">
              <p className="font-medium break-words text-foreground">{c.paidTo}</p>
              {c.note ? <p className="text-xs break-words whitespace-pre-line text-muted-foreground">{c.note}</p> : null}
            </div>
          ),
        },
        { id: "amount", header: "Amount", align: "right", nowrap: true, cell: (c) => <MoneyText amountMinor={c.amountMinor} currency={c.currency} tabular /> },
        {
          id: "receipt",
          header: "Receipt",
          cell: (c) =>
            c.receipt ? (
              <FileLink file={c.receipt} showMeta={false}>
                Receipt<span className="sr-only"> for the cost paid to {c.paidTo}</span>
              </FileLink>
            ) : (
              <span className="text-muted-foreground">
                <span aria-hidden="true">—</span>
                <span className="sr-only">No receipt</span>
              </span>
            ),
        },
        { id: "addedBy", header: "Added by", hideOnMobile: true, cell: (c) => c.createdByName ?? <span className="text-muted-foreground">—</span> },
      ]}
      empty={
        <EmptyState
          icon={<ReceiptText />}
          size="sm"
          variant="plain"
          title={filtered ? "No costs match" : "No costs yet"}
          description={filtered ? "Try another period, category or search." : "Costs added on a requirement, or with Add a cost above, appear here."}
        />
      }
      footer={
        <div className="space-y-3">
          {result.totals.length ? (
            <p className="text-sm">
              <span className="font-medium">Total for these filters: </span>
              {result.totals.map((t, i) => (
                <span key={t.currency}>
                  {i ? <span className="text-muted-foreground"> · </span> : null}
                  <MoneyText amountMinor={t.amountMinor} currency={t.currency} tabular />
                </span>
              ))}
            </p>
          ) : null}
          <Pagination pathname={PROFIT_BASE} searchParams={searchParams} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="costs" />
        </div>
      }
    />
  );
}

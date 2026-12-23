import type { Metadata } from "next";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/shared/status-badge";
import { parsePage, type SearchParams } from "@/lib/http";
import { requireOrgMember } from "@/modules/identity/authz";
import { listOrgQuotes, type QuoteListItem } from "@/modules/quotes/queries";
import { QUOTE_PORTAL_FEATURES, QUOTE_STATUS_LABELS, QUOTE_STATUS_TONE, QUOTES_PORTAL_PATH, quotePortalPath, WORKERS_NEVER_PAY } from "@/modules/quotes/rules";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Quotes" };

const columns: DataTableColumn<QuoteListItem>[] = [
  {
    id: "quote",
    header: "Quote",
    primary: true,
    cell: (q) => (
      <span className="min-w-0">
        <span className="block font-medium text-foreground">{q.title}</span>
        <span className="block text-xs text-muted-foreground">
          {q.code} · requirement {q.requirementCode}
        </span>
      </span>
    ),
  },
  { id: "total", header: "Total", align: "right", cell: (q) => <MoneyText amountMinor={q.totalMinor} currency={q.currency} tabular /> },
  { id: "validUntil", header: "Valid until", cell: (q) => <DateText value={q.validUntil} dateOnly /> },
  {
    id: "status",
    header: "Status",
    cell: (q) => (
      <StatusBadge tone={QUOTE_STATUS_TONE[q.shownStatus]} size="sm">
        {QUOTE_STATUS_LABELS[q.shownStatus]}
      </StatusBadge>
    ),
  },
];

/** The quotes Venkat Sai Global sent the company (members with billing access; never drafts). */
export default async function EmployerQuotesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireOrgMember("employer", "employer.billing.view");
  await requireFeature(...QUOTE_PORTAL_FEATURES);
  const sp = await searchParams;
  const result = await listOrgQuotes(ctx, parsePage(sp, { defaultSize: 20, maxSize: 50 }));

  return (
    <div className="space-y-6">
      <PageHeader title="Quotes" description={`Quotes from Venkat Sai Global for your workforce requirements. Open one to read the fees and terms and to accept it. ${WORKERS_NEVER_PAY}`} />
      <DataTable
        caption="Quotes from Venkat Sai Global"
        columns={columns}
        rows={result.items}
        getRowId={(q) => q.id}
        rowHref={(q) => quotePortalPath(q.id)}
        rowLabel={(q) => `Open quote ${q.code}`}
        empty={<EmptyState title="No quotes yet" description="When Venkat Sai Global sends you a quote for a requirement, it shows here." size="sm" />}
        footer={<Pagination pathname={QUOTES_PORTAL_PATH} searchParams={sp} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="quotes" />}
      />
    </div>
  );
}

import type { Metadata } from "next";

import { ActionForm } from "@/components/admin/action-form";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterSelect } from "@/components/shared/filters";
import { MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { parsePage, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { saveStandardTermsAction } from "@/modules/quotes/actions";
import { listQuotes, quoteConfig, quoteOrganizationOptions, type QuoteListItem } from "@/modules/quotes/queries";
import { QUOTE_LIMITS, QUOTE_STATUS_FILTER_OPTIONS, QUOTE_STATUS_LABELS, QUOTE_STATUS_TONE, QUOTES_ADMIN_PATH, QUOTES_FEATURE, quoteAdminPath } from "@/modules/quotes/rules";
import { quoteListFiltersSchema } from "@/modules/quotes/schemas";
import { requireFeature } from "@/modules/settings/feature-gate";

import { COMMERCIAL_CRUMB } from "../_lib/nav";

export const metadata: Metadata = { title: "Quotes" };

const columns: DataTableColumn<QuoteListItem>[] = [
  {
    id: "quote",
    header: "Quote",
    primary: true,
    cell: (q) => (
      <span className="min-w-0">
        <span className="block font-medium text-foreground">{q.code}</span>
        <span className="block text-xs text-muted-foreground">{q.title}</span>
      </span>
    ),
  },
  { id: "employer", header: "Employer", cell: (q) => q.organizationName ?? "—" },
  { id: "requirement", header: "Requirement", cell: (q) => q.requirementCode, hideOnMobile: true },
  { id: "total", header: "Total", align: "right", cell: (q) => <MoneyText amountMinor={q.totalMinor} currency={q.currency} tabular /> },
  { id: "validUntil", header: "Valid until", cell: (q) => <DateText value={q.validUntil} dateOnly />, hideOnMobile: true },
  {
    id: "status",
    header: "Status",
    cell: (q) => (
      <StatusBadge size="sm" tone={QUOTE_STATUS_TONE[q.shownStatus]}>
        {QUOTE_STATUS_LABELS[q.shownStatus]}
      </StatusBadge>
    ),
  },
];

/** Quotes to employers (commercial.view), newest first, with the standard terms for new quotes (settings.manage). */
export default async function QuotesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const staff = await requireStaff("commercial.view");
  await requireFeature(QUOTES_FEATURE);
  const sp = await searchParams;
  const filters = quoteListFiltersSchema.parse({ status: sp.status, organizationId: sp.org, requirementId: sp.requirement });
  const canTerms = staffCan(staff, "settings.manage");
  const [result, orgs, config] = await Promise.all([listQuotes(staff, filters, parsePage(sp, { defaultSize: 25, maxSize: 100 })), quoteOrganizationOptions(staff), canTerms ? quoteConfig() : Promise.resolve(null)]);
  const filtered = Boolean(filters.status || filters.organizationId || filters.requirementId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quotes"
        description="Formal quotes to employers for their requirements: fee per worker in one currency, terms and online acceptance. Accepted quotes become the service agreement and the advance invoice with one click each."
        breadcrumbs={[COMMERCIAL_CRUMB, { label: "Quotes" }]}
        actions={staffCan(staff, "commercial.invoices") ? [{ label: "New quote", href: `${QUOTES_ADMIN_PATH}/new` }] : []}
      />
      <SectionCard title="All quotes" flush>
        <div className="p-4 sm:p-5">
          <FilterBar paramKeys={["status", "org", "requirement"]} label="Filter quotes">
            <FilterSelect param="status" label="Status" allLabel="All statuses" options={QUOTE_STATUS_FILTER_OPTIONS} />
            {orgs.length ? <FilterSelect param="org" label="Employer" allLabel="All employers" options={orgs} /> : null}
          </FilterBar>
        </div>
        <DataTable
          caption="Quotes"
          columns={columns}
          rows={result.items}
          getRowId={(q) => q.id}
          rowHref={(q) => quoteAdminPath(q.id)}
          rowLabel={(q) => `Open quote ${q.code}`}
          bordered={false}
          empty={
            <EmptyState
              title={filtered ? "No quotes match" : "No quotes yet"}
              description={filtered ? "Try other filters." : "Open a requirement and choose New quote, or start here with New quote."}
              size="sm"
              variant="plain"
            />
          }
          footer={<Pagination pathname={QUOTES_ADMIN_PATH} searchParams={sp} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="quotes" />}
        />
      </SectionCard>
      {config ? (
        <SectionCard id="standard-terms" title="Standard terms" description="Put on each new quote; staff can change them per quote. Plain words: never promise a visa, a job or a result, and never state a tax rate here.">
          <ActionForm
            action={saveStandardTermsAction}
            fields={[{ name: "terms", label: "Standard terms", kind: "textarea", rows: 8, optional: true, defaultValue: config.standardTerms, hint: `Up to ${QUOTE_LIMITS.standardTerms} characters.` }]}
            submitLabel="Save standard terms"
            submitVariant="outline"
          />
        </SectionCard>
      ) : null}
    </div>
  );
}

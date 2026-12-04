import { Download, Plus, Receipt } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { ActionDialog } from "@/components/admin/action-dialog";
import { CostForm } from "@/components/admin/requirement-costs/cost-form";
import { CountInvoiceForm } from "@/components/admin/requirement-costs/count-invoice-form";
import { Callout } from "@/components/shared/callout";
import { DateRangeFilter, FilterBar, FilterPendingRegion, FilterScope, FilterSelect, SearchInput } from "@/components/shared/filters";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { parsePage, sp, withParams, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan, type StaffContext } from "@/modules/identity/authz";
import { platformZone } from "@/modules/requirement-costs/access";
import { COST_CATEGORY_OPTIONS, PROFIT_VIEW_LABELS, PROFIT_VIEWS, type ProfitView } from "@/modules/requirement-costs/labels";
import type { ProfitRow } from "@/modules/requirement-costs/profit";
import {
  defaultCostCurrency,
  getEmployerProfitReport,
  getRequirementProfitReport,
  listCostLines,
  listCostRequirementOptions,
  listLinkableInvoiceOptions,
  PROFIT_REPORT_ROW_LIMIT,
} from "@/modules/requirement-costs/queries";
import { REQUIREMENT_COSTS_FEATURE, REQUIREMENT_COSTS_READ, REQUIREMENT_COSTS_WRITE } from "@/modules/requirement-costs/rules";
import { profitReportFiltersSchema, type ProfitReportFilters } from "@/modules/requirement-costs/schemas";
import { requireFeature } from "@/modules/settings/feature-gate";
import { currencyOptions } from "@/modules/taxonomy/queries";
import { todayInZone } from "@/modules/training/rules";

import { COMMERCIAL_CRUMB } from "../_lib/nav";
import { CostLinesTable } from "./_components/cost-lines-table";
import { EmployerProfitTable, PROFIT_BASE, RequirementProfitTable, TotalsTable } from "./_components/profit-tables";

export const metadata: Metadata = { title: "Costs and profit" };

/**
 * Writers (commercial.payments) add a cost or count an invoice for any requirement from here, because the Finance role
 * cannot open requirement pages and a requirement only appears in the report once it has a cost or a counted invoice.
 */
async function WriterActions({ staff }: { staff: StaffContext }) {
  const [requirementOptions, invoiceOptions, currencies, defaultCurrency] = await Promise.all([
    listCostRequirementOptions(staff),
    listLinkableInvoiceOptions(staff, null),
    currencyOptions(),
    defaultCostCurrency(null),
  ]);
  return (
    <>
      <ActionDialog
        title="Add a cost"
        size="lg"
        trigger={
          <Button>
            <Plus aria-hidden="true" />
            Add a cost
          </Button>
        }
      >
        <CostForm target={{ requirementOptions }} currencies={currencies} defaultCurrency={defaultCurrency} today={todayInZone(platformZone())} />
      </ActionDialog>
      <ActionDialog
        title="Count an invoice"
        description="Count an issued invoice towards a requirement's revenue. Credit notes against it count with it."
        trigger={
          <Button variant="outline">
            <Receipt aria-hidden="true" />
            Count an invoice
          </Button>
        }
      >
        {invoiceOptions.length ? (
          <CountInvoiceForm
            target={{ requirementOptions }}
            invoiceOptions={invoiceOptions}
            hint="Issued invoices to employers that no requirement counts yet. A requirement with an employer account takes only that employer's invoices; one from the public form takes the employer of the first invoice counted for it."
          />
        ) : (
          <p className="text-sm text-muted-foreground">No invoices to count. Issued invoices to employers appear here until a requirement counts them.</p>
        )}
      </ActionDialog>
    </>
  );
}

/** The chosen view: cost lines, or totals plus the profit rows by requirement or by employer. */
async function ReportView({ staff, filters, searchParams }: { staff: StaffContext; filters: ProfitReportFilters; searchParams: SearchParams }) {
  if (filters.view === "costs") {
    const result = await listCostLines(staff, filters, parsePage(searchParams, { defaultSize: 25 }));
    const filtered = Boolean(filters.from || filters.to || filters.org || filters.category || filters.q);
    return (
      <SectionCard title={PROFIT_VIEW_LABELS.costs} description="Every cost line, newest date paid first, for month-end bookkeeping." flush>
        <CostLinesTable result={result} searchParams={searchParams} filtered={filtered} />
      </SectionCard>
    );
  }
  if (filters.view === "employers") {
    const report = await getEmployerProfitReport(staff, filters);
    return (
      <ReportSections view="employers" totals={report.totals} truncated={report.truncated}>
        <EmployerProfitTable rows={report.rows} period={filters} canOpenOrganizations={staffCan(staff, "orgs.view")} />
      </ReportSections>
    );
  }
  const report = await getRequirementProfitReport(staff, filters);
  return (
    <ReportSections view="requirements" totals={report.totals} truncated={report.truncated}>
      <RequirementProfitTable rows={report.rows} canCount={staffCan(staff, REQUIREMENT_COSTS_WRITE)} />
    </ReportSections>
  );
}

function ReportSections({ view, totals, truncated, children }: { view: ProfitView; totals: ProfitRow[]; truncated: boolean; children: ReactNode }) {
  return (
    <>
      <SectionCard title="Totals by currency" description="Each currency on its own line: amounts in different currencies are never added together or converted." flush>
        <TotalsTable rows={totals} />
      </SectionCard>
      {truncated ? (
        <Callout tone="info" title={`Showing the first ${PROFIT_REPORT_ROW_LIMIT.toLocaleString("en-IN")} rows`}>
          Choose a shorter period or one employer to see the rest. The totals above cover everything; the CSV is cut the same way and says so on its last row.
        </Callout>
      ) : null}
      <SectionCard title={PROFIT_VIEW_LABELS[view]} flush>
        {children}
      </SectionCard>
    </>
  );
}

/**
 * /admin/commercial/profit — what each requirement and employer brought in before tax, what was spent on it and the
 * difference, per currency (commercial.reports; adding costs needs commercial.payments).
 */
export default async function ProfitPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const staff = await requireStaff(REQUIREMENT_COSTS_READ);
  await requireFeature(REQUIREMENT_COSTS_FEATURE);
  const params = await searchParams;
  const filters = profitReportFiltersSchema.parse({ view: sp(params, "view"), from: sp(params, "from"), to: sp(params, "to"), org: sp(params, "org"), category: sp(params, "category"), q: sp(params, "q") });
  const costsView = filters.view === "costs";
  const keep = { from: filters.from, to: filters.to, org: filters.org };
  const viewHref = (view: ProfitView) => withParams(PROFIT_BASE, undefined, { ...keep, view: view === "requirements" ? null : view });
  const exportHref = withParams(`${PROFIT_BASE}/export`, undefined, { ...keep, view: filters.view, category: costsView ? filters.category : null, q: costsView ? filters.q : null });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Costs and profit"
        description="What each requirement and employer brought in before tax, what you spent, and the difference. Every figure is per currency; currencies are never added together or converted."
        breadcrumbs={[COMMERCIAL_CRUMB, { label: "Costs and profit" }]}
        actions={[
          ...(staffCan(staff, REQUIREMENT_COSTS_WRITE) ? [<WriterActions key="write" staff={staff} />] : []),
          <Button key="csv" asChild variant="outline">
            <a href={exportHref} download>
              <Download aria-hidden="true" />
              Download CSV
            </a>
          </Button>,
        ]}
      />
      <LinkTabs label="Report views" items={PROFIT_VIEWS.map((view) => ({ href: viewHref(view), label: PROFIT_VIEW_LABELS[view] }))} activeHref={viewHref(filters.view)} />
      <FilterScope>
        <div className="space-y-3">
          <FilterBar paramKeys={costsView ? ["from", "to", "org", "category", "q"] : ["from", "to", "org"]} search={costsView ? <SearchInput label="Search paid to, requirement code or title" maxLength={100} /> : undefined}>
            <DateRangeFilter label="Period" emptyLabel="Any time" />
            {costsView ? <FilterSelect param="category" label="What for" allLabel="Everything" options={COST_CATEGORY_OPTIONS} /> : null}
          </FilterBar>
          {filters.org ? <p className="text-sm text-muted-foreground">Showing one employer. Reset filters to see all.</p> : null}
        </div>
        <FilterPendingRegion>
          <div className="space-y-6">
            <ReportView staff={staff} filters={filters} searchParams={params} />
          </div>
        </FilterPendingRegion>
      </FilterScope>
      <p className="text-xs text-muted-foreground">
        Invoices count on their issue date and costs on the date paid. Credit notes reduce the invoiced amount. Collected and Still to collect include tax.
        Costs are recorded as paid, so profit may be slightly understated when a cost includes tax you can claim back. Fees paid by workers are not part of
        this report, and quotations are not counted until they are invoiced.
      </p>
    </div>
  );
}

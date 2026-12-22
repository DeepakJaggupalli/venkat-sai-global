import type { Metadata } from "next";

import { PrintFilters } from "@/components/admin/print-centre/print-filters";
import { PrintSectionCard } from "@/components/admin/print-centre/print-sections";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterPendingRegion, FilterScope } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { formatDate } from "@/lib/format";
import { sp as pick, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { loadPrintCentre, printRangeDefaults, visibleSections } from "@/modules/print-centre/queries";
import { printSearchSchema, resolvePrintFilters } from "@/modules/print-centre/schemas";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { addDays } from "@/modules/training/rules";

export const metadata: Metadata = { title: "Print centre" };

const day = (value: string) => formatDate(value, { timeZone: "UTC" });

/**
 * /admin/print: one page to find every printable paper for a range of days (booking lists, day badges, candidate
 * packs, score sheets, attendance sheets, certificates, posters, letters and reports). Any staff member may open it;
 * each section has its own switch and each paper shows only while its own switches are on and the staff member holds
 * its permissions. The papers are made by their own pages and routes, which check everything again.
 */
export default async function PrintCentrePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff();
  await requireFeature("admin.print_centre");
  const [sp, on, defaults] = await Promise.all([searchParams, enabledFeatures(), printRangeDefaults()]);
  const search = printSearchSchema.parse({ section: pick(sp, "section"), from: pick(sp, "from"), to: pick(sp, "to"), q: pick(sp, "q"), kind: pick(sp, "kind") });
  const { filters, problem } = resolvePrintFilters(search, defaults);
  const data = await loadPrintCentre(ctx, on, filters, defaults.today);
  const offered = visibleSections(ctx, on, { section: null });
  const defaultLabel = `${day(addDays(defaults.today, -defaults.daysBack))} to ${day(addDays(defaults.today, defaults.daysAhead))}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Print centre"
        description="Find and print the papers for a day or a week: booking lists, badges, packs, score sheets, attendance sheets, certificates, posters and reports. Each paper opens in a new tab."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Print centre" }]}
      />
      <FilterScope>
        <PrintFilters sections={offered.map((s) => s.section.key)} showKind={offered.some((s) => s.section.key === "letters")} defaultLabel={defaultLabel} />
        <p className="mt-3 text-sm text-muted-foreground" aria-live="polite">
          Showing {day(filters.from)} to {day(filters.to)}
          {filters.q ? `, matching "${filters.q}"` : ""}.
        </p>
        {problem ? (
          <Callout tone="warning" title="Dates not used" className="mt-3">
            {problem}
          </Callout>
        ) : null}
        <FilterPendingRegion className="mt-6 space-y-6">
          {data.sections.length ? (
            data.sections.map((section) => <PrintSectionCard key={section.section.key} section={section} data={data} filters={filters} />)
          ) : (
            <EmptyState
              title="Nothing to print here"
              description="The print centre shows the papers your role may print while their switches are on. Ask a Super Admin if a paper you need is missing."
            />
          )}
        </FilterPendingRegion>
      </FilterScope>
    </div>
  );
}

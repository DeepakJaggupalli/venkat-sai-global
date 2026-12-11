import { PlaneLanding } from "lucide-react";
import type { Metadata } from "next";

import { ReturningRow } from "@/components/admin/returning-workers/returning-row";
import { whatsappManyAction } from "@/components/admin/whatsapp-batches/whatsapp-many";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterPendingRegion, FilterScope, FilterSelect, SearchInput } from "@/components/shared/filters";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import type { SearchParams } from "@/lib/http";
import { orderCountryOptions } from "@/modules/help-requests/rules";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { countReturningWorkers, listReturningWorkers, officeToday, remindDaysBefore } from "@/modules/returning-workers/queries";
import { CLOSED_LIST_LIMIT, OPEN_LIST_LIMIT, RETURN_TABS, RETURNING_PATH, TAB_LABELS, type ReturnTab } from "@/modules/returning-workers/rules";
import { returningFiltersSchema } from "@/modules/returning-workers/schemas";
import { requireFeature } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";

export const metadata: Metadata = { title: "Returning workers" };

const EMPTY: Record<ReturnTab, { title: string; description: string }> = {
  available: {
    title: "Nobody is waiting for a new job",
    description: "Workers we placed appear here when they tell us in the People Portal that they are back, or when you record it on their CV page after a call.",
  },
  coming: {
    title: "No contract end dates recorded",
    description: "When a worker abroad tells us when their contract ends, or you record it on the CV page, they appear here, soonest first. We never estimate a date.",
  },
  closed: { title: "Nothing closed yet", description: "Closed records stay here for a year with what happened, then they are deleted." },
};

function tabHref(tab: ReturnTab, q: string | undefined, country: string | undefined): string {
  const params = new URLSearchParams({ tab });
  if (q) params.set("q", q);
  if (country) params.set("country", country);
  return `${RETURNING_PATH}?${params.toString()}`;
}

/**
 * Returning workers: people we placed abroad who are back and looking for work (Available), still abroad with a
 * recorded contract end (Coming back), and closed records. Each row has the worker's history from our own records.
 * A new job is always a new application (Send your CV); close the row as Redeployed with that CV.
 */
export default async function ReturningWorkersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.returning_workers");
  const ctx = await requireStaff("candidates.manage");
  const raw = await searchParams;
  const filters = returningFiltersSchema.parse({ tab: raw.tab, q: raw.q, country: raw.country });
  const [counts, items, countries, remindDays] = await Promise.all([countReturningWorkers(ctx), listReturningWorkers(ctx, filters), countryOptions(), remindDaysBefore()]);
  const countryChoices = orderCountryOptions(countries);
  const canContact = staffCan(ctx, "candidates.view_contact");
  const today = officeToday();
  const filtered = Boolean(filters.q || filters.country);
  const limit = filters.tab === "closed" ? CLOSED_LIST_LIMIT : OPEN_LIST_LIMIT;
  const tabCounts: Record<ReturnTab, number> = { available: counts.available, coming: counts.coming, closed: counts.closed };
  const whatsappMany = filters.tab === "available" ? await whatsappManyAction(ctx, { kind: "returning", country: filters.country }, "WhatsApp available workers") : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Returning workers"
        description={`Workers we placed abroad who are back and looking for work, or coming back. WhatsApp them (the number is logged), record what they say, and close the record as Redeployed with their new application. ${
          remindDays ? `Workers with an account and the team are reminded ${remindDays} days before a recorded contract end (Settings, Recruitment).` : "Contract-end reminders are off (Settings, Recruitment)."
        }`}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Returning workers" }]}
        actions={whatsappMany}
      />
      <LinkTabs
        label="Returning workers"
        activeHref={tabHref(filters.tab, filters.q, filters.country)}
        items={RETURN_TABS.map((tab) => ({ href: tabHref(tab, filters.q, filters.country), label: TAB_LABELS[tab], count: tabCounts[tab] }))}
      />
      {filters.tab === "coming" && counts.endingSoon ? (
        <p className="text-sm text-muted-foreground" data-testid="returning-ending-soon">
          {counts.endingSoon} {counts.endingSoon === 1 ? "contract ends" : "contracts end"} in the next {remindDays || 45} days.
        </p>
      ) : null}
      <FilterScope>
        <div className="space-y-4">
          <FilterBar label="Filter returning workers" paramKeys={["q", "country"]} search={<SearchInput label="Search returning workers" placeholder="Name, CV reference, trade or mobile" maxLength={80} />}>
            <FilterSelect param="country" label="Wanted country" allLabel="Any wanted country" options={countryChoices} />
          </FilterBar>
          <FilterPendingRegion>
            {items.length ? (
              <>
                <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="returning-list">
                  {items.map((item) => (
                    <ReturningRow key={item.id} item={item} canContact={canContact} countries={countryChoices} today={today} />
                  ))}
                </ul>
                {items.length >= limit ? <p className="text-sm text-muted-foreground">Showing the first {limit}. Search or filter to see others.</p> : null}
              </>
            ) : (
              <EmptyState
                icon={<PlaneLanding />}
                title={filtered ? "No returning workers match" : EMPTY[filters.tab].title}
                description={filtered ? "Try another name, reference or country." : EMPTY[filters.tab].description}
              />
            )}
          </FilterPendingRegion>
        </div>
      </FilterScope>
    </div>
  );
}

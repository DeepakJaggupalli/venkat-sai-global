import type { Metadata } from "next";
import { SearchX } from "lucide-react";

import { StaffSearchGroupCard } from "@/components/admin/staff-search/search-results";
import { filterNavSections } from "@/components/layout/nav-utils";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Label } from "@/components/ui/label";
import { NAVIGATION } from "@/config/navigation";
import { sp as pick, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { availableSources, loadSearchLimits, searchStaff } from "@/modules/staff-search/queries";
import { STAFF_SEARCH_Q_MAX, staffSearchPageSchema } from "@/modules/staff-search/schemas";
import { matchPages, SOURCE_META, STAFF_SEARCH_PATH } from "@/modules/staff-search/sources";

export const metadata: Metadata = { title: "Search" };

/**
 * /admin/search?q=: one search over CVs, People Portal candidates, organisations, requirements, test and training dates
 * with their bookings, staff tasks and Command Centre pages. A plain form (works without JavaScript); every group
 * shows only while its switch is on and the staff member may open its list. Results never show contact details.
 */
export default async function StaffSearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff();
  await requireFeature("admin.global_search");
  const [sp, on, limits, sources] = await Promise.all([searchParams, enabledFeatures(), loadSearchLimits(), availableSources(ctx)]);
  const { q } = staffSearchPageSchema.parse({ q: pick(sp, "q") });
  const tooShort = q !== undefined && q.length < limits.minChars;
  const searched = q !== undefined && !tooShort ? q : null;

  const records = searched ? await searchStaff(ctx, searched, { perGroup: limits.perGroup }) : [];
  const pages =
    searched && sources.includes("pages") ? matchPages(filterNavSections(NAVIGATION.admin, [...ctx.permissions], [...on]), searched, limits.perGroup) : null;
  const groups = [...records, ...(pages && pages.hits.length ? [pages] : [])];
  const count = groups.reduce((n, g) => n + g.hits.length, 0);
  const paletteOn = on.has("admin.command_palette");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Search"
        description="Find a CV, candidate, employer, requirement, test date, booking, task or page from one box. You only see what your role may open."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Search" }]}
      />

      <form role="search" method="get" action={STAFF_SEARCH_PATH} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1 space-y-1.5">
          <Label htmlFor="staff-search-q">Search for</Label>
          <Input
            id="staff-search-q"
            name="q"
            type="search"
            defaultValue={q ?? ""}
            minLength={limits.minChars}
            maxLength={STAFF_SEARCH_Q_MAX}
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Name, reference, phone digits or page"
            aria-describedby="staff-search-help"
            className="h-11 bg-card"
          />
        </div>
        <Button type="submit" className="min-h-11">
          Search
        </Button>
      </form>
      <p id="staff-search-help" className="text-sm text-muted-foreground">
        Type at least {limits.minChars} letters or digits.
        {paletteOn ? (
          <>
            {" "}
            From any Command Centre page, press <Kbd>Ctrl</Kbd> <Kbd>K</Kbd> (<Kbd>Cmd</Kbd> <Kbd>K</Kbd> on a Mac) to search without leaving it.
          </>
        ) : null}
      </p>

      {searched ? (
        <p role="status" aria-live="polite" className="text-sm font-medium text-foreground">
          {count ? `${count} ${count === 1 ? "result" : "results"} for "${searched}".` : `No results for "${searched}".`}
        </p>
      ) : null}

      {!sources.length ? (
        <EmptyState
          title="Nothing to search"
          description="Your role cannot open any of the lists this search covers, or their switches are off. Ask a Super Admin if you need one."
        />
      ) : tooShort ? (
        <EmptyState title={`Type at least ${limits.minChars} letters or digits`} description="Short words match too many records. Add a few more characters and search again." />
      ) : !searched ? (
        <section aria-labelledby="staff-search-what" className="rounded-xl border border-border bg-card p-4 sm:p-5">
          <h2 id="staff-search-what" className="font-heading text-base font-semibold text-navy">
            What you can search
          </h2>
          <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            {sources.map((s) => (
              <li key={s}>
                <span className="font-medium text-foreground">{SOURCE_META[s].label}:</span> <span className="text-muted-foreground">{SOURCE_META[s].matches}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : groups.length ? (
        <div className="grid gap-6 xl:grid-cols-2">
          {groups.map((g) => (
            <StaffSearchGroupCard key={g.source} group={g} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<SearchX />}
          title="No matching records"
          description="Check the spelling, try a reference (for example a CV or requirement code) or the last 6 or more digits of a phone number."
        />
      )}
    </div>
  );
}

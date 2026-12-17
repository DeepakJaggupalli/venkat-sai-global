import { Link2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { AgendaList } from "@/components/admin/office-calendar/agenda-list";
import { CalendarToolbar } from "@/components/admin/office-calendar/calendar-toolbar";
import { CalendarTypeFilter } from "@/components/admin/office-calendar/calendar-type-filter";
import { MonthGrid } from "@/components/admin/office-calendar/month-grid";
import { StillOpenCallout } from "@/components/admin/office-calendar/still-open-callout";
import { WeekColumns } from "@/components/admin/office-calendar/week-columns";
import { Callout } from "@/components/shared/callout";
import { FilterPendingRegion, FilterScope } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { sp, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { getCalendarPage } from "@/modules/office-calendar/queries";
import { CALENDAR_LINK_PATH, CALENDAR_TYPE_LABELS, groupByDay, typeListWords } from "@/modules/office-calendar/rules";
import { calendarParamsSchema } from "@/modules/office-calendar/schemas";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Office calendar" };

function sentence(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Office calendar: every dated item the staff member may open (interviews, test and training days, travel,
 * requirement dates, contract ends, passport expiries, help requests, follow-ups and tasks, events), built on each
 * request from the lists that own the dates. Read-only: an item opens its own page, where the work is done.
 */
export default async function OfficeCalendarPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.office_calendar");
  const ctx = await requireStaff();
  const raw = await searchParams;
  const params = calendarParamsSchema.parse({ view: sp(raw, "view"), date: sp(raw, "date"), types: sp(raw, "types") });
  const [data, on] = await Promise.all([getCalendarPage(ctx, params), enabledFeatures()]);
  const feedOn = on.has("ops.office_calendar_feed");
  const itemsByDay = groupByDay(data.items);
  const options = data.visibleTypes.map((t) => ({ value: t, label: CALENDAR_TYPE_LABELS[t] }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Office calendar"
        description="Dates from every list you can open, in one place. Press an item to open it."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Office calendar" }]}
        actions={feedOn ? [{ label: "Calendar link", href: CALENDAR_LINK_PATH, icon: <Link2 />, variant: "outline" }] : undefined}
      />
      <StillOpenCallout stillOpen={data.stillOpen} on={on} />
      <CalendarToolbar view={data.view} title={data.title} prevHref={data.prevHref} nextHref={data.nextHref} todayHref={data.todayHref} viewHrefs={data.viewHrefs} />
      <FilterScope>
        <div className="space-y-4">
          <CalendarTypeFilter key={data.selectedTypes.join(",")} options={options} selected={data.selectedTypes} allSelected={data.allSelected} />
          {data.failed.length ? (
            <Callout tone="danger" title="Some dates are missing">
              {sentence(typeListWords(data.failed))} could not be loaded. Try again; tell the owner if it keeps happening.
            </Callout>
          ) : null}
          {data.truncated.length ? (
            <Callout tone="warning" title="Not every date is shown">
              Some dates for {typeListWords(data.truncated)} are left out because there are too many. Choose fewer kinds or a shorter view.
            </Callout>
          ) : null}
          <FilterPendingRegion>
            {data.view === "month" ? (
              <MonthGrid weeks={data.weeks ?? []} itemsByDay={itemsByDay} month={data.anchor.slice(0, 7)} today={data.today} zone={data.zone} types={data.typesParam} />
            ) : data.view === "week" ? (
              <WeekColumns from={data.from} itemsByDay={itemsByDay} today={data.today} zone={data.zone} types={data.typesParam} />
            ) : (
              <AgendaList itemsByDay={itemsByDay} today={data.today} zone={data.zone} />
            )}
          </FilterPendingRegion>
        </div>
      </FilterScope>
      <p className="text-sm text-muted-foreground">
        Times are in {data.zone} (change your time zone in{" "}
        <Link href="/account/security" className="font-medium text-foreground underline underline-offset-2">
          Account security
        </Link>
        ).
      </p>
    </div>
  );
}

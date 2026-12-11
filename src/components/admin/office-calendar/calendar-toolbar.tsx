import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { LinkTabs } from "@/components/shared/link-tabs";
import { Button } from "@/components/ui/button";
import { CALENDAR_VIEWS, VIEW_LABELS } from "@/modules/office-calendar/rules";
import type { CalendarView } from "@/modules/office-calendar/types";

const STEP_WORDS: Record<CalendarView, string> = { month: "month", week: "week", agenda: "30 days" };

type Props = {
  view: CalendarView;
  title: string;
  prevHref: string;
  nextHref: string;
  todayHref: string;
  viewHrefs: Record<CalendarView, string>;
};

/** Previous, Today and Next, the range title and the Month, Week and Agenda tabs (each keeps the date and the kinds). */
export function CalendarToolbar({ view, title, prevHref, nextHref, todayHref, viewHrefs }: Props) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="icon-sm">
          <Link href={prevHref} aria-label={`Previous ${STEP_WORDS[view]}`} data-testid="calendar-prev">
            <ChevronLeft aria-hidden="true" />
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href={todayHref} data-testid="calendar-today">
            Today
          </Link>
        </Button>
        <Button asChild variant="outline" size="icon-sm">
          <Link href={nextHref} aria-label={`Next ${STEP_WORDS[view]}`} data-testid="calendar-next">
            <ChevronRight aria-hidden="true" />
          </Link>
        </Button>
        <h2 id="calendar-range-title" className="ml-1 font-heading text-lg font-semibold">
          {title}
        </h2>
      </div>
      <LinkTabs label="Calendar views" activeHref={viewHrefs[view]} items={CALENDAR_VIEWS.map((v) => ({ href: viewHrefs[v], label: VIEW_LABELS[v] }))} />
    </div>
  );
}

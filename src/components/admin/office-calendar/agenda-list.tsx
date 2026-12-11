import { CalendarRange } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { dayHeading } from "@/modules/office-calendar/rules";
import type { CalendarItem } from "@/modules/office-calendar/types";

import { CalendarItemLink } from "./calendar-item-link";

type Props = {
  itemsByDay: ReadonlyMap<string, CalendarItem[]>;
  today: string;
  zone: string;
};

/** The 30 days as a list: only days that have items, each with a heading and a time column. */
export function AgendaList({ itemsByDay, today, zone }: Props) {
  if (!itemsByDay.size) {
    return <EmptyState icon={<CalendarRange />} title="Nothing in these 30 days" description="Try other kinds of dates or move to the next 30 days." />;
  }
  return (
    <div className="space-y-4" data-testid="calendar-agenda">
      {[...itemsByDay].map(([day, items]) => {
        const headingId = `calendar-agenda-${day}`;
        return (
          <section key={day} aria-labelledby={headingId} data-date={day} data-testid={`calendar-day-${day}`} className="rounded-xl border border-border bg-card">
            <h3 id={headingId} className="border-b border-border px-3 py-2 font-heading text-sm font-semibold">
              {dayHeading(day)}
              {day === today ? <span className="ml-2 text-xs font-medium text-teal-strong">Today</span> : null}
            </h3>
            <ul className="divide-y divide-border">
              {items.map((item) => (
                <li key={item.key}>
                  <CalendarItemLink item={item} zone={zone} today={today} variant="row" />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

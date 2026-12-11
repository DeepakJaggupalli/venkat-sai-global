import Link from "next/link";

import { cn } from "@/lib/utils";
import { addDays } from "@/modules/analytics/range";
import { calendarHref, dayHeading } from "@/modules/office-calendar/rules";
import type { CalendarItem, CalendarType } from "@/modules/office-calendar/types";

import { CalendarItemLink } from "./calendar-item-link";

type Props = {
  /** Monday of the week. */
  from: string;
  itemsByDay: ReadonlyMap<string, CalendarItem[]>;
  today: string;
  zone: string;
  types: readonly CalendarType[] | null;
};

/** Monday to Sunday side by side (stacked on small screens), every item of each day with no cap. */
export function WeekColumns({ from, itemsByDay, today, zone, types }: Props) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  return (
    <div className="grid gap-2 md:grid-cols-7" data-testid="calendar-week">
      {days.map((day) => {
        const items = itemsByDay.get(day) ?? [];
        const headingId = `calendar-day-heading-${day}`;
        const isToday = day === today;
        return (
          <section
            key={day}
            aria-labelledby={headingId}
            data-date={day}
            data-testid={`calendar-day-${day}`}
            className={cn("min-w-0 rounded-xl border bg-card p-2", isToday ? "border-teal-strong" : "border-border")}
          >
            <h3 id={headingId} className="mb-1.5 font-heading text-sm font-semibold">
              <Link
                href={calendarHref({ view: "agenda", date: day, types, today })}
                aria-current={isToday ? "date" : undefined}
                className="rounded underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {dayHeading(day, false)}
              </Link>
            </h3>
            {items.length ? (
              <ul className="space-y-1">
                {items.map((item) => (
                  <li key={item.key}>
                    <CalendarItemLink item={item} zone={zone} today={today} variant="stack" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-1 text-sm text-muted-foreground">Nothing</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

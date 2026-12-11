import Link from "next/link";

import { cn } from "@/lib/utils";
import { calendarHref, cellItems, dayAndMonth, dayOfMonth, datesWord, rangeTitle, WEEKDAY_HEADINGS } from "@/modules/office-calendar/rules";
import type { CalendarItem, CalendarType } from "@/modules/office-calendar/types";

import { CalendarItemLink } from "./calendar-item-link";

type Props = {
  weeks: string[][];
  itemsByDay: ReadonlyMap<string, CalendarItem[]>;
  /** "YYYY-MM" of the month shown. */
  month: string;
  today: string;
  zone: string;
  /** Kinds kept in the links (null = all). */
  types: readonly CalendarType[] | null;
};

/**
 * Monday-first month table. Each day number and "+N more" link opens the agenda for that day; a cell shows the first
 * few items. Days outside the month are muted and still work. Sizes are classes only (no inline styles).
 */
export function MonthGrid({ weeks, itemsByDay, month, today, zone, types }: Props) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full min-w-[56rem] table-fixed border-collapse" data-testid="calendar-month">
        <caption className="sr-only">{rangeTitle("month", { from: `${month}-01`, to: `${month}-01`, month })}</caption>
        <thead>
          <tr>
            {WEEKDAY_HEADINGS.map((d) => (
              <th key={d.full} scope="col" abbr={d.full} className="border-b border-border px-2 py-2 text-left text-xs font-semibold text-muted-foreground">
                {d.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                const items = itemsByDay.get(day) ?? [];
                const { shown, more } = cellItems(items);
                const inMonth = day.startsWith(month);
                const isToday = day === today;
                const agendaHref = calendarHref({ view: "agenda", date: day, types, today });
                return (
                  <td
                    key={day}
                    data-date={day}
                    data-testid={`calendar-day-${day}`}
                    data-outside={inMonth ? undefined : "true"}
                    className={cn("h-28 border border-border p-1 align-top", inMonth ? "bg-card" : "bg-surface-subtle text-muted-foreground")}
                  >
                    <Link
                      href={agendaHref}
                      aria-label={`${dayAndMonth(day)}, ${datesWord(items.length)}`}
                      aria-current={isToday ? "date" : undefined}
                      className={cn(
                        "inline-flex size-7 items-center justify-center rounded-full text-sm tabular-nums hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        isToday && "font-semibold ring-2 ring-teal-strong",
                      )}
                    >
                      {dayOfMonth(day)}
                    </Link>
                    {shown.length ? (
                      <ul className="mt-0.5 space-y-0.5">
                        {shown.map((item) => (
                          <li key={item.key}>
                            <CalendarItemLink item={item} zone={zone} today={today} variant="cell" />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {more ? (
                      <Link href={agendaHref} className="mt-0.5 inline-block rounded px-1 text-xs font-medium text-teal-strong underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                        +{more} more<span className="sr-only"> on {dayAndMonth(day)}</span>
                      </Link>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

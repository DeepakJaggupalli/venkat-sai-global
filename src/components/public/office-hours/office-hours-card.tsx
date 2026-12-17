import { CalendarClock } from "lucide-react";

import type { OfficeWeeklyHoursSetting } from "@/config/settings";
import { cn } from "@/lib/utils";
import { formatDayMonth, formatOfficeTime, WEEKDAY_LABELS, WEEKDAYS, weekdayOf, type OfficeDayException } from "@/modules/office-hours/rules";

import { officeZoneLabel } from "./open-now-badge";

function hoursText(hours: { open: string; close: string } | null | undefined): string {
  return hours && hours.open < hours.close ? `${formatOfficeTime(hours.open)} to ${formatOfficeTime(hours.close)}` : "Closed";
}

/**
 * The office week on the contact page (site.office_hours), today marked, then the coming closed days and special
 * hours (office.holidays_ahead_days) with their name and note. English like the rest of /contact.
 */
export function OfficeHoursCard({
  weekly,
  today,
  listed,
  zone,
  className,
}: {
  weekly: OfficeWeeklyHoursSetting;
  today: string;
  listed: readonly OfficeDayException[];
  zone: string;
  className?: string;
}) {
  const todayWeekday = weekdayOf(today);
  return (
    <section aria-labelledby="office-hours-title" className={cn("card-surface rounded-3xl p-6", className)} data-testid="office-hours-card">
      <h2 id="office-hours-title" className="flex items-center gap-2 font-heading text-lg font-bold tracking-tight text-foreground">
        <CalendarClock className="size-5 text-teal-strong" aria-hidden="true" />
        Office hours
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{officeZoneLabel(zone)}</p>
      <ul className="mt-4 divide-y divide-border text-sm">
        {WEEKDAYS.map((d) => {
          const isToday = d === todayWeekday;
          return (
            <li
              key={d}
              aria-current={isToday ? "date" : undefined}
              className={cn("flex flex-wrap justify-between gap-x-4 gap-y-1 py-2", isToday && "-mx-2 rounded-lg bg-surface-subtle px-2 font-semibold")}
            >
              <span className="text-foreground">
                {WEEKDAY_LABELS[d]}
                {isToday ? <span className="font-normal text-muted-foreground"> (today)</span> : null}
              </span>
              <span className="text-foreground">{hoursText(weekly[d])}</span>
            </li>
          );
        })}
      </ul>

      {listed.length ? (
        <div className="mt-6">
          <h3 className="text-sm font-semibold text-foreground">Closed days and special hours</h3>
          <ul className="mt-2 space-y-3 text-sm" data-testid="office-hours-exceptions">
            {listed.map((item) => (
              <li key={item.day}>
                <p className="font-medium text-foreground">
                  {WEEKDAY_LABELS[weekdayOf(item.day)]} {formatDayMonth(item.day)}
                  {item.day === today ? " (today)" : ""}: {item.name}
                </p>
                <p className="text-foreground">{item.kind === "closed" ? "Closed all day" : `Open ${hoursText(item.opensAt && item.closesAt ? { open: item.opensAt, close: item.closesAt } : null)}`}</p>
                {item.note ? <p className="text-muted-foreground">{item.note}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

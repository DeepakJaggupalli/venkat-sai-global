import Link from "next/link";

import { StatusBadge } from "@/components/shared/status-badge";
import { TONE_STYLES } from "@/components/shared/tones";
import { cn } from "@/lib/utils";
import { CALENDAR_TYPE_ITEM_LABELS, isPastDay, timeLabel } from "@/modules/office-calendar/rules";
import type { CalendarItem } from "@/modules/office-calendar/types";

import { TYPE_ICONS, TYPE_TONES } from "./type-style";

type Props = {
  item: CalendarItem;
  zone: string;
  today: string;
  /**
   * "cell": one truncated line in a month cell (the full text stays in the DOM for screen readers);
   * "stack": time, title and detail on their own lines (week columns);
   * "row": a time column beside the title and detail (agenda).
   */
  variant?: "cell" | "stack" | "row";
};

/**
 * One calendar item as a link to the page where it is worked. Its kind is said in words (screen readers) and shown with
 * an icon and a coloured stripe, never by colour alone. Past days are muted (still AA). An item the viewer cannot open
 * (`linked` false, e.g. office holidays without settings.view) is the same block without a link.
 */
export function CalendarItemLink({ item, zone, today, variant = "stack" }: Props) {
  const Icon = TYPE_ICONS[item.type];
  const tone = TONE_STYLES[TYPE_TONES[item.type]];
  const time = timeLabel(item, zone);
  const past = isPastDay(item.date, today);
  const cell = variant === "cell";
  const linked = item.linked !== false;
  const className = cn(
    "group flex min-w-0 items-start gap-1.5 rounded-md px-1 py-0.5 text-sm",
    linked && "transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
    variant === "row" && "gap-3 px-2 py-2",
    past ? "text-muted-foreground" : "text-foreground",
  );
  const body = (
    <>
      <span aria-hidden="true" className={cn("w-1 shrink-0 self-stretch rounded-full", tone.dot)} />
      <Icon aria-hidden="true" className={cn("mt-0.5 size-3.5 shrink-0", tone.text)} />
      {variant === "row" ? <span className="w-28 shrink-0 text-xs leading-5 tabular-nums sm:w-40">{time}</span> : null}
      <span className={cn("min-w-0 flex-1", cell && "truncate")}>
        <span className="sr-only">{CALENDAR_TYPE_ITEM_LABELS[item.type]}: </span>
        {cell ? (
          <>
            {item.allDay ? <span className="sr-only">All day, </span> : <span className="mr-1 text-xs tabular-nums">{time}</span>}
            <span className="font-medium">{item.title}</span>
            {item.status ? <span> · {item.status.label}</span> : null}
          </>
        ) : (
          <>
            {variant === "stack" ? <span className="block text-xs tabular-nums">{time}</span> : null}
            <span className="block font-medium break-words">{item.title}</span>
            {item.detail ? <span className="block text-xs break-words text-muted-foreground">{item.detail}</span> : null}
            {item.status && variant === "stack" ? (
              <StatusBadge tone={item.status.tone} size="sm" className="mt-1">
                {item.status.label}
              </StatusBadge>
            ) : null}
          </>
        )}
      </span>
      {item.status && variant === "row" ? (
        <StatusBadge tone={item.status.tone} size="sm" className="mt-0.5">
          {item.status.label}
        </StatusBadge>
      ) : null}
    </>
  );
  const data = { "data-testid": "calendar-item", "data-source": item.source, "data-type": item.type };
  return linked ? (
    <Link href={item.href} className={className} {...data}>
      {body}
    </Link>
  ) : (
    <div className={className} {...data}>
      {body}
    </div>
  );
}

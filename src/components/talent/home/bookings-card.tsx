import { CalendarCheck, CalendarPlus } from "lucide-react";
import Link from "next/link";

import { EmptyState, SectionCard, type DashboardAction } from "@/components/dashboard";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Tone } from "@/components/shared/tones";

export type HomeBookingItem = {
  id: string;
  /** "Trade test: Welding 6G". */
  title: string;
  /** Date and venue time, already formatted. */
  when: string;
  place: string;
  /** The booking page (null while online booking is switched off: the row is plain text). */
  href: string | null;
  status: { label: string; tone: Tone };
  /** "Add to calendar" for an upcoming booking (null: past, or switched off). */
  calendar: { label: string; href: string } | null;
};

export type BookingsCardProps = {
  title: string;
  items: readonly HomeBookingItem[];
  viewAll?: { label: string; href: string };
  empty: { title: string; description: string; action?: DashboardAction };
  className?: string;
};

/**
 * People Portal home: the worker's trade test, training and interview-day bookings (upcoming first), each with its
 * date, place and status in words, and an "Add to calendar" link for the upcoming ones. `#my-tests` is linked from
 * other People Portal pages.
 */
export function BookingsCard({ title, items, viewAll, empty, className }: BookingsCardProps) {
  return (
    <SectionCard id="my-tests" title={title} icon={CalendarCheck} action={viewAll} className={className ? `scroll-mt-24 ${className}` : "scroll-mt-24"}>
      {items.length ? (
        <ul className="divide-y divide-border" data-testid="talent-home-bookings">
          {items.map((item) => (
            <li key={item.id} className="py-2 first:pt-0 last:pb-0">
              {item.href ? (
                <Link
                  href={item.href}
                  className="-mx-2 flex min-h-14 items-center justify-between gap-3 rounded-xl px-2 py-2 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <BookingRow item={item} />
                </Link>
              ) : (
                <div className="-mx-2 flex min-h-14 items-center justify-between gap-3 px-2 py-2">
                  <BookingRow item={item} />
                </div>
              )}
              {item.calendar ? (
                <a
                  href={item.calendar.href}
                  className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-white px-4 text-sm font-semibold text-foreground hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <CalendarPlus aria-hidden="true" className="size-4 shrink-0" />
                  {item.calendar.label}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState size="sm" icon={CalendarCheck} title={empty.title} description={empty.description} action={empty.action} />
      )}
    </SectionCard>
  );
}

function BookingRow({ item }: { item: HomeBookingItem }) {
  return (
    <>
      <span className="min-w-0 space-y-0.5">
        <span className="block text-base font-semibold break-words text-foreground">{item.title}</span>
        <span className="block text-sm break-words text-muted-foreground">
          {item.when} · {item.place}
        </span>
      </span>
      <StatusBadge tone={item.status.tone} size="sm" className="shrink-0">
        {item.status.label}
      </StatusBadge>
    </>
  );
}

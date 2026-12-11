"use client";

import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";
import type { TicketModel } from "@/modules/walkin-queue/rules";

import { fillLabel, type TicketLabels } from "./labels";

/** After an error the page asks again less often. */
const BACKOFF_MS = 30_000;

function statusText(ticket: TicketModel, labels: TicketLabels, locale: string): string {
  switch (ticket.status) {
    case "waiting":
      if (ticket.closed) return labels.closed;
      if (ticket.peopleAhead === 0) return labels.next;
      return fillLabel(new Intl.PluralRules(locale).select(ticket.peopleAhead) === "one" ? labels.aheadOne : labels.aheadOther, { count: ticket.peopleAhead });
    case "called":
      return fillLabel(labels.called, { counter: ticket.counter ?? "" });
    case "served":
      return labels.served;
    case "no_show":
      return labels.noShow;
    case "skipped":
      return labels.skipped;
    case "not_seen":
      return labels.notSeen;
    case "cancelled":
      return labels.cancelled;
  }
}

/**
 * The person's own token: the number, how many people are before them and, when called, the counter to go to. Polls
 * the ticket route while the page is visible (slower after errors) and stops when the ticket has ended.
 */
export function TicketStatus({ apiPath, initial, labels, locale, pollMs }: { apiPath: string; initial: TicketModel; labels: TicketLabels; locale: string; pollMs: number }) {
  const [ticket, setTicket] = useState(initial);
  const [offline, setOffline] = useState(false);
  const [ended, setEnded] = useState(false);
  const live = !ended && !ticket.closed && (ticket.status === "waiting" || ticket.status === "called");

  useEffect(() => {
    if (!live) return;
    let timer: number | undefined;
    let cancelled = false;
    const controller = new AbortController();
    const tick = async () => {
      let delay = pollMs;
      if (document.visibilityState === "visible") {
        try {
          const response = await fetch(apiPath, { cache: "no-store", signal: controller.signal });
          if (response.status === 404) {
            if (!cancelled) setEnded(true);
            return;
          }
          if (!response.ok) throw new Error(`status ${response.status}`);
          const next = (await response.json()) as TicketModel;
          if (cancelled) return;
          setTicket(next);
          setOffline(false);
        } catch {
          if (cancelled) return;
          setOffline(true);
          delay = BACKOFF_MS;
        }
      }
      if (!cancelled) timer = window.setTimeout(tick, delay);
    };
    timer = window.setTimeout(tick, pollMs);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [apiPath, pollMs, live]);

  const called = ticket.status === "called" && !ticket.closed;
  return (
    <section className={cn("space-y-4 rounded-3xl border-4 bg-white p-6 text-center", called ? "border-teal" : "border-border")} data-testid="ticket" data-status={ticket.status}>
      <p className="text-sm font-semibold text-muted-foreground">{labels.number}</p>
      <p className="font-heading text-8xl leading-none font-extrabold text-foreground tabular-nums" data-testid="ticket-number">
        {ticket.number}
      </p>
      <p aria-live="polite" className={cn("text-xl font-semibold", called ? "text-teal-strong" : "text-foreground")} data-testid="ticket-status">
        {ended ? labels.closed : statusText(ticket, labels, locale)}
      </p>
      {live ? <p className="text-sm text-muted-foreground">{labels.keepOpen}</p> : null}
      {offline && live ? (
        <p className="rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning-strong" role="status">
          {labels.offline}
        </p>
      ) : null}
    </section>
  );
}

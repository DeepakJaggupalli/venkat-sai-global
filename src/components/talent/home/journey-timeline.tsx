import { Check, MessageSquareQuote, Route } from "lucide-react";

import { PillLink, SectionCard, type DashboardAction } from "@/components/dashboard";
import { cn } from "@/lib/utils";

export type JourneyTimelineProps = {
  title: string;
  description: string;
  /** The steps in order, already translated. */
  steps: readonly { key: string; label: string }[];
  /** Index of the step the worker is at (-1: not started yet). */
  index: number;
  /** Visible "You are here" badge and spoken state words. */
  stateLabels: { done: string; now: string; later: string };
  /** One line above the steps ("You are here: Visa", or how to start). */
  summary: string;
  /** On hold / not suitable wording of the latest CV (existing People Portal text). */
  sideNote?: string | null;
  /** Latest CV: reference, requirement and last update, already formatted. */
  cv?: { reference: string; forTitle: string | null; updated: string } | null;
  /** Message our team wrote for the worker (never internal notes). */
  note?: { label: string; text: string } | null;
  actions?: readonly DashboardAction[];
  className?: string;
};

/**
 * People Portal home: the worker's journey from applying to working abroad as an ordered list with
 * aria-current="step". Vertical on phones, one row of eight at desktop width. Each step says its state in words
 * (a check for done, "You are here" for now, spoken "not yet" for later), so colour is never the only signal.
 */
export function JourneyTimeline({ title, description, steps, index, stateLabels, summary, sideNote, cv, note, actions = [], className }: JourneyTimelineProps) {
  const last = steps.length - 1;
  return (
    <SectionCard title={title} description={description} icon={Route} className={className}>
      <div data-testid="talent-journey" className="space-y-5">
        <p className="text-base font-semibold text-foreground">{summary}</p>
        <ol aria-label={title} className="lg:grid lg:grid-cols-8 lg:gap-2">
          {steps.map((step, i) => {
            const done = i < index;
            const current = i === index;
            return (
              <li
                key={step.key}
                aria-current={current ? "step" : undefined}
                className="relative flex items-start gap-4 pb-5 last:pb-0 lg:flex-col lg:items-center lg:gap-2.5 lg:pb-0 lg:text-center"
              >
                {i < last ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute top-10 bottom-0 left-5 w-0.5 -translate-x-1/2 lg:top-5 lg:bottom-auto lg:left-1/2 lg:h-0.5 lg:w-full lg:translate-x-0",
                      done ? "bg-accent-fill" : "bg-border",
                    )}
                  />
                ) : null}
                <span
                  aria-hidden="true"
                  className={cn(
                    "relative z-[1] flex size-10 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold tabular-nums",
                    done && "border-accent-fill bg-accent-fill text-white",
                    current && "border-foreground bg-foreground text-white ring-4 ring-accent-soft",
                    !done && !current && "border-border bg-white text-muted-foreground",
                  )}
                >
                  {done ? <Check className="size-5" strokeWidth={3} /> : i + 1}
                </span>
                <span className="flex min-h-10 min-w-0 flex-wrap items-center gap-2 lg:min-h-0 lg:flex-col lg:gap-1.5">
                  <span className={cn("text-base leading-snug break-words lg:text-sm", current ? "font-bold text-foreground" : done ? "font-medium text-foreground" : "text-muted-foreground")}>
                    {step.label}
                  </span>
                  {current ? (
                    <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent-text">{stateLabels.now}</span>
                  ) : (
                    <span className="sr-only">{done ? stateLabels.done : stateLabels.later}</span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>

        {sideNote ? <p className="rounded-xl bg-surface-subtle px-4 py-3 text-base text-pretty text-foreground">{sideNote}</p> : null}

        {cv ? (
          <p className="text-sm text-muted-foreground">
            <span className="font-mono">{cv.reference}</span>
            {cv.forTitle ? <> · {cv.forTitle}</> : null} · {cv.updated}
          </p>
        ) : null}

        {note ? (
          <figure className="flex gap-3 rounded-xl border border-accent-fill/30 bg-accent-soft/50 px-4 py-3">
            <MessageSquareQuote aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-accent-text" />
            <div className="min-w-0">
              <figcaption className="text-xs font-semibold tracking-wide text-accent-text uppercase">{note.label}</figcaption>
              <blockquote className="mt-0.5 text-base text-pretty break-words text-foreground">{note.text}</blockquote>
            </div>
          </figure>
        ) : null}

        {actions.length ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {actions.map((action, i) => (
              <PillLink key={action.href} action={{ ...action, variant: action.variant ?? (i === 0 ? "primary" : "secondary") }} className="w-full sm:w-auto" arrow={i === 0} />
            ))}
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}

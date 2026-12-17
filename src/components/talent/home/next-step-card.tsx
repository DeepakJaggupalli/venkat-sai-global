import { ArrowRight, CalendarPlus, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export type NextStepCardProps = {
  /** "Your next step". */
  label: string;
  title: string;
  body: string;
  icon: LucideIcon;
  action: { label: string; href: string };
  /** Fact rows ("When", "Where"); empty values are left out. */
  facts?: readonly { label: string; value: string | null | undefined }[];
  /** "Today" badge text, when the step happens today. */
  todayLabel?: string | null;
  calendar?: { label: string; href: string } | null;
  /** Help and travel problems: a red edge so the card reads as urgent (the words say so too). */
  urgent?: boolean;
  className?: string;
};

/**
 * People Portal home: the one most important next action, in plain words with one big button (56px tall, full width
 * on phones). Server component; all text arrives translated. The "Add to calendar" link downloads a calendar file.
 * Kept out of analytics: it can say a worker asked for help or has a salary or contract problem.
 */
export function NextStepCard({ label, title, body, icon: Icon, action, facts = [], todayLabel, calendar, urgent = false, className }: NextStepCardProps) {
  const rows = facts.filter((f): f is { label: string; value: string } => Boolean(f.value));
  return (
    <section
      aria-labelledby="next-step-title"
      data-testid="talent-next-step"
      data-analytics-ignore
      className={cn(
        "relative overflow-hidden rounded-[28px] border bg-white p-5 shadow-card sm:p-8",
        urgent ? "border-danger-strong/30" : "border-border",
        className,
      )}
    >
      <span aria-hidden="true" className={cn("absolute top-0 left-6 h-1 w-12 rounded-b-full sm:left-8", urgent ? "bg-danger-strong" : "bg-accent-fill")} />
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
        <div className="min-w-0 space-y-3">
          <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold tracking-[0.08em] text-accent-text uppercase">
            <span>{label}</span>
            {todayLabel ? <span className="rounded-full bg-foreground px-2.5 py-0.5 text-xs tracking-normal text-white normal-case">{todayLabel}</span> : null}
          </p>
          <div className="flex items-start gap-4">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-12 shrink-0 items-center justify-center rounded-2xl [&_svg]:size-6",
                urgent ? "bg-danger-soft text-danger-strong" : "bg-accent-soft text-accent-text",
              )}
            >
              <Icon />
            </span>
            <div className="min-w-0 space-y-2">
              <h2 id="next-step-title" className="font-display text-2xl leading-tight font-extrabold tracking-[-0.02em] text-balance text-foreground sm:text-[32px]">
                {title}
              </h2>
              <p className="max-w-[60ch] text-base leading-relaxed text-pretty text-muted-foreground">{body}</p>
            </div>
          </div>
          {rows.length ? (
            <dl className="divide-y divide-border border-y border-border sm:ml-16">
              {rows.map((row) => (
                <div key={row.label} className="flex flex-wrap gap-x-4 gap-y-0.5 py-2.5 text-base">
                  <dt className="w-24 shrink-0 text-muted-foreground">{row.label}</dt>
                  <dd className="min-w-0 font-semibold break-words text-foreground">{row.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-col gap-3 sm:flex-row lg:flex-col lg:items-stretch">
          <Link
            href={action.href}
            className="group/pill inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-foreground px-8 text-center text-base font-semibold text-white transition-colors duration-150 hover:bg-navy-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none sm:w-auto"
          >
            <span>{action.label}</span>
            <ArrowRight aria-hidden="true" className="size-5 shrink-0 transition-transform duration-150 group-hover/pill:translate-x-0.5 motion-reduce:transition-none" />
          </Link>
          {calendar ? (
            <a
              href={calendar.href}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-border bg-white px-6 text-center text-[15px] font-semibold text-foreground transition-colors duration-150 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none sm:w-auto"
            >
              <CalendarPlus aria-hidden="true" className="size-4 shrink-0" />
              {calendar.label}
            </a>
          ) : null}
        </div>
      </div>
    </section>
  );
}

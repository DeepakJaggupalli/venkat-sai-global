import { ArrowRight, ArrowUpRight, Check } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import type { JourneyStepsLabels, JourneyStepView } from "@/modules/how-it-works/types";

type Props = {
  steps: readonly JourneyStepView[];
  /** full: every step with its text, "what to keep ready" and related pages; compact: title and one line. */
  variant: "full" | "compact";
  /** Compact only: `rail` turns into a horizontal row from lg (homepage); `stack` stays vertical (narrow cards). */
  layout?: "rail" | "stack";
  labels: JourneyStepsLabels;
  /** Heading level of each step title (the page decides, so headings stay in order). */
  headingLevel?: "h2" | "h3";
  className?: string;
};

/**
 * The seven-step journey as one ordered list. The step number is text ("Step 1"), icons are decorative and the
 * connecting line is drawn only for sighted readers; nothing moves beyond the page's existing reveal (which respects
 * reduced motion). Links arrive already filtered by their switches.
 */
export function JourneySteps({ steps, variant, layout = "rail", labels, headingLevel: Heading = "h3", className }: Props) {
  if (variant === "full") {
    return (
      <ol className={cn("relative", className)} data-testid="journey-steps-full">
        {steps.map((step, i) => (
          <li key={step.key} id={`step-${step.key}`} className="relative grid scroll-mt-28 grid-cols-[3rem_minmax(0,1fr)] gap-x-4 pb-8 last:pb-0 sm:gap-x-6" data-reveal={String(Math.min(i + 1, 4))}>
            {i < steps.length - 1 ? <span aria-hidden="true" className="absolute top-12 bottom-0 start-6 w-px bg-border" /> : null}
            <StepIcon step={step} size="lg" />
            <div className="min-w-0 rounded-3xl border border-border bg-white p-5 sm:p-6">
              <p className="text-sm font-semibold text-teal-strong">{step.label}</p>
              <Heading className="mt-1 font-heading text-xl font-bold tracking-tight text-foreground sm:text-2xl">{step.title}</Heading>
              <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">{step.text}</p>
              <div className="mt-5 grid gap-6 md:grid-cols-2">
                {step.ready.length ? (
                  <div>
                    <p className="text-sm font-semibold text-foreground">{labels.ready}</p>
                    <ul className="mt-2 space-y-2">
                      {step.ready.map((line) => (
                        <li key={line} className="flex items-start gap-2 text-[15px] text-foreground">
                          <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-teal-strong" strokeWidth={3} />
                          {line}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {step.links.length ? (
                  <div>
                    <p className="text-sm font-semibold text-foreground">{labels.related}</p>
                    <ul className="mt-2 space-y-1">
                      {step.links.map((link) => (
                        <li key={link.id}>
                          <StepLink link={link} externalLabel={labels.external} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ol>
    );
  }

  const rail = layout === "rail";
  return (
    <ol className={cn("relative grid gap-y-6", rail && "lg:grid-cols-7 lg:gap-x-4", className)} data-testid="journey-steps-compact">
      {steps.map((step, i) => (
        <li key={step.key} className={cn("relative grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-4", rail && "lg:grid-cols-1 lg:gap-y-3")} data-reveal={String(Math.min(i + 1, 4))}>
          {i < steps.length - 1 ? (
            <span aria-hidden="true" className={cn("absolute -bottom-6 top-10 start-5 w-px bg-border", rail && "lg:top-5 lg:bottom-auto lg:start-12 lg:-end-4 lg:h-px lg:w-auto")} />
          ) : null}
          <StepIcon step={step} size="sm" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-teal-strong">{step.label}</p>
            <Heading className="font-heading text-base font-bold tracking-tight text-foreground">{step.title}</Heading>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.short}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function StepIcon({ step, size }: { step: JourneyStepView; size: "sm" | "lg" }) {
  const Icon = step.icon;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative flex items-center justify-center rounded-full border border-border bg-white text-teal-strong",
        size === "lg" ? "size-12 [&_svg]:size-5" : "size-10 [&_svg]:size-[18px]",
      )}
    >
      <Icon />
    </span>
  );
}

function StepLink({ link, externalLabel }: { link: JourneyStepView["links"][number]; externalLabel: string }) {
  const className = "inline-flex min-h-11 items-center gap-1.5 rounded-sm text-[15px] font-semibold text-teal-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2";
  if (link.external) {
    return (
      <a href={link.href} target="_blank" rel="noopener noreferrer" className={className}>
        {link.label}
        <ArrowUpRight aria-hidden="true" className="size-4" />
        <span className="sr-only"> {externalLabel}</span>
      </a>
    );
  }
  return (
    <Link href={link.href} className={className}>
      {link.label}
      <ArrowRight aria-hidden="true" className="size-4" />
    </Link>
  );
}

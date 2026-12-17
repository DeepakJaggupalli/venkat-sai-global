import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * An Employer Portal content section without a card: a hairline rule with a short ink tick (the spec-sheet rule of
 * DESIGN.md), the heading, one line of description, an optional action on the right, then the content.
 */
export function LookSection({
  id,
  title,
  description,
  action,
  headingLevel: Heading = "h2",
  children,
  className,
}: {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  headingLevel?: "h2" | "h3";
  children: ReactNode;
  className?: string;
}) {
  const headingId = `${id}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className={cn("space-y-4", className)}>
      <div aria-hidden="true" className="relative h-px bg-border">
        <span className="absolute top-0 left-0 h-0.5 w-10 bg-foreground" />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <Heading id={headingId} className="font-heading text-lg font-semibold tracking-tight text-foreground">
            {title}
          </Heading>
          {description ? <p className="max-w-prose text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {action ? <div className="flex shrink-0 flex-wrap gap-2">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

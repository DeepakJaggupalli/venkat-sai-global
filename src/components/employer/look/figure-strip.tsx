import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type FigureItem = {
  key: string;
  label: string;
  /** A real count, a preformatted string (money always with its currency) or null ("—"). */
  value: ReactNode;
  hint?: ReactNode;
  href?: string | null;
  /** Marks work waiting for the employer. Pass it only while the value is above zero. */
  attention?: boolean;
};

const shown = (value: ReactNode) => (value === null || value === undefined || value === "" ? "—" : value);

/**
 * Employer Portal figures as ruled cells between two hairlines (spec-sheet look from DESIGN.md): label, a large
 * tabular figure and a short hint. Calm and dense; a linked cell opens the list behind its number. Cells wrap two to
 * a row on phones and share one row on wide screens.
 */
export function FigureStrip({ items, label, className }: { items: FigureItem[]; label: string; className?: string }) {
  if (!items.length) return null;
  return (
    // Each cell draws its own top and left hairline; the frame clips the outer ones.
    <div className={cn("overflow-hidden border-y border-border", className)}>
      <ul aria-label={label} className="-mt-px -ml-px flex w-[calc(100%+1px)] flex-wrap">
        {items.map((item) => {
          const body = (
            <>
              <span className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {item.attention ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-teal" /> : null}
                {item.label}
              </span>
              <span className="mt-2 block font-heading text-2xl font-bold tracking-tight text-foreground tabular-nums sm:text-3xl">{shown(item.value)}</span>
              {item.hint ? <span className="mt-1 block text-xs text-muted-foreground">{item.hint}</span> : null}
              {item.attention ? <span className="sr-only"> (needs your action)</span> : null}
            </>
          );
          return (
            // Six or more figures sit four to a row on wide screens (no lone stretched cell on a second row).
            <li key={item.key} className={cn("min-w-0 flex-1 basis-40 border-t border-l border-border", items.length > 5 && "lg:flex-[0_0_25%]")}>
              {item.href ? (
                <Link
                  href={item.href}
                  className="block h-full px-4 py-4 transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-5"
                >
                  {body}
                </Link>
              ) : (
                <div className="h-full px-4 py-4 sm:px-5">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

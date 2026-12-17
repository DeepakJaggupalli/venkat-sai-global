import Link from "next/link";

import { cn } from "@/lib/utils";

import type { TodayQuickAction } from "./config";

/**
 * One row of the everyday starting points (add CVs, book a test date, new task, new requirement, WhatsApp batch),
 * already filtered by permission and switch (todayQuickActions). White pills with 44px targets. Server component.
 */
export function TodayQuickActions({ actions }: { actions: readonly TodayQuickAction[] }) {
  if (actions.length === 0) return null;
  return (
    <section aria-labelledby="dash-today-actions" data-testid="today-quick-actions" className="space-y-3">
      <h2 id="dash-today-actions" className="font-heading text-foreground text-lg font-bold">
        Quick actions
      </h2>
      <ul className="flex flex-wrap gap-2">
        {actions.map(({ key, label, href, icon: Icon }) => (
          <li key={key}>
            <Link
              href={href}
              className={cn(
                "border-border text-foreground inline-flex min-h-11 items-center gap-2 rounded-full border bg-white px-4 text-sm font-semibold",
                "hover:border-foreground/30 hover:bg-surface-subtle transition-colors duration-150 motion-reduce:transition-none",
                "focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2",
              )}
            >
              <Icon aria-hidden="true" className="text-accent-text size-4" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

import Link from "next/link";

import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { TeamLoadRow } from "@/modules/operations/queries";

/** Link to the Team view filtered to one person (or every task when `userId` is null). */
export function teamViewHref(userId: string | null): string {
  return userId ? `/admin/tasks?view=team&assignee=${userId}` : "/admin/tasks?view=team";
}

/**
 * Workload strip of the Team view (tasks.team): open and overdue tasks per person, most overdue first. Each person
 * links to their tasks. Unassigned open tasks are one row without a link (the list below shows them all).
 */
export function TeamLoad({ rows, selectedId }: { rows: TeamLoadRow[]; selectedId?: string }) {
  return (
    <SectionCard
      title="Workload"
      description="Open tasks per person. Choose a person to see only their tasks."
      action={selectedId ? { label: "Show everyone", href: teamViewHref(null), variant: "ghost" } : undefined}
    >
      {rows.length ? (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" data-testid="team-load">
          {rows.map((r) => {
            const name = r.userId ? (r.name ?? "Former staff member") : "Not assigned";
            const body = (
              <>
                <span className="block truncate font-medium">
                  {name}
                  {r.userId && !r.active ? <span className="text-muted-foreground"> (inactive)</span> : null}
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
                  {r.open} open
                  {r.overdue ? (
                    <StatusBadge tone="danger" size="sm">
                      {r.overdue} overdue
                    </StatusBadge>
                  ) : null}
                </span>
              </>
            );
            return (
              <li key={r.userId ?? "unassigned"}>
                {r.userId ? (
                  <Link
                    href={teamViewHref(r.userId)}
                    aria-current={selectedId === r.userId ? "true" : undefined}
                    className="block rounded-lg border border-border p-3 hover:bg-surface-subtle aria-[current=true]:border-teal aria-[current=true]:bg-teal-soft"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="rounded-lg border border-dashed border-border p-3">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Nobody has open tasks at the moment.</p>
      )}
    </SectionCard>
  );
}

import Link from "next/link";

import { Callout } from "@/components/shared/callout";
import type { FeatureKey } from "@/config/features";
import type { StillOpen } from "@/modules/office-calendar/types";

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * "Still open from earlier": open help requests, the viewer's overdue tasks and overdue lead follow-ups, each with a
 * link to its list and only with its permission (a null count) and its page's switch (`on` = enabledFeatures()).
 * Nothing shows while every count is 0.
 */
export function StillOpenCallout({ stillOpen, on }: { stillOpen: StillOpen; on: ReadonlySet<FeatureKey> }) {
  const links = [
    stillOpen.helpRequests && on.has("ops.help_requests") ? { href: "/admin/help-requests", label: plural(stillOpen.helpRequests, "help request", "help requests") } : null,
    stillOpen.overdueTasks && on.has("ops.staff_tasks") ? { href: "/admin/tasks?view=overdue", label: plural(stillOpen.overdueTasks, "overdue task", "overdue tasks") } : null,
    stillOpen.overdueFollowUps ? { href: "/admin/leads?due=1", label: plural(stillOpen.overdueFollowUps, "overdue follow-up", "overdue follow-ups") } : null,
  ].filter((link) => link !== null);
  if (!links.length) return null;
  return (
    <div data-testid="calendar-still-open">
      <Callout tone="warning" title="Still open from earlier">
        <ul className="flex flex-wrap gap-x-5 gap-y-1">
          {links.map((link) => (
            <li key={link.href}>
              <Link href={link.href}>{link.label}</Link>
            </li>
          ))}
        </ul>
      </Callout>
    </div>
  );
}

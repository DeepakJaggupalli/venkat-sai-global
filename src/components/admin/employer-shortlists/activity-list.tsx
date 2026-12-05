import { EmptyState } from "@/components/shared/empty-state";
import { RelativeTime } from "@/components/shared/relative-time";
import { ACTIVITY_LIMIT, EVENT_KIND_LABELS } from "@/modules/employer-shortlists/constants";
import type { ShortlistActivity } from "@/modules/employer-shortlists/queries";

/**
 * What happened on the employer's side, newest first: opens (counted once per network address every 30 minutes, so
 * approximate), PDF downloads and answers. No IP address or browser is stored or shown.
 */
export function ActivityList({ activity }: { activity: ShortlistActivity[] }) {
  if (!activity.length) return <EmptyState size="sm" title="Nothing yet" description="Opens, PDF downloads and answers appear here once the employer uses the link." />;
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-border text-sm" data-testid="shortlist-activity">
        {activity.map((a) => (
          <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
            <span className="text-foreground">
              {EVENT_KIND_LABELS[a.kind]}
              {a.number !== null ? <span className="text-muted-foreground"> · Candidate {a.number}</span> : null}
            </span>
            <RelativeTime value={a.at} className="text-xs text-muted-foreground" />
          </li>
        ))}
      </ul>
      {activity.length >= ACTIVITY_LIMIT ? <p className="text-xs text-muted-foreground">The latest {ACTIVITY_LIMIT} are shown.</p> : null}
    </div>
  );
}

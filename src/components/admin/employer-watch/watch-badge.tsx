import { StatusBadge } from "@/components/shared/status-badge";
import type { EmployerWatchLevel } from "@/db/schema/employer-watch";
import { WATCH_LEVEL_LABELS, WATCH_LEVEL_TONE } from "@/modules/employer-watch/constants";

/** "Watch" / "Do not send" badge for employer and requirement rows (staff only); nothing when not on the list. */
export function WatchBadge({ level }: { level: EmployerWatchLevel | null | undefined }) {
  if (!level) return null;
  return (
    <StatusBadge size="sm" tone={WATCH_LEVEL_TONE[level]} srPrefix="Employer watch list:">
      {WATCH_LEVEL_LABELS[level]}
    </StatusBadge>
  );
}

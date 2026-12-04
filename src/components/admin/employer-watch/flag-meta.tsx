import Link from "next/link";

import { DateText } from "@/components/shared/date-text";
import { RelativeTime } from "@/components/shared/relative-time";
import { WATCH_SOURCE_LABELS } from "@/modules/employer-watch/constants";
import type { WatchFlagRow } from "@/modules/employer-watch/queries";

/** "Worker's check-in · CV VSG-CV-1 · added by Ravi on 4 Dec 2026 (2 days ago)": the CV opens only with candidates.view. */
export function FlagMeta({ flag, canOpenCv }: { flag: WatchFlagRow; canOpenCv: boolean }) {
  const cvLabel = flag.cv ? (flag.cv.name ? `${flag.cv.name} (${flag.cv.code})` : `CV ${flag.cv.code}`) : null;
  return (
    <p className="text-xs text-muted-foreground">
      {WATCH_SOURCE_LABELS[flag.source]}
      {flag.cv && cvLabel ? (
        <>
          {" · "}
          {canOpenCv ? (
            <Link href={`/admin/cv-submissions/${flag.cv.id}`} className="underline underline-offset-4">
              {cvLabel}
            </Link>
          ) : (
            cvLabel
          )}
        </>
      ) : null}
      {" · added by "}
      {flag.flaggedByName ?? "a former team member"} on <DateText value={flag.createdAt} /> (<RelativeTime value={flag.createdAt} />)
    </p>
  );
}

/** "Cleared by Sita on 5 Dec 2026: the employer paid the arrears." */
export function ClearedMeta({ flag }: { flag: WatchFlagRow }) {
  if (!flag.clearedAt) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Cleared by {flag.clearedByName ?? "a former team member"} on <DateText value={flag.clearedAt} />
      {flag.clearReason ? `: ${flag.clearReason}` : null}
    </p>
  );
}

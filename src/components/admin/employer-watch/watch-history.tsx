import Link from "next/link";

import { WATCH_REASON_LABELS } from "@/modules/employer-watch/constants";
import type { WatchFlagRow, WatchWorker } from "@/modules/employer-watch/queries";

import { ClearedMeta, FlagMeta } from "./flag-meta";
import { WatchBadge } from "./watch-badge";

const SUMMARY = "cursor-pointer text-sm font-medium text-foreground";

/** Cleared flags (kept as history) and the workers already with the employer, both folded away on the card. */
export function WatchHistory({ cleared, workers, canOpenCv }: { cleared: WatchFlagRow[]; workers: WatchWorker[]; canOpenCv: boolean }) {
  return (
    <div className="mt-4 space-y-3 border-t border-border pt-4">
      <details data-testid="watch-history">
        <summary className={SUMMARY}>History ({cleared.length})</summary>
        {cleared.length ? (
          <ul className="mt-3 space-y-3">
            {cleared.map((f) => (
              <li key={f.id} className="space-y-1 rounded-lg border border-border p-3">
                <p className="flex flex-wrap items-center gap-2">
                  <WatchBadge level={f.level} />
                  <span className="text-sm font-medium text-foreground">{WATCH_REASON_LABELS[f.reason]}</span>
                </p>
                <p className="text-sm whitespace-pre-line text-foreground">{f.details}</p>
                <FlagMeta flag={f} canOpenCv={canOpenCv} />
                <ClearedMeta flag={f} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">No cleared flags.</p>
        )}
      </details>
      <details data-testid="watch-workers">
        <summary className={SUMMARY}>Workers with this employer ({workers.length})</summary>
        {workers.length ? (
          <ul className="mt-3 space-y-2">
            {workers.map((w) => (
              <li key={w.key} className="text-sm">
                <Link href={w.href} className="font-medium underline underline-offset-4">
                  {w.label}
                </Link>
                <span className="block text-xs text-muted-foreground">{w.detail}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">No CVs supplied to this employer (Selected to Departed) and no running placements that you can see.</p>
        )}
      </details>
    </div>
  );
}

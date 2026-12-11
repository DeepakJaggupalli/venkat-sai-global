import { CheckCircle2, CircleDashed, Eye, OctagonAlert, type LucideIcon } from "lucide-react";

import { StatusBadge } from "@/components/shared/status-badge";
import { SIGNAL_LABELS, SIGNAL_TONE, type ScorecardSignal } from "@/modules/employer-scorecard/constants";

const ICONS = { concern: OctagonAlert, watch: Eye, good: CheckCircle2, no_history: CircleDashed } as const satisfies Record<ScorecardSignal, LucideIcon>;

/**
 * "Signal: Concern" badge (the prefix is for screen readers). An icon and the word name the signal, so colour is never
 * the only cue and the signal "Watch" is not mistaken for the watch-list level (WatchBadge).
 */
export function SignalBadge({ signal, size = "md" }: { signal: ScorecardSignal; size?: "sm" | "md" }) {
  const Icon = ICONS[signal];
  return (
    <StatusBadge tone={SIGNAL_TONE[signal]} icon={<Icon />} srPrefix="Signal:" size={size}>
      {SIGNAL_LABELS[signal]}
    </StatusBadge>
  );
}

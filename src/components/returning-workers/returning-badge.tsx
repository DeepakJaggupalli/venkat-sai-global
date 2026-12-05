import { StatusBadge } from "@/components/shared/status-badge";
import type { ReturningFlag } from "@/modules/returning-workers/rules";

export type { ReturningFlag };

/**
 * "Back · available now" / "Abroad · contract ends …" on a matched CV (client-safe: also rendered inside the client
 * match list). The text carries the meaning; the tone (success for available, neutral for abroad) only supports it.
 */
export function ReturningBadge({ flag, className }: { flag: ReturningFlag; className?: string }) {
  return (
    <StatusBadge size="sm" tone={flag.status === "available" ? "success" : "neutral"} srPrefix="Returning worker:" className={className}>
      <span data-testid="returning-badge">{flag.label}</span>
    </StatusBadge>
  );
}

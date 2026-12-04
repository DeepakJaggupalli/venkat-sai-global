import Link from "next/link";

import { StatusBadge } from "@/components/shared/status-badge";
import { contractBadge, CONTRACT_PROBLEMS_PATH, type ContractSummary } from "@/modules/contract-checks/rules";

/** The worker's contract answer on a check-in row; an open problem links to the Contract problems queue. */
export function ContractBadge({ summary }: { summary: ContractSummary | undefined }) {
  const badge = contractBadge(summary);
  if (!badge) return null;
  const pill = (
    <StatusBadge size="sm" tone={badge.tone}>
      {badge.label}
    </StatusBadge>
  );
  return badge.open ? (
    <Link href={CONTRACT_PROBLEMS_PATH} className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" data-testid="contract-badge">
      {pill}
    </Link>
  ) : (
    <span data-testid="contract-badge">{pill}</span>
  );
}

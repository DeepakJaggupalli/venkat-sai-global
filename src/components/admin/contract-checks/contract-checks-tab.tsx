import { CONTRACT_PROBLEMS_PATH } from "@/modules/contract-checks/rules";
import { contractChecksOn, countOpenContractChecks } from "@/modules/contract-checks/service";
import type { StaffContext } from "@/modules/identity/authz";

/**
 * "Contract problems" card in the Worker check-ins tab bar (same look as the status cards). Shown while the question
 * is switched on, or while items are still open after it was switched off.
 */
export async function ContractChecksTab({ ctx }: { ctx: StaffContext }) {
  const [on, open] = await Promise.all([contractChecksOn(), countOpenContractChecks(ctx).catch(() => null)]);
  if (!on && !open) return null;
  return (
    <li data-testid="contract-checks-tab">
      <a
        href={CONTRACT_PROBLEMS_PATH}
        className="flex min-w-32 flex-col rounded-xl border border-border bg-card px-4 py-3 shadow-xs transition-colors hover:border-teal/40"
      >
        <span className="text-xs font-medium text-muted-foreground">Contract problems</span>
        <span className="font-heading text-xl font-semibold text-foreground">{open ?? "-"}</span>
      </a>
    </li>
  );
}

import type { StaffContext } from "@/modules/identity/authz";
import { countSalaryChecks, salaryChecksOn } from "@/modules/salary-checks/queries";
import { SALARY_CHECKS_PATH } from "@/modules/salary-checks/rules";

/**
 * "Salary checks" card in the Worker check-ins tab bar (same look as the status cards), showing the open problems.
 * Shown while the checks are switched on, or while problems are still open after they were switched off.
 */
export async function SalaryChecksTab({ ctx }: { ctx: StaffContext }) {
  const [on, counts] = await Promise.all([salaryChecksOn(), countSalaryChecks(ctx).catch(() => null)]);
  if (!on && !counts?.open) return null;
  return (
    <li data-testid="salary-checks-tab">
      <a href={SALARY_CHECKS_PATH} className="flex min-w-32 flex-col rounded-xl border border-border bg-card px-4 py-3 shadow-xs transition-colors hover:border-teal/40">
        <span className="text-xs font-medium text-muted-foreground">Salary checks</span>
        <span className="font-heading text-xl font-semibold text-foreground">{counts?.open ?? "-"}</span>
        <span className="sr-only">open salary problems</span>
      </a>
    </li>
  );
}

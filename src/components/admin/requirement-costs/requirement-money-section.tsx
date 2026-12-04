import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getRequirementMoney } from "@/modules/requirement-costs/queries";
import { REQUIREMENT_COSTS_FEATURE, REQUIREMENT_COSTS_READ } from "@/modules/requirement-costs/rules";
import { featureOn } from "@/modules/settings/feature-gate";

import { RequirementMoneyCards } from "./requirement-money-cards";

/**
 * Profit and Costs cards on /admin/requirements/[id]. Renders nothing unless the viewer can see revenue reports
 * (commercial.reports) and the "Costs and profit per requirement" switch is on.
 */
export async function RequirementMoneySection({ ctx, requirementId }: { ctx: StaffContext; requirementId: string }) {
  if (!staffCan(ctx, REQUIREMENT_COSTS_READ)) return null;
  if (!(await featureOn(REQUIREMENT_COSTS_FEATURE))) return null;
  const money = await getRequirementMoney(ctx, requirementId);
  if (!money) return null;
  return <RequirementMoneyCards ctx={ctx} money={money} />;
}

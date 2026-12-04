import { env } from "@/lib/env";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { platformZone } from "@/modules/requirement-costs/access";
import { defaultCostCurrency, listLinkableInvoiceOptions } from "@/modules/requirement-costs/queries";
import { REQUIREMENT_COSTS_WRITE } from "@/modules/requirement-costs/rules";
import type { RequirementMoney } from "@/modules/requirement-costs/types";
import { currencyOptions } from "@/modules/taxonomy/queries";
import { todayInZone } from "@/modules/training/rules";

import { CostsCard } from "./costs-card";
import { ProfitCard } from "./profit-card";

/**
 * The Profit and Costs cards of one requirement, shared by the requirement page and the finance page so the two
 * cannot drift apart. Write-side data (pickers, currencies) is loaded only for staff with commercial.payments.
 */
export async function RequirementMoneyCards({ ctx, money }: { ctx: StaffContext; money: RequirementMoney }) {
  const canWrite = staffCan(ctx, REQUIREMENT_COSTS_WRITE);
  const [currencies, invoiceOptions, defaultCurrency] = canWrite
    ? await Promise.all([currencyOptions(), listLinkableInvoiceOptions(ctx, money.invoiceOrganizationId), defaultCostCurrency(money.requirement.id)])
    : [[], null, ""];
  const write = canWrite ? { currencies, defaultCurrency, today: todayInZone(platformZone()) } : null;
  return (
    <div className="space-y-6">
      <ProfitCard money={money} invoiceOptions={invoiceOptions} canOpenInvoices={staffCan(ctx, "commercial.view")} timeZone={ctx.user.timezone ?? env().DEFAULT_TIMEZONE} />
      <CostsCard money={money} write={write} />
    </div>
  );
}

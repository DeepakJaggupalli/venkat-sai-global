/**
 * Zod schemas for cost forms, invoice counting and the profit report filters (client-safe: no server imports).
 *
 * The cost amount stays a decimal STRING here; the service converts it to minor units with the currency's decimals
 * (rules.ts → parseCostAmount), rejecting extra decimals instead of rounding.
 */
import { z } from "zod";

import { f, isCalendarDay } from "@/lib/validation";
import { decimalAmount } from "@/modules/commercial/schemas";

import { COST_CATEGORY_VALUES, PROFIT_VIEWS } from "./labels";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const requirementCostFormSchema = z.object({
  id: f.optionalUuid(),
  requirementId: z.uuid({ error: "Choose the requirement" }),
  category: f.enumOf(COST_CATEGORY_VALUES, "Choose what the money was for"),
  amount: decimalAmount("Amount"),
  currency: f.currencyCode(),
  /** Kept as 'YYYY-MM-DD' for the date column. */
  spentOn: z.string({ error: "Enter the date paid" }).trim().regex(ISO_DAY, "Enter a valid date").refine(isCalendarDay, "Enter a valid date"),
  paidTo: f.text({ max: 120, label: "Paid to" }),
  note: z.preprocess(blankToUndefined, f.optionalText(500)),
  receiptFileId: z.preprocess(blankToUndefined, f.optionalUuid()),
});
export type RequirementCostFormInput = z.output<typeof requirementCostFormSchema>;

export const requirementCostRemoveSchema = z.object({ id: f.uuid(), requirementId: f.uuid() });
export type RequirementCostRemoveInput = z.output<typeof requirementCostRemoveSchema>;

export const requirementInvoiceLinkSchema = z.object({ requirementId: f.uuid(), invoiceId: z.uuid({ error: "Choose an invoice" }) });
export type RequirementInvoiceLinkInput = z.output<typeof requirementInvoiceLinkSchema>;

const optionalDay = z.string().trim().regex(ISO_DAY).refine(isCalendarDay).optional().catch(undefined);

/** Search params of /admin/commercial/profit and its CSV export; anything invalid is dropped, never an error. */
export const profitReportFiltersSchema = z
  .object({
    view: z.enum(PROFIT_VIEWS).catch("requirements"),
    from: optionalDay,
    to: optionalDay,
    org: z.uuid().optional().catch(undefined),
    category: z.enum(COST_CATEGORY_VALUES).optional().catch(undefined),
    q: z.string().trim().min(1).max(100).optional().catch(undefined),
  })
  .transform((v) => (v.from && v.to && v.from > v.to ? { ...v, from: v.to, to: v.from } : v));
export type ProfitReportFilters = z.output<typeof profitReportFiltersSchema>;

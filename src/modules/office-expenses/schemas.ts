/**
 * Zod schemas of the office expense book (client-safe: no server imports).
 *
 * One form schema for both kinds; the kind rules mirror the database CHECK (office_expenses_kind_fields_chk): an
 * expense needs what for, how paid and paid to; cash put into petty cash has none of them. The amount stays a decimal
 * STRING here; the service converts it to exact minor units with the currency's decimals (no rounding).
 */
import { z } from "zod";

import { OFFICE_EXPENSE_KINDS, OFFICE_EXPENSE_NOTE_MAX, OFFICE_EXPENSE_PAID_TO_MAX } from "@/db/schema/office-expenses";
import { f, isCalendarDay } from "@/lib/validation";
import { decimalAmount } from "@/modules/commercial/schemas";

import { OFFICE_EXPENSE_CATEGORY_VALUES, OFFICE_EXPENSE_METHOD_VALUES } from "./labels";
import { isMonth } from "./rules";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const officeExpenseFormSchema = z
  .object({
    id: z.preprocess(blankToUndefined, f.optionalUuid()),
    kind: f.enumOf(OFFICE_EXPENSE_KINDS),
    category: z.preprocess(blankToUndefined, f.enumOf(OFFICE_EXPENSE_CATEGORY_VALUES, "Choose what the money was for").optional()),
    method: z.preprocess(blankToUndefined, f.enumOf(OFFICE_EXPENSE_METHOD_VALUES, "Choose how it was paid").optional()),
    amount: decimalAmount("Amount"),
    currency: f.currencyCode(),
    /** Kept as 'YYYY-MM-DD' for the date column. */
    spentOn: z.string({ error: "Enter the date" }).trim().regex(ISO_DAY, "Enter a valid date").refine(isCalendarDay, "Enter a valid date"),
    paidTo: z.preprocess(blankToUndefined, f.optionalText(OFFICE_EXPENSE_PAID_TO_MAX)),
    note: z.preprocess(blankToUndefined, f.optionalText(OFFICE_EXPENSE_NOTE_MAX)),
    receiptFileId: z.preprocess(blankToUndefined, f.optionalUuid()),
  })
  .superRefine((v, ctx) => {
    if (v.kind !== "expense") return;
    if (!v.category) ctx.addIssue({ code: "custom", path: ["category"], message: "Choose what the money was for" });
    if (!v.method) ctx.addIssue({ code: "custom", path: ["method"], message: "Choose how it was paid" });
    if (!v.paidTo) ctx.addIssue({ code: "custom", path: ["paidTo"], message: "Enter who was paid" });
  })
  // Cash put into petty cash carries no category, method or payee (the CHECK refuses them).
  .transform((v) => (v.kind === "petty_cash_in" ? { ...v, category: undefined, method: undefined, paidTo: undefined } : v));
export type OfficeExpenseFormInput = z.output<typeof officeExpenseFormSchema>;

export const officeExpenseRemoveSchema = z.object({ id: f.uuid() });
export type OfficeExpenseRemoveInput = z.output<typeof officeExpenseRemoveSchema>;

/** ?month=YYYY-MM on the page; anything else means the current month. */
export const monthParamSchema = z
  .string()
  .trim()
  .refine(isMonth)
  .optional()
  .catch(undefined);

// Years 1900 to 2099 only, so a crafted ?from= / ?to= never reaches Postgres as an invalid date (year 0).
const optionalDay = z.string().trim().regex(/^(?:19|20)\d{2}-\d{2}-\d{2}$/).refine(isCalendarDay).optional().catch(undefined);

/** ?from=&to= (days, inclusive) of the Excel download; a reversed range is swapped, anything invalid dropped. */
export const officeExpenseExportSchema = z
  .object({ from: optionalDay, to: optionalDay })
  .transform((v) => (v.from && v.to && v.from > v.to ? { from: v.to, to: v.from } : v));
export type OfficeExpenseExportParams = z.output<typeof officeExpenseExportSchema>;

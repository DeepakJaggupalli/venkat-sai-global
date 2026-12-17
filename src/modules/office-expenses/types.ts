/**
 * Shapes returned by the office expense queries (client-safe: types only).
 */
import type { OfficeExpenseCategory, OfficeExpenseKind, OfficeExpenseMethod } from "@/db/schema/office-expenses";
import type { FileSummary } from "@/modules/files/types";

export type OfficeExpenseItem = {
  id: string;
  kind: OfficeExpenseKind;
  /** Null for cash put into petty cash. */
  category: OfficeExpenseCategory | null;
  method: OfficeExpenseMethod | null;
  amountMinor: number;
  currency: string;
  /** 'YYYY-MM-DD'. */
  spentOn: string;
  paidTo: string | null;
  note: string | null;
  receipt: FileSummary | null;
  createdByName: string | null;
  createdAt: Date;
};

/** One category's spending in one currency for a month. */
export type CategoryAmount = { category: OfficeExpenseCategory; currency: string; amountMinor: number };

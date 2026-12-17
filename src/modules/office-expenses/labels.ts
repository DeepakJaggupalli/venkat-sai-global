/**
 * Labels and value lists of the office expense book (client-safe: forms, tables and the Excel file share them). Value
 * lists come from the label maps; `satisfies` keeps them identical to the schema enums (src/db/schema/office-expenses.ts).
 */
import type { OfficeExpenseCategory, OfficeExpenseKind, OfficeExpenseMethod } from "@/db/schema/office-expenses";

const keysOf = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as [T, ...T[]];

export const OFFICE_EXPENSE_KIND_LABELS = {
  expense: "Expense",
  petty_cash_in: "Cash into petty cash",
} as const satisfies Record<OfficeExpenseKind, string>;

export const OFFICE_EXPENSE_CATEGORY_LABELS = {
  rent: "Rent",
  electricity_water: "Electricity and water",
  internet_phone: "Internet and phone",
  staff_travel: "Staff travel",
  printing_stationery: "Printing and stationery",
  office_supplies: "Office supplies",
  repairs_maintenance: "Repairs and maintenance",
  advertising: "Advertising",
  government_fees: "Government fees",
  bank_charges: "Bank charges",
  refreshments: "Tea and refreshments",
  other: "Other",
} as const satisfies Record<OfficeExpenseCategory, string>;

export const OFFICE_EXPENSE_CATEGORY_VALUES = keysOf(OFFICE_EXPENSE_CATEGORY_LABELS);

export const OFFICE_EXPENSE_CATEGORY_OPTIONS = OFFICE_EXPENSE_CATEGORY_VALUES.map((value) => ({ value, label: OFFICE_EXPENSE_CATEGORY_LABELS[value] }));

export const OFFICE_EXPENSE_METHOD_LABELS = {
  petty_cash: "From petty cash",
  cash: "Cash (not petty cash)",
  bank_transfer: "Bank transfer",
  upi: "UPI",
  card: "Card",
  cheque: "Cheque",
} as const satisfies Record<OfficeExpenseMethod, string>;

export const OFFICE_EXPENSE_METHOD_VALUES = keysOf(OFFICE_EXPENSE_METHOD_LABELS);

export const OFFICE_EXPENSE_METHOD_OPTIONS = OFFICE_EXPENSE_METHOD_VALUES.map((value) => ({ value, label: OFFICE_EXPENSE_METHOD_LABELS[value] }));

/** Shown on the expense form and the page: money for one client requirement belongs on that requirement. */
export const REQUIREMENT_COST_RULE = "Spent for one requirement? Record it on the requirement (Costs and profit) so it counts once.";

/** Shown wherever totals appear. */
export const PER_CURRENCY_RULE = "Each currency is totalled on its own: amounts in different currencies are never added together or converted.";

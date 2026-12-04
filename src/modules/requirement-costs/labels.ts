/**
 * Labels and value lists for costs and profit per requirement (client-safe: forms, tables and the CSV share them).
 * Value lists are derived from the label maps; `satisfies` keeps them identical to the schema enum
 * (src/db/schema/requirement-costs.ts — checked again in labels.test.ts).
 */
import type { RequirementCostCategory } from "@/db/schema/requirement-costs";

const keysOf = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as [T, ...T[]];

export const COST_CATEGORY_LABELS = {
  advertising: "Advertising",
  trade_test: "Trade test",
  travel: "Travel",
  visa_processing: "Visa processing",
  medical: "Medical",
  documents: "Documents",
  accommodation: "Accommodation",
  other: "Other",
} as const satisfies Record<RequirementCostCategory, string>;

export const COST_CATEGORY_VALUES = keysOf(COST_CATEGORY_LABELS);

export const COST_CATEGORY_OPTIONS = COST_CATEGORY_VALUES.map((value) => ({ value, label: COST_CATEGORY_LABELS[value] }));

export const PROFIT_VIEW_LABELS = {
  requirements: "By requirement",
  employers: "By employer",
  costs: "All costs",
} as const;

export type ProfitView = keyof typeof PROFIT_VIEW_LABELS;

export const PROFIT_VIEWS = keysOf(PROFIT_VIEW_LABELS);

/** Row of the "By requirement" view that holds employer invoices nobody has counted for a requirement yet. */
export const UNCOUNTED_INVOICES_LABEL = "Invoices not counted to a requirement";

/** Row of the "By employer" view for costs of requirements from the public form with no counted invoice. */
export const NO_EMPLOYER_LABEL = "No employer account";

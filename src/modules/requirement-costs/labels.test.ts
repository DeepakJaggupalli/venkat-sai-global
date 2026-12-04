import { describe, expect, it } from "vitest";

import { REQUIREMENT_COST_CATEGORIES } from "@/db/schema/requirement-costs";

import { COST_CATEGORY_LABELS, COST_CATEGORY_OPTIONS, COST_CATEGORY_VALUES, PROFIT_VIEW_LABELS, PROFIT_VIEWS } from "./labels";

describe("requirement cost labels", () => {
  it("lists the schema categories in the same order, each with a label", () => {
    expect(COST_CATEGORY_VALUES).toEqual([...REQUIREMENT_COST_CATEGORIES]);
    for (const category of REQUIREMENT_COST_CATEGORIES) expect(COST_CATEGORY_LABELS[category]).toMatch(/^[A-Z][a-z ]+$/);
    expect(COST_CATEGORY_OPTIONS.map((o) => o.value)).toEqual([...REQUIREMENT_COST_CATEGORIES]);
    expect(COST_CATEGORY_OPTIONS[1]).toEqual({ value: "trade_test", label: "Trade test" });
  });

  it("names the three report views, the default first", () => {
    expect(PROFIT_VIEWS).toEqual(["requirements", "employers", "costs"]);
    expect(PROFIT_VIEW_LABELS).toEqual({ requirements: "By requirement", employers: "By employer", costs: "All costs" });
  });
});

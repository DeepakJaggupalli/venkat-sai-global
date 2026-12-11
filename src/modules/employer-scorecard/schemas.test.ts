import { describe, expect, it } from "vitest";

import { parseSort } from "@/components/shared/data-table/utils";

import { SCORECARD_SORTS } from "./constants";
import { SCORECARD_SEARCH_MAX, scorecardIdSchema, scorecardListSchema } from "./schemas";

describe("scorecardListSchema", () => {
  it("falls back to the All tab for a missing or unknown tab", () => {
    expect(scorecardListSchema.parse({}).tab).toBe("all");
    expect(scorecardListSchema.parse({ tab: "blacklist" }).tab).toBe("all");
    expect(scorecardListSchema.parse({ tab: ["concern", "watch"] }).tab).toBe("all");
    expect(scorecardListSchema.parse({ tab: "no_history" }).tab).toBe("no_history");
  });

  it("trims the search and ignores a blank or too long one", () => {
    expect(scorecardListSchema.parse({ q: "  Gulf Build  " }).q).toBe("Gulf Build");
    expect(scorecardListSchema.parse({ q: "   " }).q).toBeUndefined();
    expect(scorecardListSchema.parse({ q: "x".repeat(SCORECARD_SEARCH_MAX) }).q).toHaveLength(SCORECARD_SEARCH_MAX);
    expect(scorecardListSchema.parse({ q: "x".repeat(SCORECARD_SEARCH_MAX + 1) }).q).toBeUndefined();
    expect(scorecardListSchema.parse({ q: ["a", "b"] }).q).toBeUndefined();
  });
});

describe("scorecardIdSchema", () => {
  it("accepts only a uuid", () => {
    expect(scorecardIdSchema.safeParse("11111111-1111-4111-8111-111111111111").success).toBe(true);
    expect(scorecardIdSchema.safeParse("gulf-build").success).toBe(false);
    expect(scorecardIdSchema.safeParse("").success).toBe(false);
  });
});

describe("list sort", () => {
  it("whitelists the sort keys and defaults to signal, Concern first", () => {
    const fallback = { by: "signal", dir: "desc" } as const;
    expect(parseSort({}, SCORECARD_SORTS, fallback)).toEqual(fallback);
    expect(parseSort({ sort: "salary", dir: "asc" }, SCORECARD_SORTS, fallback)).toEqual({ by: "signal", dir: "asc" });
    expect(parseSort({ sort: "lastPlaced" }, SCORECARD_SORTS, fallback)).toEqual({ by: "lastPlaced", dir: "asc" });
    expect(parseSort({ sort: "problems", dir: "sideways" }, SCORECARD_SORTS, fallback)).toEqual({ by: "problems", dir: "asc" });
  });
});

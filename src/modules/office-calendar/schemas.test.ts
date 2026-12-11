import { describe, expect, it } from "vitest";

import { calendarParamsSchema, feedTypesSchema, stopStaffLinkSchema } from "./schemas";

describe("calendarParamsSchema", () => {
  it("falls back instead of failing", () => {
    expect(calendarParamsSchema.parse({})).toEqual({ view: "month", date: undefined, types: undefined });
    expect(calendarParamsSchema.parse({ view: "year" }).view).toBe("month");
    expect(calendarParamsSchema.parse({ view: "agenda", date: "2026-12-15", types: "interview,travel" })).toEqual({ view: "agenda", date: "2026-12-15", types: "interview,travel" });
  });

  it("drops impossible and out-of-range dates", () => {
    for (const date of ["2026-02-30", "1999-01-01", "2101-01-01", "abc", "2026-1-5"]) expect(calendarParamsSchema.parse({ date }).date, date).toBeUndefined();
    expect(calendarParamsSchema.parse({ date: "2000-01-01" }).date).toBe("2000-01-01");
  });

  it("drops an overlong kinds list", () => {
    expect(calendarParamsSchema.parse({ types: "interview,".repeat(40) }).types).toBeUndefined();
  });
});

describe("feedTypesSchema", () => {
  it("needs at least one kind a link may carry", () => {
    expect(feedTypesSchema.safeParse({ types: [] }).success).toBe(false);
    expect(feedTypesSchema.safeParse({}).success).toBe(false);
    expect(feedTypesSchema.safeParse({ types: ["help_request"] }).success).toBe(false);
    expect(feedTypesSchema.safeParse({ types: ["unknown"] }).success).toBe(false);
  });

  it("accepts kinds and removes repeats", () => {
    expect(feedTypesSchema.parse({ types: ["interview", "passport"] })).toEqual({ types: ["interview", "passport"] });
    expect(feedTypesSchema.parse({ types: ["passport", "passport"] })).toEqual({ types: ["passport"] });
    // A single checkbox arrives as a string.
    expect(feedTypesSchema.parse({ types: "event" })).toEqual({ types: ["event"] });
  });
});

describe("stopStaffLinkSchema", () => {
  it("needs a uuid", () => {
    expect(stopStaffLinkSchema.safeParse({ feedId: "x" }).success).toBe(false);
    expect(stopStaffLinkSchema.safeParse({ feedId: "0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d30" }).success).toBe(true);
  });
});

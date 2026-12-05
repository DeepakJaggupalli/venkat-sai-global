import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { closeReturnSchema, markRedeployedSchema, reopenReturnSchema, returningFiltersSchema, staffReturnSchema, workerReturnSchema } from "./schemas";

const issues = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((result.error?.issues ?? []).map((i) => [i.path.join("."), i.message]));

const back = { situation: "back", availableFrom: "2026-12-10", trades: ["Welder"] };

describe("workerReturnSchema", () => {
  it("accepts a back report and keeps dates as calendar days", () => {
    const out = workerReturnSchema.parse({ ...back, returnedOn: "2026-11-30", countryCodes: ["ae", "AE", " sa "], note: "Ready to start" });
    expect(out).toMatchObject({ situation: "back", availableFrom: "2026-12-10", returnedOn: "2026-11-30", countryCodes: ["AE", "SA"], trades: ["Welder"], note: "Ready to start" });
  });

  it("needs the date of the chosen situation, with catalogue keys as messages", () => {
    expect(issues(workerReturnSchema.safeParse({ situation: "back", trades: ["Welder"] }))).toEqual({ availableFrom: "errors.availableFrom" });
    expect(issues(workerReturnSchema.safeParse({ situation: "abroad", trades: ["Welder"] }))).toEqual({ contractEndsOn: "errors.contractEndsOn" });
    expect(issues(workerReturnSchema.safeParse({ ...back, situation: "home" }))).toMatchObject({ situation: "errors.situation" });
  });

  it("refuses impossible days", () => {
    expect(issues(workerReturnSchema.safeParse({ ...back, availableFrom: "2026-02-31" }))).toEqual({ availableFrom: "errors.availableFrom" });
    expect(issues(workerReturnSchema.safeParse({ ...back, returnedOn: "30/11/2026" }))).toEqual({ returnedOn: "errors.returnedOn" });
  });

  it("takes a single country or none, and at most five", () => {
    expect(workerReturnSchema.parse({ ...back, countryCodes: "qa" }).countryCodes).toEqual(["QA"]);
    expect(workerReturnSchema.parse(back).countryCodes).toEqual([]);
    expect(issues(workerReturnSchema.safeParse({ ...back, countryCodes: ["AE", "SA", "QA", "KW", "OM", "BH"] }))).toEqual({ countryCodes: "errors.countries" });
    expect(issues(workerReturnSchema.safeParse({ ...back, countryCodes: ["UAE"] }))).toEqual({ "countryCodes.0": "errors.countries" });
  });

  it("cleans the trades: trimmed, blanks dropped, duplicates ignoring case, one to three", () => {
    expect(workerReturnSchema.parse({ ...back, trades: [" Welder ", "welder", "", "Fitter"] }).trades).toEqual(["Welder", "Fitter"]);
    expect(workerReturnSchema.parse({ ...back, trades: "Mason" }).trades).toEqual(["Mason"]);
    expect(issues(workerReturnSchema.safeParse({ ...back, trades: ["", " "] }))).toEqual({ trades: "errors.trade" });
    expect(issues(workerReturnSchema.safeParse({ ...back, trades: ["A", "B", "C", "D"] }))).toEqual({ trades: "errors.trade" });
    expect(issues(workerReturnSchema.safeParse({ ...back, trades: ["x".repeat(81)] }))).toEqual({ "trades.0": "errors.trade" });
  });

  it("counts a line break in the note once", () => {
    const note = `${"a".repeat(498)}\r\nb`;
    expect(workerReturnSchema.parse({ ...back, note }).note).toBe(`${"a".repeat(498)}\nb`);
    expect(issues(workerReturnSchema.safeParse({ ...back, note: "a".repeat(501) }))).toEqual({ note: "errors.note" });
  });
});

describe("staff schemas", () => {
  const id = randomUUID();

  it("record a return with English messages", () => {
    expect(staffReturnSchema.parse({ cvSubmissionId: id, situation: "abroad", contractEndsOn: "2027-03-01", trades: ["Welder"], staffNote: "Called" })).toMatchObject({
      cvSubmissionId: id,
      contractEndsOn: "2027-03-01",
      staffNote: "Called",
    });
    expect(issues(staffReturnSchema.safeParse({ cvSubmissionId: id, situation: "abroad", trades: ["Welder"] }))).toEqual({ contractEndsOn: "Enter the day the contract ends" });
    expect(issues(staffReturnSchema.safeParse({ cvSubmissionId: id, situation: "back", availableFrom: "2026-12-10", trades: [] }))).toEqual({ trades: "Enter 1 to 3 trades of up to 80 characters" });
  });

  it("link a new CV only to a redeployed close, and never offer expired", () => {
    expect(closeReturnSchema.parse({ id, outcome: "redeployed", newCvSubmissionId: randomUUID() }).outcome).toBe("redeployed");
    expect(closeReturnSchema.parse({ id, outcome: "not_looking" }).newCvSubmissionId).toBeUndefined();
    expect(issues(closeReturnSchema.safeParse({ id, outcome: "not_looking", newCvSubmissionId: randomUUID() }))).toEqual({
      newCvSubmissionId: "Link a new application only when the worker was redeployed",
    });
    expect(closeReturnSchema.safeParse({ id, outcome: "expired" }).success).toBe(false);
    expect(markRedeployedSchema.safeParse({ id, newCvSubmissionId: "nope" }).success).toBe(false);
  });

  it("reopen only with a first working day", () => {
    expect(reopenReturnSchema.parse({ id, availableFrom: "2026-12-10" })).toEqual({ id, availableFrom: "2026-12-10" });
    expect(issues(reopenReturnSchema.safeParse({ id }))).toEqual({ availableFrom: "Enter the first day the worker can start" });
    expect(reopenReturnSchema.safeParse({ id, availableFrom: "2026-13-01" }).success).toBe(false);
  });
});

describe("returningFiltersSchema", () => {
  it("falls back instead of failing", () => {
    expect(returningFiltersSchema.parse({})).toEqual({ tab: "available" });
    expect(returningFiltersSchema.parse({ tab: "secret", q: "x".repeat(81), country: "india" })).toEqual({ tab: "available", q: undefined, country: undefined });
    expect(returningFiltersSchema.parse({ tab: "closed", q: "  ravi ", country: "ae" })).toEqual({ tab: "closed", q: "ravi", country: "AE" });
  });
});

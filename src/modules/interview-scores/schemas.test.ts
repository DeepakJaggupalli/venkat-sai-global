import { describe, expect, it } from "vitest";

import { applyDecisionSchema, criteriaFormSchema, linkScoreFormSchema, portalScoreFormSchema } from "./schemas";

const SHEET = "4b1d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d31";
const TOKEN = "eyJzIjoiNGIxZDZhM2UiLCJlIjoxfQ.c2lnbmF0dXJlLXNpZ25hdHVyZQ";

const issues = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((result.error?.issues ?? []).map((i) => [i.path.join("."), i.message]));

describe("score forms", () => {
  it("collects score_<key> radio values into scores (form posts strings)", () => {
    const parsed = portalScoreFormSchema.parse({ sheetId: SHEET, number: "3", score_trade_skill: "4", score_safety: "5", decision: "selected", note: " Good welder ", next: "1" });
    expect(parsed).toMatchObject({ sheetId: SHEET, number: 3, scores: { trade_skill: 4, safety: 5 }, decision: "selected", note: "Good welder", next: true });
  });

  it("allows a draft without a decision or scores", () => {
    const parsed = portalScoreFormSchema.parse({ sheetId: SHEET, number: "1" });
    expect(parsed).toMatchObject({ scores: {}, next: false });
    expect(parsed.decision).toBeUndefined();
  });

  it("refuses 0, 6 and 2.5 on the radio group's own name", () => {
    for (const bad of ["0", "6", "2.5"]) {
      const result = portalScoreFormSchema.safeParse({ sheetId: SHEET, number: "1", score_safety: bad });
      expect(result.success).toBe(false);
      expect(issues(result)).toHaveProperty("score_safety", "Choose a score from 1 to 5");
    }
  });

  it("refuses odd keys, an unknown decision, a long note and a bad save time", () => {
    expect(issues(portalScoreFormSchema.safeParse({ sheetId: SHEET, number: "1", "score_Bad-Key": "3" }))).toHaveProperty("_form");
    expect(issues(portalScoreFormSchema.safeParse({ sheetId: SHEET, number: "1", decision: "maybe" }))).toHaveProperty("decision");
    expect(issues(portalScoreFormSchema.safeParse({ sheetId: SHEET, number: "1", note: "x".repeat(501) }))).toHaveProperty("note", "Use up to 500 characters");
    expect(issues(portalScoreFormSchema.safeParse({ sheetId: SHEET, number: "1", expectedScoredAt: "yesterday" }))).toHaveProperty("expectedScoredAt");
    expect(issues(portalScoreFormSchema.safeParse({ sheetId: SHEET, number: "1000" }))).toHaveProperty("number");
    expect(portalScoreFormSchema.safeParse({ sheetId: SHEET, number: "1", expectedScoredAt: "2026-12-11T06:00:00.000Z" }).success).toBe(true);
  });

  it("asks the link's interviewer for their name and the token", () => {
    expect(issues(linkScoreFormSchema.safeParse({ token: TOKEN, number: "1" }))).toHaveProperty("interviewerName", "Write your name");
    expect(issues(linkScoreFormSchema.safeParse({ token: TOKEN, number: "1", interviewerName: "   " }))).toHaveProperty("interviewerName");
    expect(issues(linkScoreFormSchema.safeParse({ token: "short", number: "1", interviewerName: "A. Rahman" }))).toHaveProperty("token");
    expect(linkScoreFormSchema.parse({ token: TOKEN, number: "2", interviewerName: " A. Rahman ", score_trade_skill: "3" })).toMatchObject({ interviewerName: "A. Rahman", scores: { trade_skill: 3 } });
  });
});

describe("criteria form", () => {
  it("accepts library and custom criteria and reports the rules' problems", () => {
    const slotId = SHEET;
    expect(criteriaFormSchema.safeParse({ slotId, criteria: [{ key: "trade_skill", label: "Trade skill" }, { key: "custom_1", label: "Reads drawings" }] }).success).toBe(true);
    expect(issues(criteriaFormSchema.safeParse({ slotId, criteria: [] }))).toHaveProperty("criteria", "Choose at least one thing to score.");
    expect(issues(criteriaFormSchema.safeParse({ slotId, criteria: [{ key: "custom_1", label: "Call 98765 43210" }] })).criteria).toMatch(/phone number or email/);
    expect(criteriaFormSchema.safeParse({ slotId: "x", criteria: [{ key: "safety", label: "Safety" }] }).success).toBe(false);
  });
});

describe("apply decision", () => {
  it("needs a score row id, the decision staff saw and a moveCv flag", () => {
    expect(applyDecisionSchema.safeParse({ scoreId: SHEET, decision: "selected", moveCv: true }).success).toBe(true);
    expect(applyDecisionSchema.safeParse({ scoreId: "nope", decision: "selected", moveCv: true }).success).toBe(false);
    expect(applyDecisionSchema.safeParse({ scoreId: SHEET, moveCv: true }).success).toBe(false);
    expect(applyDecisionSchema.safeParse({ scoreId: SHEET, decision: "maybe", moveCv: true }).success).toBe(false);
    expect(applyDecisionSchema.safeParse({ scoreId: SHEET, decision: "waitlisted" }).success).toBe(false);
  });
});

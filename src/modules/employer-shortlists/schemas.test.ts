import { describe, expect, it } from "vitest";

import { MAX_ITEMS } from "./constants";
import {
  addPeopleSchema,
  answerFormSchema,
  collectAnswerFields,
  createShortlistSchema,
  cvCopySchema,
  itemUpdateSchema,
  parsePersonKey,
  personKey,
  pickerSearchSchema,
  shareSchema,
} from "./schemas";

const ID = "4b8f3c9e-1d2a-4c5b-9e7f-0a1b2c3d4e5f";
const OTHER = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";

const issuesOf = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  (result.error?.issues ?? []).map((i) => ({ path: i.path.join("."), message: i.message }));

describe("shortlist texts", () => {
  it("needs a title and keeps it short", () => {
    expect(createShortlistSchema.safeParse({ requirementId: ID, title: "TIG welders, first batch" }).success).toBe(true);
    expect(createShortlistSchema.safeParse({ requirementId: ID }).success).toBe(false);
    expect(createShortlistSchema.safeParse({ requirementId: ID, title: "   " }).success).toBe(false);
    expect(createShortlistSchema.safeParse({ requirementId: ID, title: "x".repeat(121) }).success).toBe(false);
  });

  it("refuses contact details in texts the employer reads", () => {
    const withEmail = createShortlistSchema.safeParse({ requirementId: ID, title: "Welders", messageToEmployer: "Write to ravi@example.com" });
    expect(issuesOf(withEmail)).toEqual([{ path: "messageToEmployer", message: "Remove the email address: the employer reads this" }]);
    const withPhone = itemUpdateSchema.safeParse({ id: ID, trade: "TIG welder", assessmentNote: "Call him on 98765 43210" });
    expect(issuesOf(withPhone)).toEqual([{ path: "assessmentNote", message: "Remove the phone number: the employer reads this" }]);
    expect(itemUpdateSchema.safeParse({ id: ID, trade: "TIG welder", experienceSummary: "6 years in Saudi Arabia, 2018-2024" }).success).toBe(true);
  });

  it("reads the certificates checkbox", () => {
    expect(itemUpdateSchema.parse({ id: ID, trade: "Mason", includeDocuments: "true" }).includeDocuments).toBe(true);
    expect(itemUpdateSchema.parse({ id: ID, trade: "Mason" }).includeDocuments).toBe(false);
  });
});

describe("people", () => {
  it("parses person keys", () => {
    expect(parsePersonKey(`cv:${ID}`)).toEqual({ kind: "cv", id: ID });
    expect(parsePersonKey(`PROFILE:${ID.toUpperCase()}`)).toEqual({ kind: "profile", id: ID });
    expect(parsePersonKey(`user:${ID}`)).toBeNull();
    expect(parsePersonKey("cv:not-a-uuid")).toBeNull();
    expect(personKey({ kind: "profile", id: ID })).toBe(`profile:${ID}`);
  });

  it("takes one or more ticked people, up to the limit", () => {
    expect(addPeopleSchema.parse({ shortlistId: ID, people: `cv:${ID}` }).people).toEqual([`cv:${ID}`]);
    expect(addPeopleSchema.parse({ shortlistId: ID, people: [`cv:${ID}`, `profile:${OTHER}`] }).people).toHaveLength(2);
    expect(issuesOf(addPeopleSchema.safeParse({ shortlistId: ID }))).toEqual([{ path: "people", message: "Tick at least one person" }]);
    expect(addPeopleSchema.safeParse({ shortlistId: ID, people: ["anything"] }).success).toBe(false);
    expect(addPeopleSchema.safeParse({ shortlistId: ID, people: Array.from({ length: MAX_ITEMS + 1 }, () => `cv:${ID}`) }).success).toBe(false);
  });

  it("needs the CV copy checked by staff", () => {
    expect(cvCopySchema.safeParse({ id: ID, fileId: OTHER, checked: "true" }).success).toBe(true);
    expect(issuesOf(cvCopySchema.safeParse({ id: ID, fileId: OTHER }))[0]?.path).toBe("checked");
    expect(issuesOf(cvCopySchema.safeParse({ id: ID, checked: "true" }))[0]?.path).toBe("fileId");
  });
});

describe("link", () => {
  it("accepts only the offered lifetimes and detail levels", () => {
    expect(shareSchema.parse({ id: ID, days: "14", detailLevel: "initials" })).toEqual({ id: ID, days: 14, detailLevel: "initials" });
    expect(shareSchema.safeParse({ id: ID, days: "15", detailLevel: "initials" }).success).toBe(false);
    expect(shareSchema.safeParse({ id: ID, days: "14", detailLevel: "everything" }).success).toBe(false);
  });

  it("drops a bad search instead of failing the page", () => {
    expect(pickerSearchSchema.parse({ q: "  welder " })).toEqual({ q: "welder" });
    expect(pickerSearchSchema.parse({ q: "x".repeat(200) })).toEqual({ q: undefined });
  });
});

describe("the employer's answers", () => {
  it("gathers the radios and notes per candidate", () => {
    expect(collectAnswerFields({ token: "t", decision_2: "maybe", note_2: "Ask about visa", decision_10: "interview", note_3: undefined })).toEqual({
      token: "t",
      answers: [
        { number: 2, decision: "maybe", note: "Ask about visa" },
        { number: 10, decision: "interview" },
      ],
    });
  });

  it("accepts a partial answer with the respondent", () => {
    const parsed = answerFormSchema.parse({ token: "abc", respondentName: "Ahmed", decision_1: "interview", decision_3: "not_suitable", note_3: "Needs more years" });
    expect(parsed).toEqual({
      token: "abc",
      respondentName: "Ahmed",
      answers: [
        { number: 1, decision: "interview" },
        { number: 3, decision: "not_suitable", note: "Needs more years" },
      ],
    });
  });

  it("needs at least one decision", () => {
    expect(issuesOf(answerFormSchema.safeParse({ token: "abc" }))).toEqual([{ path: "answers", message: "Choose Interview, Maybe or Not suitable for at least one candidate" }]);
  });

  it("points a note without a decision at that candidate's choice", () => {
    const result = answerFormSchema.safeParse({ token: "abc", decision_1: "maybe", note_2: "Good welder" });
    expect(issuesOf(result)).toEqual([{ path: "decision_2", message: "Choose Interview, Maybe or Not suitable, or clear the note" }]);
  });

  it("refuses unknown decisions, number 0 and long notes", () => {
    expect(answerFormSchema.safeParse({ token: "abc", decision_1: "hire" }).success).toBe(false);
    expect(answerFormSchema.safeParse({ token: "abc", decision_0: "maybe" }).success).toBe(false);
    expect(answerFormSchema.safeParse({ token: "abc", decision_1: "maybe", note_1: "x".repeat(501) }).success).toBe(false);
    expect(answerFormSchema.safeParse({ token: "", decision_1: "maybe" }).success).toBe(false);
  });
});

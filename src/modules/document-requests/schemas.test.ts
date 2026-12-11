import { describe, expect, it } from "vitest";

import { addItemsSchema, bulkFromRequirementSchema, createRequestSchema, itemsSchema, parseListSearch, reviewSchema } from "./schemas";

const ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";

describe("document request schemas", () => {
  it("takes 1 to 12 items, refuses duplicates and needs a title for other", () => {
    expect(itemsSchema.safeParse([]).success).toBe(false);
    expect(itemsSchema.safeParse(Array.from({ length: 13 }, (_, i) => ({ kind: "certificate", title: `C ${i}` }))).success).toBe(false);
    expect(itemsSchema.safeParse(Array.from({ length: 12 }, (_, i) => ({ kind: "certificate", title: `C ${i}` }))).success).toBe(true);
    expect(itemsSchema.safeParse([{ kind: "photo" }, { kind: "photo" }]).success).toBe(false);
    expect(itemsSchema.safeParse([{ kind: "certificate", title: "ITI" }, { kind: "certificate", title: " iti " }]).success).toBe(false);
    expect(itemsSchema.safeParse([{ kind: "other" }]).success).toBe(false);
    expect(itemsSchema.safeParse([{ kind: "other", title: "Trade test card" }]).success).toBe(true);
    expect(itemsSchema.safeParse([{ kind: "certificate", title: "x".repeat(81) }]).success).toBe(false);
    expect(itemsSchema.safeParse([{ kind: "visa" }]).success).toBe(false);
    expect(itemsSchema.parse([{ kind: "photo", title: "  " }])).toEqual([{ kind: "photo", title: undefined }]);
  });

  it("validates a request for one person", () => {
    const ok = createRequestSchema.safeParse({ subjectKind: "cv", subjectId: ID, items: [{ kind: "photo" }] });
    expect(ok.success && ok.data.language).toBe("en");
    expect(createRequestSchema.safeParse({ subjectKind: "employer", subjectId: ID, items: [{ kind: "photo" }] }).success).toBe(false);
    expect(createRequestSchema.safeParse({ subjectKind: "cv", subjectId: ID, items: [{ kind: "photo" }], language: "fr" }).success).toBe(false);
    expect(createRequestSchema.safeParse({ subjectKind: "cv", subjectId: ID, items: [{ kind: "photo" }], noteToPerson: "x".repeat(301) }).success).toBe(false);
    expect(createRequestSchema.safeParse({ subjectKind: "candidate", subjectId: ID, items: [{ kind: "photo" }], language: "te", noteToPerson: "Please send soon" }).success).toBe(true);
  });

  it("asks people chosen for interview by default in bulk", () => {
    const parsed = bulkFromRequirementSchema.parse({ requirementId: ID, items: [{ kind: "photo" }] });
    expect(parsed.decision).toBe("interview");
    expect(bulkFromRequirementSchema.safeParse({ requirementId: ID, items: [{ kind: "photo" }], decision: "maybe" }).success).toBe(false);
    expect(addItemsSchema.safeParse({ id: ID, items: [{ kind: "licence", title: "Forklift" }] }).success).toBe(true);
  });

  it("needs a reason the person can read to ask again, and drops it otherwise", () => {
    expect(reviewSchema.safeParse({ itemId: ID, decision: "ask_again" }).success).toBe(false);
    expect(reviewSchema.safeParse({ itemId: ID, decision: "ask_again", reason: "ok" }).success).toBe(false);
    expect(reviewSchema.safeParse({ itemId: ID, decision: "ask_again", reason: "x".repeat(301) }).success).toBe(false);
    expect(reviewSchema.parse({ itemId: ID, decision: "ask_again", reason: " The photo is blurred " }).reason).toBe("The photo is blurred");
    expect(reviewSchema.parse({ itemId: ID, decision: "accept", reason: "ignored" }).reason).toBeUndefined();
    expect(reviewSchema.safeParse({ itemId: ID, decision: "verify" }).success).toBe(false);
  });

  it("reads the list filters with safe fallbacks", () => {
    expect(parseListSearch(undefined)).toEqual({ show: null, q: null, requirementId: null, page: 1 });
    expect(parseListSearch({ show: "review", q: "  Ravi ", requirement: ID.toUpperCase(), page: "3" })).toEqual({ show: "review", q: "Ravi", requirementId: ID, page: 3 });
    expect(parseListSearch({ show: "everything", q: "x".repeat(61), requirement: "nope", page: "-1" })).toEqual({ show: null, q: null, requirementId: null, page: 1 });
    expect(parseListSearch({ show: ["closed", "open"] }).show).toBe("closed");
  });
});

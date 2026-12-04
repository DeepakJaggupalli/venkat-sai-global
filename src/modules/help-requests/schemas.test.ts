import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { assignHelpSchema, checkinHelpSchema, helpNoteSchema, helpRequestFormSchema, helpStatusParamSchema, resolveHelpSchema } from "./schemas";

describe("helpRequestFormSchema", () => {
  it("needs a worker kind (family-only kinds are refused)", () => {
    expect(helpRequestFormSchema.safeParse({}).success).toBe(false);
    expect(helpRequestFormSchema.safeParse({ kind: "lost_contact" }).success).toBe(false);
    expect(helpRequestFormSchema.safeParse({ kind: "nonsense" }).success).toBe(false);
    expect(helpRequestFormSchema.parse({ kind: "unsafe" })).toEqual({ kind: "unsafe" });
  });

  it("trims the message and refuses more than 1000 characters", () => {
    expect(helpRequestFormSchema.parse({ kind: "salary", message: "  not paid for 3 months  " }).message).toBe("not paid for 3 months");
    expect(helpRequestFormSchema.safeParse({ kind: "salary", message: "x".repeat(1001) }).success).toBe(false);
  });

  it("upper-cases the country and refuses anything that is not a 2-letter code", () => {
    expect(helpRequestFormSchema.parse({ kind: "other", countryCode: "ae" }).countryCode).toBe("AE");
    expect(helpRequestFormSchema.safeParse({ kind: "other", countryCode: "UAE" }).success).toBe(false);
    expect(helpRequestFormSchema.safeParse({ kind: "other", countryCode: "1A" }).success).toBe(false);
  });

  it("keeps typed phone numbers raw (parsed by the service) but caps their length", () => {
    expect(helpRequestFormSchema.parse({ kind: "health", contactPhone: " 050 123 4567 " }).contactPhone).toBe("050 123 4567");
    expect(helpRequestFormSchema.safeParse({ kind: "health", whatsappPhone: "1".repeat(25) }).success).toBe(false);
  });
});

describe("checkinHelpSchema", () => {
  it("upper-cases the 12-character check-in code and whitelists the language", () => {
    expect(checkinHelpSchema.parse({ kind: "unsafe", code: "abcdefgh1234", locale: "te" })).toMatchObject({ code: "ABCDEFGH1234", locale: "te" });
    expect(checkinHelpSchema.safeParse({ kind: "unsafe", code: "ABC" }).success).toBe(false);
    expect(checkinHelpSchema.safeParse({ kind: "unsafe", code: "ABCDEFGH123!" }).success).toBe(false);
    expect(checkinHelpSchema.safeParse({ kind: "unsafe", code: "ABCDEFGH1234", locale: "fr" }).success).toBe(false);
  });
});

describe("staff schemas", () => {
  const id = randomUUID();
  it("resolve needs an outcome and a note of at most 1000 characters", () => {
    expect(resolveHelpSchema.safeParse({ id, outcome: "helped" }).success).toBe(false);
    expect(resolveHelpSchema.safeParse({ id, note: "Called" }).success).toBe(false);
    expect(resolveHelpSchema.safeParse({ id, outcome: "fixed", note: "Called" }).success).toBe(false);
    expect(resolveHelpSchema.safeParse({ id, outcome: "helped", note: "x".repeat(1001) }).success).toBe(false);
    expect(resolveHelpSchema.parse({ id, outcome: "referred", note: " Sent to the embassy " }).note).toBe("Sent to the embassy");
  });

  it("assign accepts a staff id or null; notes need text", () => {
    expect(assignHelpSchema.parse({ id, assigneeUserId: null }).assigneeUserId).toBeNull();
    expect(assignHelpSchema.safeParse({ id, assigneeUserId: "someone" }).success).toBe(false);
    expect(helpNoteSchema.safeParse({ id, note: "   " }).success).toBe(false);
    expect(helpNoteSchema.safeParse({ id: "x", note: "Called" }).success).toBe(false);
  });

  it("whitelists the queue tab", () => {
    expect(helpStatusParamSchema.safeParse("in_progress").success).toBe(true);
    expect(helpStatusParamSchema.safeParse("all").success).toBe(false);
  });
});

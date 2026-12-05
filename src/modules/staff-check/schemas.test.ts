import { describe, expect, it } from "vitest";

import { fraudReportSchema, setListedSchema, staffCheckQuerySchema, staffVerificationFormSchema } from "./schemas";

const USER = "11111111-1111-4111-8111-111111111111";
const ENTRY = "22222222-2222-4222-8222-222222222222";

describe("staffCheckQuerySchema", () => {
  it("trims and accepts 1 to 254 characters", () => {
    expect(staffCheckQuerySchema.parse({ query: "  9494263388 " }).query).toBe("9494263388");
    expect(staffCheckQuerySchema.safeParse({ query: "   " }).success).toBe(false);
    expect(staffCheckQuerySchema.safeParse({}).success).toBe(false);
    expect(staffCheckQuerySchema.safeParse({ query: "x".repeat(255) }).success).toBe(false);
  });
});

describe("fraudReportSchema", () => {
  const base = { kind: "asked_money", paidMoney: "no", details: "He asked me to pay for the visa." };

  it("accepts an anonymous report and falls back to English for an unknown language", () => {
    const parsed = fraudReportSchema.parse({ ...base, locale: "xx" });
    expect(parsed.locale).toBe("en");
    expect(parsed.consentToContact).toBe(false);
  });

  it("keeps a supported language", () => {
    expect(fraudReportSchema.parse({ ...base, locale: "te" }).locale).toBe("te");
  });

  it("needs a kind, the paid answer and 10 to 5000 characters of details", () => {
    expect(fraudReportSchema.safeParse({ ...base, kind: "spam" }).success).toBe(false);
    expect(fraudReportSchema.safeParse({ ...base, paidMoney: undefined }).success).toBe(false);
    expect(fraudReportSchema.safeParse({ ...base, details: "too short" }).success).toBe(false);
    expect(fraudReportSchema.safeParse({ ...base, details: "x".repeat(5001) }).success).toBe(false);
  });

  it("requires consent when a phone number or email is given", () => {
    const missing = fraudReportSchema.safeParse({ ...base, phone: "9494263388" });
    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]?.path).toEqual(["consentToContact"]);
    const given = fraudReportSchema.parse({ ...base, phone: "9494263388", email: "A@B.IN", consentToContact: "on" });
    expect(given.phone).toBe("+919494263388");
    expect(given.email).toBe("a@b.in");
  });
});

describe("staffVerificationFormSchema", () => {
  const base = { userId: USER, publicName: "Ravi Kumar", publicRole: "Recruiter", phones: "94942 63388", consentConfirmed: "on" };

  it("returns canonical identifiers per kind", () => {
    const parsed = staffVerificationFormSchema.parse({ ...base, emails: "Ravi@VSG.in", staffIds: "vsg-0012\nVSG 0012" });
    expect(parsed.identifiers).toEqual({ phone: ["+919494263388"], email: ["ravi@vsg.in"], staff_id: ["VSG0012"] });
    expect(parsed.userId).toBe(USER);
  });

  it("needs the account and the agreement when adding, not when editing", () => {
    const add = staffVerificationFormSchema.safeParse({ ...base, userId: undefined, consentConfirmed: undefined });
    expect(add.success).toBe(false);
    expect(add.error?.issues.map((i) => i.path[0])).toEqual(expect.arrayContaining(["userId", "consentConfirmed"]));
    expect(staffVerificationFormSchema.safeParse({ ...base, id: ENTRY, userId: undefined, consentConfirmed: undefined }).success).toBe(true);
  });

  it("names unreadable lines on their own field and needs at least one contact", () => {
    const bad = staffVerificationFormSchema.safeParse({ ...base, phones: "12", emails: "nope" });
    expect(bad.error?.issues.map((i) => [i.path[0], i.message])).toEqual(
      expect.arrayContaining([
        ["phones", "Line 1: not a valid phone number"],
        ["emails", "Line 1: not a valid email address"],
      ]),
    );
    const empty = staffVerificationFormSchema.safeParse({ ...base, phones: undefined });
    expect(empty.error?.issues.map((i) => i.message)).toContain("Add at least one phone number, email address or staff ID");
  });
});

describe("setListedSchema", () => {
  it("needs an entry id and a boolean", () => {
    expect(setListedSchema.safeParse({ id: ENTRY, listed: false }).success).toBe(true);
    expect(setListedSchema.safeParse({ id: "x", listed: true }).success).toBe(false);
    expect(setListedSchema.safeParse({ id: ENTRY, listed: "true" }).success).toBe(false);
  });
});

import { describe, expect, it } from "vitest";

import { addFlagSchema, allowSchema, clearFlagSchema, newFlagQuerySchema, removeAllowanceSchema, watchTabSchema } from "./schemas";

const ORG = "11111111-1111-4111-8111-111111111111";
const CV = "22222222-2222-4222-8222-222222222222";
const FLAG = "33333333-3333-4333-8333-333333333333";

describe("addFlagSchema", () => {
  const base = { organizationId: ORG, level: "watch", reason: "late_pay", details: "  Salary paid 40 days late in October.  " };

  it("trims the details and defaults the source to staff", () => {
    const parsed = addFlagSchema.parse(base);
    expect(parsed.details).toBe("Salary paid 40 days late in October.");
    expect(parsed.source).toBe("staff");
    expect(parsed.cvSubmissionId).toBeUndefined();
  });

  it("requires 1 to 1000 characters of details", () => {
    expect(addFlagSchema.safeParse({ ...base, details: "   " }).success).toBe(false);
    expect(addFlagSchema.safeParse({ ...base, details: undefined }).success).toBe(false);
    expect(addFlagSchema.safeParse({ ...base, details: "x".repeat(1000) }).success).toBe(true);
    expect(addFlagSchema.safeParse({ ...base, details: "x".repeat(1001) }).success).toBe(false);
  });

  it("rejects an unknown level, reason, source or a missing employer", () => {
    expect(addFlagSchema.safeParse({ ...base, level: "blacklist" }).success).toBe(false);
    expect(addFlagSchema.safeParse({ ...base, reason: "rude" }).success).toBe(false);
    expect(addFlagSchema.safeParse({ ...base, source: "employer" }).success).toBe(false);
    const noOrg = addFlagSchema.safeParse({ ...base, organizationId: undefined });
    expect(noOrg.success).toBe(false);
    expect(noOrg.error?.issues[0]?.message).toBe("Choose an employer");
  });

  it("accepts an optional CV uuid and a check-in or help-request source", () => {
    expect(addFlagSchema.parse({ ...base, cvSubmissionId: CV, source: "help_request" })).toMatchObject({ cvSubmissionId: CV, source: "help_request" });
    expect(addFlagSchema.parse({ ...base, source: "checkin" }).source).toBe("checkin");
    expect(addFlagSchema.safeParse({ ...base, cvSubmissionId: "not-a-uuid" }).success).toBe(false);
  });
});

describe("clearFlagSchema", () => {
  it("requires a reason of at most 500 characters", () => {
    expect(clearFlagSchema.safeParse({ flagId: FLAG }).success).toBe(false);
    expect(clearFlagSchema.safeParse({ flagId: FLAG, reason: "x".repeat(501) }).success).toBe(false);
    expect(clearFlagSchema.parse({ flagId: FLAG, reason: " Paid in full " }).reason).toBe("Paid in full");
  });

  it("reads the keepOnWatch checkbox", () => {
    expect(clearFlagSchema.parse({ flagId: FLAG, reason: "Paid", keepOnWatch: "on" }).keepOnWatch).toBe(true);
    expect(clearFlagSchema.parse({ flagId: FLAG, reason: "Paid" }).keepOnWatch).toBe(false);
  });
});

describe("allowSchema and removeAllowanceSchema", () => {
  it("need a subject kind, a uuid and (to allow) a reason", () => {
    expect(allowSchema.safeParse({ organizationId: ORG, subject: "candidate", subjectId: CV, reason: "Employer paid all arrears" }).success).toBe(true);
    expect(allowSchema.safeParse({ organizationId: ORG, subject: "candidate", subjectId: CV }).success).toBe(false);
    expect(allowSchema.safeParse({ organizationId: ORG, subject: "job", subjectId: CV, reason: "x" }).success).toBe(false);
    expect(allowSchema.safeParse({ organizationId: ORG, subject: "requirement", subjectId: "nope", reason: "x" }).success).toBe(false);
    expect(removeAllowanceSchema.safeParse({ organizationId: ORG, subject: "cv_submission", subjectId: CV }).success).toBe(true);
    expect(removeAllowanceSchema.safeParse({ organizationId: ORG, subject: "cv", subjectId: CV }).success).toBe(false);
  });
});

describe("query schemas", () => {
  it("newFlagQuerySchema drops invalid values instead of failing", () => {
    expect(newFlagQuerySchema.parse({ organizationId: "x", cv: CV, source: "fax", reason: "contract_switching" })).toEqual({
      organizationId: undefined,
      cv: CV,
      source: undefined,
      reason: "contract_switching",
    });
    expect(newFlagQuerySchema.parse({ organizationId: ORG, source: "checkin", reason: "contract" })).toMatchObject({ organizationId: ORG, source: "checkin", reason: undefined });
    expect(newFlagQuerySchema.parse({})).toEqual({});
  });

  it("watchTabSchema keeps a valid tab and drops anything else", () => {
    expect(watchTabSchema.parse("cleared")).toBe("cleared");
    expect(watchTabSchema.parse("do_not_send")).toBe("do_not_send");
    expect(watchTabSchema.parse("all")).toBeUndefined();
    expect(watchTabSchema.parse(undefined)).toBeUndefined();
  });
});

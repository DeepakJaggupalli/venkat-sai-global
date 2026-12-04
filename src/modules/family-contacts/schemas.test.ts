import { describe, expect, it } from "vitest";

import {
  checkinFamilyFormSchema,
  familyContactInputSchema,
  familyMessagesSwitchSchema,
  familyReportSchema,
  removeCheckinFamilyContactSchema,
  staffFamilyFormSchema,
} from "./schemas";

const valid = { name: " Lakshmi ", relation: "mother", phone: "98480 22338", consent: "on" };

function errorsOf(result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }): Record<string, string> {
  return Object.fromEntries((result.error?.issues ?? []).map((i) => [String(i.path[0] ?? ""), i.message]));
}

describe("familyContactInputSchema", () => {
  it("normalises an Indian number and applies the defaults", () => {
    const parsed = familyContactInputSchema.parse(valid);
    expect(parsed).toEqual({ name: "Lakshmi", relation: "mother", phone: "+919848022338", channel: "whatsapp", language: "en", consent: true });
    expect(familyContactInputSchema.parse({ ...valid, phone: "+971 50 123 4567", channel: "sms", language: "te" })).toMatchObject({ phone: "+971501234567", channel: "sms", language: "te" });
  });

  it("returns worker-family keys for every problem", () => {
    const result = familyContactInputSchema.safeParse({ name: "", relation: "cousin", phone: "12", consent: undefined });
    expect(result.success).toBe(false);
    expect(errorsOf(result)).toMatchObject({ name: "errors.name", relation: "errors.relation", phone: "errors.phone", consent: "errors.consent" });
    expect(errorsOf(familyContactInputSchema.safeParse({ ...valid, name: "x".repeat(81) }))).toMatchObject({ name: "errors.name" });
  });

  it("needs the consent box ticked", () => {
    expect(familyContactInputSchema.safeParse({ ...valid, consent: "false" }).success).toBe(false);
    expect(familyContactInputSchema.safeParse({ ...valid, consent: "true" }).success).toBe(true);
  });
});

describe("check-in and staff forms", () => {
  it("upper-cases and checks the check-in code, and accepts the page language", () => {
    expect(checkinFamilyFormSchema.parse({ ...valid, code: " abcdefghjk23 ", lang: "hi" })).toMatchObject({ code: "ABCDEFGHJK23", lang: "hi" });
    expect(errorsOf(checkinFamilyFormSchema.safeParse({ ...valid, code: "ABC" }))).toMatchObject({ code: "errors.linkInvalid" });
    expect(checkinFamilyFormSchema.safeParse({ ...valid, code: "ABCDEFGHJK23", lang: "fr" }).success).toBe(false);
    expect(removeCheckinFamilyContactSchema.safeParse({ code: "ABCDEFGHJK23", id: "not-a-uuid" }).success).toBe(false);
    expect(removeCheckinFamilyContactSchema.safeParse({ code: "ABCDEFGHJK23", id: "6f1c2b9e-1d1e-4c1a-9a55-2a8a0b2b7c11" }).success).toBe(true);
  });

  it("needs the CV id on the staff form", () => {
    expect(staffFamilyFormSchema.safeParse(valid).success).toBe(false);
    expect(staffFamilyFormSchema.safeParse({ ...valid, cvSubmissionId: "6f1c2b9e-1d1e-4c1a-9a55-2a8a0b2b7c11" }).success).toBe(true);
  });
});

describe("family page forms", () => {
  it("keeps the report message within 1000 characters and falls back to English", () => {
    expect(familyReportSchema.parse({ token: "a.b", lang: "xx", message: "  " })).toEqual({ token: "a.b", lang: "en", message: "" });
    expect(familyReportSchema.parse({ token: "a.b", lang: "te" }).lang).toBe("te");
    expect(errorsOf(familyReportSchema.safeParse({ token: "a.b", lang: "en", message: "x".repeat(1001) }))).toMatchObject({ message: "errors.message" });
    expect(errorsOf(familyReportSchema.safeParse({ token: "x".repeat(513), lang: "en" }))).toMatchObject({ token: "errors.linkInvalid" });
  });

  it("reads the stop switch", () => {
    expect(familyMessagesSwitchSchema.parse({ token: "a.b", lang: "hi", stop: "true" })).toEqual({ token: "a.b", lang: "hi", stop: true });
    expect(familyMessagesSwitchSchema.parse({ token: "a.b", stop: "false" }).stop).toBe(false);
  });
});

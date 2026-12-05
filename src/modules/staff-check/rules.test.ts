import { describe, expect, it } from "vitest";

import {
  composeFraudReport,
  isEvidenceType,
  matchOfficeContact,
  MAX_IDENTIFIERS_PER_KIND,
  normalizeIdentifier,
  normalizeStaffId,
  parseIdentifierLines,
  parseStaffCheckQuery,
  primaryKind,
  suspectMatchNote,
  type FraudReportFacts,
} from "./rules";

describe("parseStaffCheckQuery", () => {
  it("reads Indian numbers with or without +91 or a leading 0 as the same E.164 number", () => {
    expect(parseStaffCheckQuery("+91 94942 63388")).toEqual([{ kind: "phone", value: "+919494263388" }]);
    expect(parseStaffCheckQuery("094942 63388")).toContainEqual({ kind: "phone", value: "+919494263388" });
  });

  it("tries a number made of digits only as a phone number and as a staff ID", () => {
    expect(parseStaffCheckQuery("9494263388")).toEqual([
      { kind: "phone", value: "+919494263388" },
      { kind: "staff_id", value: "9494263388" },
    ]);
  });

  it("reads anything with @ as a lower-case email", () => {
    expect(parseStaffCheckQuery(" Ravi@VSG.IN ")).toEqual([{ kind: "email", value: "ravi@vsg.in" }]);
  });

  it("reads a staff ID card number without spaces or hyphens, upper-case", () => {
    expect(parseStaffCheckQuery("vsg-0012")).toEqual([{ kind: "staff_id", value: "VSG0012" }]);
  });

  it("keeps the country of numbers typed with another code", () => {
    expect(parseStaffCheckQuery("+971 50 123 4567")).toEqual([{ kind: "phone", value: "+971501234567" }]);
  });

  it("returns nothing for empty, too short, unreadable or too long text", () => {
    expect(parseStaffCheckQuery("")).toEqual([]);
    expect(parseStaffCheckQuery("   ")).toEqual([]);
    expect(parseStaffCheckQuery("ab")).toEqual([]);
    expect(parseStaffCheckQuery("@@")).toEqual([]);
    expect(parseStaffCheckQuery("9".repeat(300))).toEqual([]);
    expect(parseStaffCheckQuery(`${"a".repeat(250)}@vsg.in`)).toEqual([]);
  });

  it("never fishes a number out of other text", () => {
    expect(parseStaffCheckQuery("call 9494263388 now").some((c) => c.kind === "phone")).toBe(false);
    expect(parseStaffCheckQuery("ravi, 9494263388")).toEqual([]);
  });

  it("names the first kind for the report wording", () => {
    expect(primaryKind(parseStaffCheckQuery("9494263388"))).toBe("phone");
    expect(primaryKind([])).toBeNull();
  });
});

describe("normalizeStaffId and normalizeIdentifier", () => {
  it("accepts 4 to 20 letters and digits", () => {
    expect(normalizeStaffId(" vsg 00-12 ")).toBe("VSG0012");
    expect(normalizeStaffId("abc")).toBeNull();
    expect(normalizeStaffId("A".repeat(21))).toBeNull();
    expect(normalizeStaffId("VSG_0012")).toBeNull();
  });

  it("normalises each kind or rejects it", () => {
    expect(normalizeIdentifier("phone", "94942 63388")).toBe("+919494263388");
    expect(normalizeIdentifier("phone", "phone: 9494263388")).toBeNull();
    expect(normalizeIdentifier("email", " HR@Example.COM ")).toBe("hr@example.com");
    expect(normalizeIdentifier("email", "not an email")).toBeNull();
    expect(normalizeIdentifier("staff_id", "vsg-7")).toBe("VSG7");
  });
});

describe("parseIdentifierLines", () => {
  it("reads one value per line, skips blank lines and removes duplicates", () => {
    expect(parseIdentifierLines("phone", "94942 63388\n\n+91 9494263388\r\n+971 50 123 4567")).toEqual({ values: ["+919494263388", "+971501234567"], errors: [] });
    expect(parseIdentifierLines("email", undefined)).toEqual({ values: [], errors: [] });
  });

  it("names each unreadable line", () => {
    expect(parseIdentifierLines("email", "ok@vsg.in\nnope").errors).toEqual(["Line 2: not a valid email address"]);
  });

  it("allows at most the maximum per kind", () => {
    const ids = Array.from({ length: MAX_IDENTIFIERS_PER_KIND + 1 }, (_, i) => `VSG00${i}`).join("\n");
    expect(parseIdentifierLines("staff_id", ids).errors).toEqual([`Add at most ${MAX_IDENTIFIERS_PER_KIND} staff IDs`]);
  });
});

describe("matchOfficeContact", () => {
  const contact = {
    phones: [{ e164: "+919494263388", display: "+91 94942 63388" }],
    whatsapp: { e164: "+919000000001", display: "+91 90000 00001" },
    emails: ["Info@Example.com"],
  } as Parameters<typeof matchOfficeContact>[1];

  it("matches office phones, the WhatsApp number and emails", () => {
    expect(matchOfficeContact(parseStaffCheckQuery("094942 63388"), contact)).toBe("phone");
    expect(matchOfficeContact(parseStaffCheckQuery("9000000001"), contact)).toBe("phone");
    expect(matchOfficeContact(parseStaffCheckQuery("info@example.com"), contact)).toBe("email");
  });

  it("does not match other values or a staff ID made of the same digits", () => {
    expect(matchOfficeContact(parseStaffCheckQuery("9876543210"), contact)).toBeNull();
    expect(matchOfficeContact([{ kind: "staff_id", value: "9494263388" }], contact)).toBeNull();
  });
});

describe("composeFraudReport", () => {
  const facts: FraudReportFacts = { kind: "asked_money", paidMoney: "no", suspect: "094942 63388", details: "  He asked for 50,000 for a visa.  ", locale: "te", hasEvidence: true, contact: "none" };

  it("puts the canonical number in the subject so repeat reports are found", () => {
    const report = composeFraudReport(facts);
    expect(report.subject).toBe("Fake job report: +919494263388");
    expect(report.message).toContain("Number, email or link used: 094942 63388 (+919494263388)");
    expect(report.message).toContain("Screenshot or document: Attached");
    expect(report.message).toContain("Reporter contact: No contact details (anonymous)");
    expect(report.message.endsWith("Details:\nHe asked for 50,000 for a visa.")).toBe(true);
  });

  it("is urgent once money was paid, high otherwise", () => {
    expect(composeFraudReport(facts).priority).toBe("high");
    expect(composeFraudReport({ ...facts, paidMoney: "yes" }).priority).toBe("urgent");
  });

  it("falls back to the suspect text or the kind, and clips long subjects", () => {
    expect(composeFraudReport({ ...facts, suspect: "www.fake-vsg-jobs.example" }).subject).toBe("Fake job report: www.fake-vsg-jobs.example");
    expect(composeFraudReport({ ...facts, suspect: null }).subject).toBe("Fake job report: Someone asked for money for a job");
    expect(composeFraudReport({ ...facts, suspect: null }).message).toContain("Number, email or link used: Not given");
    expect(composeFraudReport({ ...facts, suspect: "x".repeat(300) }).subject).toHaveLength(200);
  });
});

describe("suspectMatchNote", () => {
  it("names the listed team member and whether the public check confirms them", () => {
    const note = suspectMatchNote({ kind: "staff", identifier: "phone", publicName: "Ravi", publicRole: "Recruiter", confirmedPublicly: false });
    expect(note).toContain("belongs to Ravi (Recruiter)");
    expect(note).toContain("does not confirm");
  });

  it("flags an office contact and is null without a match", () => {
    expect(suspectMatchNote({ kind: "office", identifier: "email" })).toContain("official office email addresses");
    expect(suspectMatchNote(null)).toBeNull();
  });
});

describe("isEvidenceType", () => {
  it("accepts images and PDF only", () => {
    expect(isEvidenceType("image/png")).toBe(true);
    expect(isEvidenceType("application/pdf")).toBe(true);
    expect(isEvidenceType("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(false);
    expect(isEvidenceType(null)).toBe(false);
  });
});

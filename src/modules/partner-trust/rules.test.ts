import { describe, expect, it } from "vitest";

import { composeFraudReport, FRAUD_REPORT_KINDS, FRAUD_REPORT_KIND_LABELS } from "@/modules/staff-check/rules";

import { conductText, PARTNER_CONDUCT } from "./conduct";
import { partnerMoneyReportHref, partnerTrustHref, recruiterConductHref } from "./links";
import {
  deriveReferralOutcome,
  isPartnerMoneyReportKind,
  MAX_PARTNER_IDENTIFIERS_PER_KIND,
  MONEY_REPORT_KIND,
  parsePartnerIdentifierLines,
  partnerCheckState,
  partnerReportNote,
  referralFunnel,
  toPartnerCandidates,
  toStaffCandidates,
  type PartnerCheckFacts,
  type ReferralFacts,
} from "./rules";

const NOW = new Date("2026-12-11T10:00:00Z");

describe("partnerCheckState", () => {
  const live: PartnerCheckFacts = { isListed: true, orgType: "recruitment_partner", orgStatus: "verified", orgDeletedAt: null, orgVerificationExpiresAt: null };

  it("confirms a listed, verified, live partner and reports a hidden one", () => {
    expect(partnerCheckState(live, NOW)).toBe("shown");
    expect(partnerCheckState({ ...live, isListed: false }, NOW)).toBe("hidden");
    expect(partnerCheckState({ ...live, orgVerificationExpiresAt: new Date("2027-01-01T00:00:00Z") }, NOW)).toBe("shown");
  });

  it("falls to not_verified for suspended, pending, deleted, expired or non-partner organisations", () => {
    expect(partnerCheckState({ ...live, orgStatus: "suspended" }, NOW)).toBe("not_verified");
    expect(partnerCheckState({ ...live, orgStatus: "pending" }, NOW)).toBe("not_verified");
    expect(partnerCheckState({ ...live, orgDeletedAt: new Date("2026-12-01T00:00:00Z") }, NOW)).toBe("not_verified");
    expect(partnerCheckState({ ...live, orgVerificationExpiresAt: NOW }, NOW)).toBe("not_verified");
    expect(partnerCheckState({ ...live, orgType: "employer" }, NOW)).toBe("not_verified");
    expect(partnerCheckState({ ...live, isListed: false, orgStatus: "suspended" }, NOW)).toBe("not_verified");
  });
});

describe("identifier mapping", () => {
  it("looks up a typed staff ID as a partner ID and back", () => {
    expect(toPartnerCandidates([{ kind: "staff_id", value: "VSP1001" }, { kind: "phone", value: "+919494263388" }])).toEqual([
      { kind: "partner_id", value: "VSP1001" },
      { kind: "phone", value: "+919494263388" },
    ]);
    expect(toStaffCandidates({ phone: ["+919494263388"], email: ["a@b.example"], partner_id: ["VSP1001"] })).toEqual([
      { kind: "phone", value: "+919494263388" },
      { kind: "email", value: "a@b.example" },
      { kind: "staff_id", value: "VSP1001" },
    ]);
  });
});

describe("parsePartnerIdentifierLines", () => {
  it("canonicalises and de-duplicates each kind", () => {
    expect(parsePartnerIdentifierLines("phone", "094942 63388\n\n+91 94942 63388\r\n9494263389")).toEqual({ values: ["+919494263388", "+919494263389"], errors: [] });
    expect(parsePartnerIdentifierLines("email", " Agent@Example.COM ")).toEqual({ values: ["agent@example.com"], errors: [] });
    expect(parsePartnerIdentifierLines("partner_id", "vsp-10 01")).toEqual({ values: ["VSP1001"], errors: [] });
    expect(parsePartnerIdentifierLines("phone", undefined)).toEqual({ values: [], errors: [] });
  });

  it("names unreadable lines and too many values", () => {
    expect(parsePartnerIdentifierLines("partner_id", "VSP1001\n!!").errors).toEqual(["Line 2: not a valid partner ID"]);
    const many = Array.from({ length: MAX_PARTNER_IDENTIFIERS_PER_KIND + 1 }, (_, i) => `agent${i}@example.com`).join("\n");
    expect(parsePartnerIdentifierLines("email", many).errors).toEqual([`Add at most ${MAX_PARTNER_IDENTIFIERS_PER_KIND} email addresses`]);
  });
});

describe("deriveReferralOutcome", () => {
  const base: ReferralFacts = { submissionStatus: "accepted", applicationStatus: "active", interviewed: false, placed: false, departed: false };

  it("follows the submission before an application exists", () => {
    expect(deriveReferralOutcome({ ...base, submissionStatus: "submitted", applicationStatus: null })).toBe("submitted");
    expect(deriveReferralOutcome({ ...base, submissionStatus: "under_review", applicationStatus: null })).toBe("submitted");
    expect(deriveReferralOutcome({ ...base, submissionStatus: "rejected", applicationStatus: null })).toBe("not_accepted");
    expect(deriveReferralOutcome({ ...base, submissionStatus: "duplicate", applicationStatus: null })).toBe("not_accepted");
    expect(deriveReferralOutcome({ ...base, submissionStatus: "withdrawn", applicationStatus: null })).toBe("withdrawn");
  });

  it("follows the application once accepted", () => {
    expect(deriveReferralOutcome(base)).toBe("applied");
    expect(deriveReferralOutcome({ ...base, interviewed: true })).toBe("interviewed");
    expect(deriveReferralOutcome({ ...base, interviewed: true, applicationStatus: "rejected" })).toBe("not_selected");
    expect(deriveReferralOutcome({ ...base, applicationStatus: "withdrawn" })).toBe("not_selected");
    expect(deriveReferralOutcome({ ...base, applicationStatus: "closed" })).toBe("not_selected");
  });

  it("puts a placement and a departure first", () => {
    expect(deriveReferralOutcome({ ...base, applicationStatus: "hired" })).toBe("selected");
    expect(deriveReferralOutcome({ ...base, placed: true })).toBe("selected");
    expect(deriveReferralOutcome({ ...base, placed: true, departed: true })).toBe("departed");
  });
});

describe("referralFunnel", () => {
  it("counts cumulatively and leaves withdrawn submissions out", () => {
    const base: ReferralFacts = { submissionStatus: "accepted", applicationStatus: "active", interviewed: false, placed: false, departed: false };
    const rows: ReferralFacts[] = [
      { ...base, submissionStatus: "submitted", applicationStatus: null },
      { ...base, submissionStatus: "rejected", applicationStatus: null },
      { ...base, submissionStatus: "withdrawn", applicationStatus: null },
      base,
      { ...base, interviewed: true, applicationStatus: "rejected" },
      { ...base, applicationStatus: "hired" },
      { ...base, interviewed: true, placed: true, departed: true },
    ];
    expect(referralFunnel(rows)).toEqual({ referred: 6, applied: 4, interviewed: 3, selected: 2, departed: 1 });
    expect(referralFunnel([])).toEqual({ referred: 0, applied: 0, interviewed: 0, selected: 0, departed: 0 });
  });
});

describe("partnerReportNote", () => {
  it("explains a chosen partner and its history, and protects the reporter", () => {
    const note = partnerReportNote({ partnerName: "Sri Sai Manpower", linkedBy: "chosen", checkState: "shown", earlierReports: 2, openReports: 1 });
    expect(note).toContain("The reporter chose Sri Sai Manpower");
    expect(note).toContain("The public check confirms this partner at the moment.");
    expect(note).toContain("2 earlier money reports are linked to this partner (1 still open).");
    expect(note.endsWith("Never tell the partner who reported. Call the reporter back on an office number before you contact the partner.")).toBe(true);
  });

  it("names the identifier kind and a partner that is not on the check", () => {
    const note = partnerReportNote({ partnerName: "Agent Co", linkedBy: "identifier", identifier: "partner_id", checkState: null, earlierReports: 0, openReports: 0 });
    expect(note).toContain("The partner ID used belongs to Agent Co");
    expect(note).toContain("This partner is not on the public check.");
    expect(note).toContain("This is the first money report linked to this partner.");
    expect(partnerReportNote({ partnerName: "Agent Co", linkedBy: "identifier", identifier: "phone", checkState: "hidden", earlierReports: 1, openReports: 0 })).toContain(
      "1 earlier money report is linked",
    );
  });
});

describe("money report kind", () => {
  it("is one of the public report kinds, with its own label, and high or urgent like every report", () => {
    expect(FRAUD_REPORT_KINDS).toContain(MONEY_REPORT_KIND);
    expect(FRAUD_REPORT_KIND_LABELS[MONEY_REPORT_KIND]).toBe("A Venkat Sai sourcing partner or agent asked for money");
    const facts = { kind: MONEY_REPORT_KIND, paidMoney: "no", suspect: null, details: "The agent asked for a visa fee.", locale: "hi", hasEvidence: false, contact: "none" } as const;
    expect(composeFraudReport(facts).priority).toBe("high");
    expect(composeFraudReport({ ...facts, paidMoney: "yes" }).priority).toBe("urgent");
    expect(composeFraudReport(facts).message).toContain("What happened: A Venkat Sai sourcing partner or agent asked for money");
  });

  it("links only money-demand kinds to a partner", () => {
    expect(FRAUD_REPORT_KINDS.filter(isPartnerMoneyReportKind)).toEqual(["asked_money", MONEY_REPORT_KIND]);
  });
});

describe("code of conduct", () => {
  it("has a YYYY.N version and a stable canonical text", () => {
    expect(PARTNER_CONDUCT.version).toMatch(/^[0-9]{4}[.][0-9]{1,2}$/);
    const text = conductText();
    expect(text.split("\n").slice(0, 2)).toEqual([PARTNER_CONDUCT.title, `Version ${PARTNER_CONDUCT.version}`]);
    PARTNER_CONDUCT.points.forEach((point, i) => expect(text).toContain(`${i + 1}. ${point}`));
    expect(text.endsWith(PARTNER_CONDUCT.closing)).toBe(true);
    expect(conductText()).toBe(text);
  });

  it("changes the text when a point changes", () => {
    expect(conductText({ ...PARTNER_CONDUCT, points: [...PARTNER_CONDUCT.points.slice(1)] })).not.toBe(conductText());
  });
});

describe("links", () => {
  it("builds the public report link, the trust pages and the conduct page", () => {
    expect(partnerMoneyReportHref()).toBe("/verify-staff?about=partner#report");
    expect(partnerMoneyReportHref("te")).toBe("/verify-staff?lang=te&about=partner#report");
    expect(partnerTrustHref()).toBe("/admin/partners/trust");
    expect(partnerTrustHref("org-1", "reports")).toBe("/admin/partners/trust/org-1#reports");
    expect(recruiterConductHref()).toBe("/recruiter/conduct");
    expect(recruiterConductHref("/recruiter/requirements/a/submit")).toBe("/recruiter/conduct?next=%2Frecruiter%2Frequirements%2Fa%2Fsubmit");
  });
});

import { describe, expect, it } from "vitest";

import {
  EMPLOYER_SHORTLIST_DECISIONS,
  EMPLOYER_SHORTLIST_DETAIL_LEVELS,
  EMPLOYER_SHORTLIST_EVENT_KINDS,
  EMPLOYER_SHORTLIST_STATUSES,
  SHORTLIST_CONSENT_METHODS,
} from "@/db/schema/employer-shortlists";
import { isTrackablePath } from "@/modules/analytics/privacy-rules";
import { resumeDetailsSchema } from "@/modules/resume-service/schemas";

import { CONSENT_METHOD_VALUES, DECISION_VALUES, DETAIL_LEVEL_VALUES, EVENT_KIND_VALUES, LINK_DAY_OPTIONS, LINK_MAX_DAYS, SHORTLIST_STATUS_VALUES } from "./constants";
import {
  answerSummaryText,
  cardTitle,
  clampLinkDays,
  contactDetailIn,
  defaultExperienceSummary,
  defaultTrade,
  effectiveDetailLevel,
  employerTrust,
  extendExpiry,
  initialsOf,
  isLinkPreviewBot,
  issueInstant,
  linkCapAt,
  linkState,
  nextNumbers,
  packFilename,
  redactResumeDetails,
  shareExpiry,
  shareProblems,
  shouldRecordOpen,
  shownName,
  summariseAnswers,
  trustText,
} from "./rules";

const DAY = 24 * 3600 * 1000;
const at = (iso: string) => new Date(iso);
const sorted = (values: readonly string[]) => [...values].sort();

describe("value lists match the schema enums", () => {
  it("has a label for every status, level, decision, consent method and event kind", () => {
    expect(sorted(SHORTLIST_STATUS_VALUES)).toEqual(sorted(EMPLOYER_SHORTLIST_STATUSES));
    expect(sorted(DETAIL_LEVEL_VALUES)).toEqual(sorted(EMPLOYER_SHORTLIST_DETAIL_LEVELS));
    expect(sorted(DECISION_VALUES)).toEqual(sorted(EMPLOYER_SHORTLIST_DECISIONS));
    expect(sorted(CONSENT_METHOD_VALUES)).toEqual(sorted(SHORTLIST_CONSENT_METHODS));
    expect(sorted(EVENT_KIND_VALUES)).toEqual(sorted(EMPLOYER_SHORTLIST_EVENT_KINDS));
  });

  it("keeps the link day choices inside the 90-day limit", () => {
    expect(Math.max(...LINK_DAY_OPTIONS)).toBe(LINK_MAX_DAYS);
    expect(LINK_DAY_OPTIONS.every((d) => clampLinkDays(d) === d)).toBe(true);
  });

  it("keeps the employer page out of analytics", () => {
    expect(isTrackablePath("/shortlist/abc")).toBe(false);
    expect(isTrackablePath("/shortlist/abc/pack/1")).toBe(false);
  });
});

describe("names", () => {
  it("makes up to three initials", () => {
    expect(initialsOf("Ravi Kumar Naidu")).toBe("R. K. N.");
    expect(initialsOf("  ravi   kumar ")).toBe("R. K.");
    expect(initialsOf("A B C D")).toBe("A. B. C.");
    expect(initialsOf("(Ravi) Kumar")).toBe("R. K.");
  });

  it("takes the first grapheme in other scripts", () => {
    const telugu = initialsOf("రవి కుమార్");
    expect(telugu.startsWith("ర")).toBe(true);
    expect(telugu.split(" ")).toHaveLength(2);
  });

  it("is empty without letters, so the card shows the number alone", () => {
    expect(initialsOf("")).toBe("");
    expect(initialsOf(null)).toBe("");
    expect(initialsOf("  -- ")).toBe("");
    expect(cardTitle(3, initialsOf(""))).toBe("Candidate 3");
    expect(cardTitle(3, "R. K.")).toBe("Candidate 3 · R. K.");
  });

  it("shows the full name only at the full level", () => {
    expect(shownName("full", "  Ravi   Kumar ")).toBe("Ravi Kumar");
    expect(shownName("initials", "Ravi Kumar")).toBe("R. K.");
  });
});

describe("trust and detail level", () => {
  const base = { organizationStatus: "pending", papers: [], papersOn: true, today: "2026-12-04" };

  it("trusts a verified organisation", () => {
    expect(employerTrust({ ...base, organizationStatus: "verified" })).toEqual({ trusted: true, basis: "verified_organization" });
  });

  it("trusts a current demand letter or power of attorney while the papers switch is on", () => {
    expect(employerTrust({ ...base, papers: [{ kind: "demand_letter", expiresOn: null }] }).basis).toBe("current_paper");
    expect(employerTrust({ ...base, papers: [{ kind: "power_of_attorney", expiresOn: "2026-12-04" }] }).trusted).toBe(true);
    expect(employerTrust({ ...base, papers: [{ kind: "demand_letter", expiresOn: "2026-12-03" }] }).trusted).toBe(false);
    expect(employerTrust({ ...base, papers: [{ kind: "employment_contract", expiresOn: null }] }).trusted).toBe(false);
    expect(employerTrust({ ...base, papersOn: false, papers: [{ kind: "demand_letter", expiresOn: null }] }).trusted).toBe(false);
    expect(employerTrust({ ...base, organizationStatus: null }).trusted).toBe(false);
  });

  it("falls back to initials, never up", () => {
    expect(effectiveDetailLevel("full", false)).toBe("initials");
    expect(effectiveDetailLevel("full", true)).toBe("full");
    expect(effectiveDetailLevel("initials", true)).toBe("initials");
  });

  it("explains the rule to staff", () => {
    expect(trustText({ trusted: false, basis: null })).toContain("verified organisation");
    expect(trustText({ trusted: true, basis: "current_paper" })).toContain("demand letter");
  });
});

describe("link state and expiry", () => {
  const now = at("2026-12-04T10:00:00Z");
  const later = at("2026-12-10T10:00:00Z");

  it("orders draft, stopped, closed, expired, open", () => {
    expect(linkState({ status: "draft", expiresAt: later }, "sourcing", now)).toBe("draft");
    expect(linkState({ status: "stopped", expiresAt: later }, "filled", now)).toBe("stopped");
    expect(linkState({ status: "shared", expiresAt: later }, "filled", now)).toBe("closed");
    expect(linkState({ status: "shared", expiresAt: now }, "sourcing", now)).toBe("expired");
    expect(linkState({ status: "shared", expiresAt: null }, "sourcing", now)).toBe("expired");
    expect(linkState({ status: "shared", expiresAt: later }, "on_hold", now)).toBe("open");
    expect(linkState({ status: "shared", expiresAt: later }, "sourcing", now)).toBe("open");
  });

  it("issues links on whole seconds", () => {
    expect(issueInstant(at("2026-12-04T10:00:00.987Z")).toISOString()).toBe("2026-12-04T10:00:00.000Z");
  });

  it("caps a new link at 90 days", () => {
    expect(shareExpiry(now, 14).getTime() - now.getTime()).toBe(14 * DAY);
    expect(shareExpiry(now, 90).getTime()).toBe(linkCapAt(now).getTime());
    expect(linkCapAt(now).getTime() - now.getTime()).toBe(90 * DAY);
  });

  it("extends from the current end, or from now once it passed", () => {
    const issued = at("2026-12-01T00:00:00Z");
    const open = extendExpiry({ linkIssuedAt: issued, expiresAt: at("2026-12-15T00:00:00Z") }, 7, now);
    expect(open).toEqual({ expiresAt: at("2026-12-22T00:00:00Z"), capped: false, changed: true });
    const expired = extendExpiry({ linkIssuedAt: issued, expiresAt: at("2026-12-02T00:00:00Z") }, 3, now);
    expect(expired.expiresAt.getTime()).toBe(now.getTime() + 3 * DAY);
  });

  it("stops at the token's own limit", () => {
    const issued = at("2026-10-01T00:00:00Z");
    const near = extendExpiry({ linkIssuedAt: issued, expiresAt: at("2026-12-20T00:00:00Z") }, 30, now);
    expect(near.expiresAt.getTime()).toBe(linkCapAt(issued).getTime());
    expect(near.capped).toBe(true);
    expect(near.changed).toBe(true);
    const atCap = extendExpiry({ linkIssuedAt: issued, expiresAt: linkCapAt(issued) }, 7, now);
    expect(atCap.changed).toBe(false);
    const pastCap = extendExpiry({ linkIssuedAt: at("2026-08-01T00:00:00Z"), expiresAt: at("2026-10-01T00:00:00Z") }, 7, now);
    expect(pastCap.changed).toBe(false);
  });

  it("reads the link-days setting as 1 to 90 days, else 14", () => {
    expect(clampLinkDays("30")).toBe(30);
    expect(clampLinkDays(0)).toBe(14);
    expect(clampLinkDays(91)).toBe(14);
    expect(clampLinkDays(1.5)).toBe(14);
    expect(clampLinkDays(undefined)).toBe(14);
  });
});

describe("opens", () => {
  it("treats chat-app previews, crawlers and empty user agents as bots", () => {
    expect(isLinkPreviewBot("WhatsApp/2.23.20.0 A")).toBe(true);
    expect(isLinkPreviewBot("facebookexternalhit/1.1")).toBe(true);
    expect(isLinkPreviewBot("TelegramBot (like TwitterBot)")).toBe(true);
    expect(isLinkPreviewBot("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)")).toBe(true);
    expect(isLinkPreviewBot("")).toBe(true);
    expect(isLinkPreviewBot(null)).toBe(true);
    expect(isLinkPreviewBot("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")).toBe(false);
  });

  it("counts an open once per 30 minutes", () => {
    const now = at("2026-12-04T10:30:00Z");
    expect(shouldRecordOpen(null, now)).toBe(true);
    expect(shouldRecordOpen(at("2026-12-04T10:01:00Z"), now)).toBe(false);
    expect(shouldRecordOpen(at("2026-12-04T10:00:00Z"), now)).toBe(true);
  });
});

describe("answers and sharing", () => {
  it("counts answers", () => {
    const s = summariseAnswers([{ decision: "interview" }, { decision: "interview" }, { decision: "maybe" }, { decision: null }, { decision: "not_suitable" }]);
    expect(s).toEqual({ interview: 2, maybe: 1, notSuitable: 1, open: 1, total: 5 });
    expect(answerSummaryText(s)).toBe("Interview 2 · Maybe 1 · Not suitable 1 · Not answered 1");
  });

  it("lists why a shortlist cannot be shared", () => {
    expect(shareProblems({ people: [{ number: 1, consented: true }], requirementStatus: "sourcing" })).toEqual([]);
    expect(shareProblems({ people: [], requirementStatus: "approved" })).toEqual(["Add at least one person."]);
    expect(shareProblems({ people: [{ number: 1, consented: true }], requirementStatus: "on_hold" })).toHaveLength(1);
    const missing = shareProblems({
      people: [
        { number: 1, consented: false },
        { number: 2, consented: false },
        { number: 4, consented: false },
        { number: 5, consented: true },
      ],
      requirementStatus: "in_progress",
    });
    expect(missing).toEqual(["Confirm that Candidate 1, Candidate 2 and Candidate 4 agreed to be put forward to this employer."]);
  });

  it("refuses to share texts the employer reads that carry a phone number or email", () => {
    const clean = { number: 1, consented: true, texts: ["TIG welder", "6 years abroad", null] };
    expect(shareProblems({ people: [clean], requirementStatus: "approved", shortlistTexts: ["TIG welders, first batch", null] })).toEqual([]);
    expect(shareProblems({ people: [clean], requirementStatus: "approved", shortlistTexts: ["TIG welders", "Call 9876543210"] })).toEqual([
      "Remove the phone number or email from the shortlist name or the message to the employer.",
    ]);
    const dirty = shareProblems({
      people: [clean, { number: 2, consented: true, texts: ["TIG welder call 98765 43210", null, null] }, { number: 3, consented: true, texts: ["Fitter", null, "ravi@example.com"] }],
      requirementStatus: "approved",
    });
    expect(dirty).toEqual(["Remove the phone number or email from the card of Candidate 2 and Candidate 3 (Edit card)."]);
  });

  it("never reuses a number", () => {
    expect(nextNumbers(0, 2)).toEqual([1, 2]);
    expect(nextNumbers(4, 3)).toEqual([5, 6, 7]);
  });
});

describe("card texts", () => {
  it("writes a first experience line", () => {
    expect(defaultExperienceSummary({ abroadYears: 6, indiaYears: 2 })).toBe("6 years abroad and 2 years in India");
    expect(defaultExperienceSummary({ abroadYears: 1 })).toBe("1 year abroad");
    expect(defaultExperienceSummary({ indiaYears: 3 })).toBe("3 years in India");
    expect(defaultExperienceSummary({ totalYears: 4 })).toBe("4 years of experience");
    expect(defaultExperienceSummary({ totalMonths: 30 })).toBe("2 years of experience");
    expect(defaultExperienceSummary({ totalMonths: 8 })).toBe("8 months of experience");
    expect(defaultExperienceSummary({})).toBeNull();
  });

  it("takes the first trade the worker typed that has no contact details", () => {
    expect(defaultTrade(["  TIG welder  "])).toBe("TIG welder");
    expect(defaultTrade(["TIG welder call 9876543210"])).toBe("Trade not given");
    expect(defaultTrade([null, "", "ravi@example.com", "  ", "Pipe fitter"])).toBe("Pipe fitter");
    expect(defaultTrade([])).toBe("Trade not given");
    expect(defaultTrade(["W".repeat(120)])).toHaveLength(80);
    // Checked before cutting: a number past the 80th character still rules the text out.
    expect(defaultTrade([`${"Welder ".repeat(11)}9876543210`])).toBe("Trade not given");
  });

  it("removes contact and identity details from the CV", () => {
    const details = resumeDetailsSchema.parse({
      postAppliedFor: "TIG welder",
      name: "Ravi Kumar",
      fatherName: "Suresh Kumar",
      religion: "Hindu",
      permanentAddress: "1-2-3, Main Road, Guntur",
      contactPhone: "+919876543210",
      alternatePhone: "+919876543211",
      email: "ravi@example.com",
      passport: { number: "N1234567" },
      declaration: { include: true, place: "Guntur" },
    });
    const out = redactResumeDetails(details);
    expect(out.name).toBe("Ravi Kumar");
    expect(out.postAppliedFor).toBe("TIG welder");
    expect(out.contactPhone).toBe("");
    expect(out.alternatePhone).toBeUndefined();
    expect(out.email).toBeUndefined();
    expect(out.permanentAddress).toBeUndefined();
    expect(out.religion).toBeUndefined();
    expect(out.fatherName).toBeUndefined();
    expect(out.passport).toEqual({});
    expect(out.declaration).toEqual({ include: false });
    expect(JSON.stringify(out)).not.toMatch(/9876543210|ravi@example|N1234567|Guntur/);
  });

  it("names PDFs without a person's name", () => {
    expect(packFilename("VSG-SHL-000123", 3, "initials")).toBe("venkat-sai-vsg-shl-000123-candidate-3-profile.pdf");
    expect(packFilename("VSG-SHL-000123", 12, "full")).toBe("venkat-sai-vsg-shl-000123-candidate-12-cv-pack.pdf");
    expect(packFilename("", 1, "full")).toBe("venkat-sai-shortlist-candidate-1-cv-pack.pdf");
  });

  it("finds contact details in texts the employer reads", () => {
    expect(contactDetailIn("Call ravi@example.com")).toBe("email");
    expect(contactDetailIn("+91 98765 43210")).toBe("phone");
    expect(contactDetailIn("9876543210")).toBe("phone");
    expect(contactDetailIn("phone 98765-43210")).toBe("phone");
    expect(contactDetailIn("987-654-3210")).toBe("phone");
    expect(contactDetailIn("+966 50 123 4567")).toBe("phone");
    expect(contactDetailIn("6 years TIG welding, 2019-2024, ISO 9606-1")).toBeNull();
    expect(contactDetailIn("Salary 1500 SAR, 48 hours a week")).toBeNull();
    expect(contactDetailIn(null)).toBeNull();
  });
});

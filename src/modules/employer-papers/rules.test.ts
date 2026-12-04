import { describe, expect, it } from "vitest";

import { REQUIREMENT_STATUSES } from "@/db/schema/operations";
import { REQUIREMENT_DELIVERY_STATUSES } from "@/modules/operations/constants";

import {
  daysBetween,
  expiryBadge,
  missingPaperKinds,
  paperAlertLine,
  paperBadge,
  paperExpiry,
  paperName,
  papersExpected,
  summarisePapers,
  type PaperFacts,
  type PaperSummary,
} from "./rules";

const today = "2026-12-04";

describe("daysBetween", () => {
  it("counts whole days across month and year ends", () => {
    expect(daysBetween("2026-12-04", "2026-12-04")).toBe(0);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(daysBetween("2027-02-28", "2027-03-01")).toBe(1);
    expect(daysBetween("2026-12-04", "2026-12-01")).toBe(-3);
  });
});

describe("paperExpiry", () => {
  it("has no state without a date", () => {
    expect(paperExpiry(null, today, 30)).toEqual({ state: "none", daysLeft: null });
  });

  it("is expired before today, expiring from today to today + N, valid after that", () => {
    expect(paperExpiry("2026-12-03", today, 30)).toEqual({ state: "expired", daysLeft: -1 });
    expect(paperExpiry(today, today, 30)).toEqual({ state: "expiring", daysLeft: 0 });
    expect(paperExpiry("2027-01-03", today, 30)).toEqual({ state: "expiring", daysLeft: 30 });
    expect(paperExpiry("2027-01-04", today, 30)).toEqual({ state: "valid", daysLeft: 31 });
  });
});

describe("expiryBadge", () => {
  it("words every state", () => {
    expect(expiryBadge(paperExpiry(today, today, 30))).toEqual({ tone: "warning", label: "Expires today" });
    expect(expiryBadge(paperExpiry("2026-12-05", today, 30))).toEqual({ tone: "warning", label: "Expires in 1 day" });
    expect(expiryBadge(paperExpiry("2026-12-16", today, 30))).toEqual({ tone: "warning", label: "Expires in 12 days" });
    expect(expiryBadge(paperExpiry("2026-11-30", today, 30))).toEqual({ tone: "danger", label: "Expired" });
    expect(expiryBadge(paperExpiry("2028-01-01", today, 30))).toEqual({ tone: "success", label: "Valid" });
    expect(expiryBadge(paperExpiry(null, today, 30))).toEqual({ tone: "neutral", label: "No expiry date" });
  });
});

describe("papersExpected", () => {
  it("is true only in delivery, abroad", () => {
    for (const status of REQUIREMENT_STATUSES) {
      expect(papersExpected({ status, countryCode: "SA" }, "IN")).toBe(REQUIREMENT_DELIVERY_STATUSES.includes(status));
    }
  });

  it("ignores jobs at home and requirements without a country, in any letter case", () => {
    expect(papersExpected({ status: "approved", countryCode: "IN" }, "IN")).toBe(false);
    expect(papersExpected({ status: "approved", countryCode: "in" }, "IN")).toBe(false);
    expect(papersExpected({ status: "sourcing", countryCode: "sa" }, "IN")).toBe(true);
    expect(papersExpected({ status: "approved", countryCode: null }, "IN")).toBe(false);
    expect(papersExpected({ status: "approved", countryCode: " " }, "IN")).toBe(false);
    for (const status of ["on_hold", "submitted", "draft"] as const) expect(papersExpected({ status, countryCode: "SA" }, "IN")).toBe(false);
  });
});

describe("missingPaperKinds and summarisePapers", () => {
  it("lists the required kinds with no paper", () => {
    expect(missingPaperKinds([])).toEqual(["demand_letter", "power_of_attorney", "employment_contract"]);
    expect(missingPaperKinds(["demand_letter", "other"])).toEqual(["power_of_attorney", "employment_contract"]);
    expect(missingPaperKinds(["demand_letter", "power_of_attorney", "employment_contract"])).toEqual([]);
  });

  it("counts expired, expiring and pending attestation, and the soonest expiry", () => {
    const papers: PaperFacts[] = [
      { kind: "demand_letter", expiresOn: "2026-12-01", attestationStatus: "attested" },
      { kind: "power_of_attorney", expiresOn: "2026-12-20", attestationStatus: "pending" },
      { kind: "employment_contract", expiresOn: "2026-12-10", attestationStatus: "pending" },
      { kind: "other", expiresOn: null, attestationStatus: "not_required" },
    ];
    expect(summarisePapers(papers, { expected: true, today, warningDays: 30 })).toEqual({
      total: 4,
      expected: true,
      missing: [],
      expired: 1,
      expiring: 2,
      attestationPending: 2,
      soonestDaysLeft: 6,
    });
  });

  it("never reports missing papers when they are not expected", () => {
    expect(summarisePapers([], { expected: false, today, warningDays: 30 }).missing).toEqual([]);
    expect(summarisePapers([], { expected: true, today, warningDays: 30 }).missing).toHaveLength(3);
  });
});

describe("paperBadge", () => {
  const base: PaperSummary = { total: 3, expected: true, missing: [], expired: 0, expiring: 0, attestationPending: 0, soonestDaysLeft: null };

  it("shows the most pressing problem first", () => {
    expect(paperBadge({ ...base, expired: 2, missing: ["demand_letter"], expiring: 1, soonestDaysLeft: 3 })).toEqual({ tone: "danger", label: "2 expired" });
    expect(paperBadge({ ...base, missing: ["demand_letter", "power_of_attorney"], expiring: 1, soonestDaysLeft: 3 })).toEqual({ tone: "warning", label: "2 missing" });
    expect(paperBadge({ ...base, expiring: 2, soonestDaysLeft: 1, attestationPending: 1 })).toEqual({ tone: "warning", label: "Expires in 1 day" });
    expect(paperBadge({ ...base, expiring: 1, soonestDaysLeft: 0 })).toEqual({ tone: "warning", label: "Expires today" });
    expect(paperBadge({ ...base, expiring: 1, soonestDaysLeft: 9 })).toEqual({ tone: "warning", label: "Expires in 9 days" });
    expect(paperBadge({ ...base, attestationPending: 1 })).toEqual({ tone: "info", label: "Attestation pending" });
    expect(paperBadge(base)).toEqual({ tone: "success", label: "All papers in" });
  });

  it("counts papers of requirements where they are not expected, and shows nothing when there are none", () => {
    expect(paperBadge({ ...base, expected: false, attestationPending: 2 })).toEqual({ tone: "neutral", label: "3 papers" });
    expect(paperBadge({ ...base, expected: false, total: 1 })).toEqual({ tone: "neutral", label: "1 paper" });
    expect(paperBadge({ ...base, expected: false, total: 0 })).toBeNull();
    expect(paperBadge(undefined)).toBeNull();
    expect(paperBadge({ ...base, expired: 1, expected: false })).toEqual({ tone: "danger", label: "1 expired" });
    expect(paperBadge({ ...base, missing: ["employment_contract"] })).toEqual({ tone: "warning", label: "1 missing" });
  });
});

describe("paperAlertLine", () => {
  const line = { kind: "demand_letter" as const, title: null, referenceNumber: "DL-0001", requirementCode: "VSG-REQ-000123", company: "Sample company", url: "https://app.test/admin/requirements/x" };

  it("words expiring papers with the days left", () => {
    expect(paperAlertLine({ ...line, expiresOn: "2026-12-16", daysLeft: 12, stage: "expiring" })).toBe(
      "Demand letter (ref DL-0001), VSG-REQ-000123, Sample company: expires 2026-12-16 (in 12 days) https://app.test/admin/requirements/x",
    );
    expect(paperAlertLine({ ...line, expiresOn: "2026-12-05", daysLeft: 1, stage: "expiring" })).toContain("(in 1 day)");
    expect(paperAlertLine({ ...line, expiresOn: today, daysLeft: 0, stage: "expiring" })).toContain("(today)");
  });

  it("words expired papers, with and without a name, reference and company", () => {
    expect(paperAlertLine({ ...line, kind: "other", title: "Visa quota approval", referenceNumber: null, company: null, expiresOn: "2026-12-01", daysLeft: -3, stage: "expired" })).toBe(
      "Other paper: Visa quota approval, VSG-REQ-000123: expired on 2026-12-01 https://app.test/admin/requirements/x",
    );
  });

  it("names papers by kind and title", () => {
    expect(paperName("employment_contract", "Contract for TIG welders")).toBe("Employment contract: Contract for TIG welders");
    expect(paperName("power_of_attorney", null)).toBe("Power of attorney");
  });
});

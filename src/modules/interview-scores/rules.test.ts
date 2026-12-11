import { describe, expect, it } from "vitest";

import { CRITERIA_LIBRARY, MAX_NUMBER } from "./constants";
import {
  addDays,
  applyState,
  averageScore,
  averageText,
  buildCriteria,
  canScoreToday,
  clampDaysAfter,
  clampKeepMonths,
  criteriaLocked,
  criteriaProblems,
  defaultCriteria,
  eligibleForSheet,
  isMinorBooking,
  issueInstant,
  linkExpiry,
  newRows,
  nextCustomKey,
  portalSheetTrail,
  requirementResults,
  retentionCutoff,
  scoreSaveResult,
  shareExpiry,
  sheetLinkState,
  summariseSheet,
  summaryText,
  validateScores,
} from "./rules";

const TRADE = { key: "trade_skill", label: "Trade skill" };
const SAFETY = { key: "safety", label: "Safety" };
const CUSTOM = { key: "custom_1", label: "Reads drawings" };

describe("criteria", () => {
  it("starts from the five library criteria", () => {
    expect(defaultCriteria()).toEqual(CRITERIA_LIBRARY.map((c) => ({ ...c })));
  });

  it("builds library criteria in the order given, then up to three trimmed custom labels", () => {
    expect(buildCriteria(["safety", "trade_skill", "safety", "unknown"], ["  Reads   drawings ", "", "Welding positions", "Fitting", "Fourth"])).toEqual([
      SAFETY,
      TRADE,
      CUSTOM,
      { key: "custom_2", label: "Welding positions" },
      { key: "custom_3", label: "Fitting" },
    ]);
  });

  it("finds the next free custom key", () => {
    expect(nextCustomKey([TRADE])).toBe("custom_1");
    expect(nextCustomKey([CUSTOM, { key: "custom_3", label: "x" }])).toBe("custom_2");
    expect(nextCustomKey([CUSTOM, { key: "custom_2", label: "x" }, { key: "custom_3", label: "y" }])).toBeNull();
  });

  it("refuses empty, too many, duplicate, unknown, renamed library and contact-detail criteria", () => {
    expect(criteriaProblems([TRADE, CUSTOM])).toEqual([]);
    expect(criteriaProblems([])).toEqual(["Choose at least one thing to score."]);
    const nine = [...CRITERIA_LIBRARY, CUSTOM, { key: "custom_2", label: "b" }, { key: "custom_3", label: "c" }, { key: "custom_4", label: "d" }];
    expect(criteriaProblems(nine)).toContain("Choose up to 8 things to score.");
    expect(criteriaProblems([TRADE, TRADE])).toContain("Each criterion can be on the sheet once.");
    expect(criteriaProblems([{ key: "speed", label: "Speed" }])).toContain("Choose criteria from the list or type your own.");
    expect(criteriaProblems([{ key: "safety", label: "Safety first" }])).toEqual(['Keep the name of "Safety".']);
    expect(criteriaProblems([{ key: "custom_1", label: "   " }])[0]).toMatch(/1 to 60 characters/);
    expect(criteriaProblems([{ key: "custom_1", label: "x".repeat(61) }])[0]).toMatch(/1 to 60 characters/);
    expect(criteriaProblems([{ key: "custom_1", label: "Call 9876543210" }])[0]).toMatch(/phone number or email/);
    expect(criteriaProblems([{ key: "custom_1", label: "hr@example.com" }])[0]).toMatch(/phone number or email/);
  });

  it("locks the criteria once anyone has a score or a decision", () => {
    expect(criteriaLocked([])).toBe(false);
    expect(criteriaLocked([{ scores: {}, decision: null }])).toBe(false);
    expect(criteriaLocked([{ scores: {}, decision: null }, { scores: { safety: 3 }, decision: null }])).toBe(true);
    expect(criteriaLocked([{ scores: {}, decision: "not_selected" }])).toBe(true);
  });
});

describe("scores", () => {
  it("keeps a partly filled sheet without a decision as a draft", () => {
    expect(validateScores([TRADE, SAFETY], { trade_skill: 4 }, null)).toEqual({ ok: true, scores: { trade_skill: 4 } });
  });

  it("needs every criterion before a decision, keyed by the radio group", () => {
    const result = validateScores([TRADE, SAFETY], { trade_skill: 4 }, "selected");
    expect(result).toEqual({ ok: false, fieldErrors: { score_safety: ["Score Safety before you choose a decision"] } });
    expect(validateScores([TRADE, SAFETY], { trade_skill: 4, safety: 5 }, "selected")).toEqual({ ok: true, scores: { trade_skill: 4, safety: 5 } });
  });

  it("refuses keys that are not on the sheet and values that are not whole numbers 1 to 5", () => {
    expect(validateScores([TRADE], { safety: 3 }, null)).toMatchObject({ ok: false, fieldErrors: { _form: [expect.stringMatching(/criteria of this sheet changed/)] } });
    for (const bad of [0, 6, 2.5, "3", null]) {
      expect(validateScores([TRADE], { trade_skill: bad }, null)).toMatchObject({ ok: false, fieldErrors: { score_trade_skill: [expect.any(String)] } });
    }
  });

  it("averages the sheet's scored criteria to one decimal and ignores others", () => {
    expect(averageScore([TRADE, SAFETY, CUSTOM], { trade_skill: 4, safety: 5, custom_1: 4 })).toBe(4.3);
    expect(averageScore([TRADE, SAFETY], { trade_skill: 3, other: 1 })).toBe(3);
    expect(averageScore([TRADE], {})).toBeNull();
    expect(averageText(4.3)).toBe("4.3");
    expect(averageText(4)).toBe("4.0");
    expect(averageText(null)).toBe("-");
  });
});

describe("the link", () => {
  const NOW = new Date("2026-12-11T06:00:00.000Z");
  const future = new Date("2026-12-14T18:30:00.000Z");

  it("derives the state: a cancelled day first, then draft, stopped, expired at the exact second, live", () => {
    expect(sheetLinkState({ status: "shared", expiresAt: future, slotStatus: "cancelled" }, NOW)).toBe("cancelled");
    expect(sheetLinkState({ status: "draft", expiresAt: null, slotStatus: "open" }, NOW)).toBe("draft");
    expect(sheetLinkState({ status: "stopped", expiresAt: future, slotStatus: "open" }, NOW)).toBe("stopped");
    expect(sheetLinkState({ status: "shared", expiresAt: NOW, slotStatus: "open" }, NOW)).toBe("expired");
    expect(sheetLinkState({ status: "shared", expiresAt: null, slotStatus: "closed" }, NOW)).toBe("expired");
    expect(sheetLinkState({ status: "shared", expiresAt: future, slotStatus: "closed" }, NOW)).toBe("live");
  });

  it("ends at venue midnight after the interview date plus the days set", () => {
    expect(linkExpiry("2026-12-11", 0).toISOString()).toBe("2026-12-11T18:30:00.000Z");
    expect(linkExpiry("2026-12-11", 3).toISOString()).toBe("2026-12-14T18:30:00.000Z");
    expect(linkExpiry("2026-12-31", 1).toISOString()).toBe("2027-01-01T18:30:00.000Z");
    // An out-of-range setting falls back to the default (3 days).
    expect(linkExpiry("2026-12-11", 99).toISOString()).toBe("2026-12-14T18:30:00.000Z");
  });

  it("never lets a new link outlive its 30-day cap", () => {
    const issued = issueInstant(new Date("2026-12-01T10:00:00.789Z"));
    expect(issued.toISOString()).toBe("2026-12-01T10:00:00.000Z");
    expect(shareExpiry(issued, "2026-12-11", 3).toISOString()).toBe("2026-12-14T18:30:00.000Z");
    expect(shareExpiry(issued, "2027-01-20", 3).toISOString()).toBe("2026-12-31T10:00:00.000Z");
  });

  it("opens scoring on the interview date, venue time", () => {
    expect(canScoreToday("2026-12-11", new Date("2026-12-10T18:29:59.000Z"))).toBe(false);
    expect(canScoreToday("2026-12-11", new Date("2026-12-10T18:30:00.000Z"))).toBe(true);
    expect(canScoreToday("2026-12-11", new Date("2026-12-20T10:00:00.000Z"))).toBe(true);
  });

  it("clamps the settings and adds calendar days", () => {
    expect(clampDaysAfter(0)).toBe(0);
    expect(clampDaysAfter("14")).toBe(14);
    expect(clampDaysAfter(15)).toBe(3);
    expect(clampDaysAfter(1.5)).toBe(3);
    expect(clampKeepMonths(3)).toBe(3);
    expect(clampKeepMonths(2)).toBe(24);
    expect(clampKeepMonths(null)).toBe(24);
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2026-12-11", -30)).toBe("2026-11-11");
  });

  it("cuts retention off whole calendar months back, at the end of shorter months", () => {
    expect(retentionCutoff(24, new Date("2026-12-11T06:00:00.000Z"))).toBe("2024-12-11");
    expect(retentionCutoff(3, new Date("2026-05-31T06:00:00.000Z"))).toBe("2026-02-28");
    expect(retentionCutoff(12, new Date("2026-01-15T06:00:00.000Z"))).toBe("2025-01-15");
    // Venue time: 20:00 UTC on 31 Dec is already 1 Jan in India.
    expect(retentionCutoff(3, new Date("2026-12-31T20:00:00.000Z"))).toBe("2026-10-01");
  });
});

describe("people on a sheet", () => {
  const b = (id: string, extra: Partial<{ status: "booked" | "attended" | "cancelled" | "no_show"; organizationName: string | null; seats: number }> = {}) => ({
    id,
    status: extra.status ?? ("booked" as const),
    organizationName: extra.organizationName ?? null,
    seats: extra.seats ?? 1,
  });

  it("puts only individual, not cancelled bookings on the sheet", () => {
    expect(eligibleForSheet(b("a"))).toBe(true);
    expect(eligibleForSheet(b("a", { status: "attended" }))).toBe(true);
    expect(eligibleForSheet(b("a", { status: "cancelled" }))).toBe(false);
    expect(eligibleForSheet(b("a", { organizationName: "Sample agency" }))).toBe(false);
    expect(eligibleForSheet(b("a", { seats: 3 }))).toBe(false);
  });

  it("numbers new rows after the highest number ever given and never reuses numbers", () => {
    const bookings = [b("a"), b("g", { organizationName: "Agency", seats: 4 }), b("c"), b("x", { status: "cancelled" }), b("d")];
    expect(newRows(bookings, new Set(), 0)).toEqual([
      { bookingId: "a", number: 1 },
      { bookingId: "c", number: 2 },
      { bookingId: "d", number: 3 },
    ]);
    // "a" and "c" have rows; a row was once given number 5 (its booking was deleted).
    expect(newRows(bookings, new Set(["a", "c"]), 5)).toEqual([{ bookingId: "d", number: 6 }]);
    expect(newRows(bookings, new Set(), MAX_NUMBER - 1)).toEqual([{ bookingId: "a", number: MAX_NUMBER }]);
  });

  it("hides people under 18 by the interview-day pack's rule", () => {
    const adult = { legalName: "Ravi Kumar", displayName: "Ravi", isMinor: false };
    const minor = { legalName: "Ravi Kumar", displayName: "Ravi", isMinor: true };
    const other = { legalName: "Sita Devi", displayName: "Sita", isMinor: true };
    expect(isMinorBooking("Ravi Kumar", adult, null)).toBe(false);
    expect(isMinorBooking("Ravi Kumar", minor, null)).toBe(true);
    // The named profile decides, even when the other one is a minor's.
    expect(isMinorBooking("Ravi Kumar", adult, other)).toBe(false);
    // No profile under the booking's name: any minor profile behind it hides the person.
    expect(isMinorBooking("Mohan Rao", null, other)).toBe(true);
    expect(isMinorBooking("Mohan Rao", null, null)).toBe(false);
  });

  it("knows whether a decision still needs applying", () => {
    expect(applyState({ decision: null, appliedDecision: null }, null)).toBe("none");
    expect(applyState({ decision: "selected", appliedDecision: null }, null)).toBe("apply");
    expect(applyState({ decision: "selected", appliedDecision: null }, "selected")).toBe("done");
    expect(applyState({ decision: "waitlisted", appliedDecision: "waitlisted" }, "selected")).toBe("done");
    expect(applyState({ decision: "not_selected", appliedDecision: "waitlisted" }, "waitlisted")).toBe("changed");
  });

  it("returns where Save and next goes", () => {
    const at = new Date("2026-12-11T06:00:00.000Z");
    expect(scoreSaveResult({ scoredAt: at, nextNumber: 4 }, true)).toEqual({ scoredAt: at.toISOString(), goTo: 4 });
    expect(scoreSaveResult({ scoredAt: at, nextNumber: null }, true)).toEqual({ scoredAt: at.toISOString(), goTo: "list" });
    expect(scoreSaveResult({ scoredAt: at, nextNumber: 4 }, false)).toEqual({ scoredAt: at.toISOString(), goTo: null });
  });
});

describe("summaries", () => {
  const at = new Date("2026-12-11T06:00:00.000Z");

  it("counts scored people and decisions", () => {
    const s = summariseSheet([
      { scoredAt: at, decision: "selected" },
      { scoredAt: at, decision: "waitlisted" },
      { scoredAt: at, decision: null },
      { scoredAt: null, decision: null },
    ]);
    expect(s).toEqual({ total: 4, scored: 3, notScored: 1, selected: 1, hold: 1, notSelected: 0 });
    expect(summaryText(s)).toBe("Scored 3 of 4 · Selected 1 · Hold 1 · Not selected 0");
  });

  it("averages per criterion across days with different criteria", () => {
    const newer = {
      criteria: [TRADE, { key: "custom_1", label: "Reads drawings" }],
      rows: [
        { scores: { trade_skill: 5, custom_1: 4 }, decision: "selected" as const, scoredAt: at },
        { scores: {} as Record<string, number>, decision: null, scoredAt: null },
      ],
    };
    const older = {
      criteria: [SAFETY, TRADE, { key: "custom_1", label: "Uses a grinder" }, { key: "custom_2", label: "reads DRAWINGS" }],
      rows: [{ scores: { safety: 3, trade_skill: 3, custom_1: 2, custom_2: 2 }, decision: "not_selected" as const, scoredAt: at }],
    };
    const { criteria, summary } = requirementResults([newer, older]);
    expect(criteria).toEqual([
      { key: "trade_skill", label: "Trade skill", average: 4, count: 2 },
      { key: "safety", label: "Safety", average: 3, count: 1 },
      { key: "custom:reads drawings", label: "Reads drawings", average: 3, count: 2 },
      { key: "custom:uses a grinder", label: "Uses a grinder", average: 2, count: 1 },
    ]);
    expect(summary).toEqual({ total: 3, scored: 2, notScored: 1, selected: 1, hold: 0, notSelected: 1 });
  });
});

describe("Employer Portal way back", () => {
  const requirement = { id: "4b1d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d31", title: "Pipe welders" };

  it("leads members who manage requirements back to the requirement, under the list's own name", () => {
    expect(portalSheetTrail(requirement, { managesRequirements: true, travelAgency: false })).toEqual({
      crumbs: [
        { label: "Workforce requirements", href: "/employer/requirements" },
        { label: "Pipe welders", href: `/employer/requirements/${requirement.id}` },
      ],
      back: { label: "Back to the requirement", href: `/employer/requirements/${requirement.id}` },
    });
    expect(portalSheetTrail(requirement, { managesRequirements: true, travelAgency: true }).crumbs[0]!.label).toBe("Manpower requirements");
  });

  it("leads interview-only members (Hiring Manager, Recruiter) to Interviews, never to the requirement pages they cannot open", () => {
    const trail = portalSheetTrail(requirement, { managesRequirements: false, travelAgency: false });
    expect(trail).toEqual({ crumbs: [{ label: "Interviews", href: "/employer/interviews" }], back: { label: "Back to interviews", href: "/employer/interviews" } });
    expect(JSON.stringify(trail)).not.toContain("/employer/requirements");
  });
});

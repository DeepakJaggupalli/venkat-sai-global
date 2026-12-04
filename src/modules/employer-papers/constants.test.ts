import { describe, expect, it } from "vitest";

import { EMPLOYER_PAPER_ATTESTATION_STATUSES, EMPLOYER_PAPER_KINDS } from "@/db/schema/employer-papers";
import { REQUIREMENT_DELIVERY_STATUSES } from "@/modules/operations/constants";

import {
  ATTESTATION_LABELS,
  ATTESTATION_TONE,
  ATTESTATION_VALUES,
  EMPLOYER_PAPER_KIND_LABELS,
  EMPLOYER_PAPER_KIND_VALUES,
  PAPER_ALERT_STATUSES,
  PAPER_EXPECTED_STATUSES,
  REQUIRED_PAPER_KINDS,
  WARNING_DAYS,
} from "./constants";

describe("employer paper constants", () => {
  it("label every schema value, and only those", () => {
    expect([...EMPLOYER_PAPER_KIND_VALUES].sort()).toEqual([...EMPLOYER_PAPER_KINDS].sort());
    expect(Object.keys(EMPLOYER_PAPER_KIND_LABELS).sort()).toEqual([...EMPLOYER_PAPER_KINDS].sort());
    expect([...ATTESTATION_VALUES].sort()).toEqual([...EMPLOYER_PAPER_ATTESTATION_STATUSES].sort());
    expect(Object.keys(ATTESTATION_LABELS).sort()).toEqual([...EMPLOYER_PAPER_ATTESTATION_STATUSES].sort());
    expect(Object.keys(ATTESTATION_TONE).sort()).toEqual([...EMPLOYER_PAPER_ATTESTATION_STATUSES].sort());
  });

  it("require the three standard papers, never Other", () => {
    expect(REQUIRED_PAPER_KINDS.every((k) => EMPLOYER_PAPER_KINDS.includes(k))).toBe(true);
    expect(REQUIRED_PAPER_KINDS).not.toContain("other");
    expect(REQUIRED_PAPER_KINDS).toHaveLength(3);
  });

  it("expect papers in the delivery stages and watch them in every live stage", () => {
    expect([...PAPER_EXPECTED_STATUSES]).toEqual([...REQUIREMENT_DELIVERY_STATUSES]);
    for (const status of ["draft", "cancelled", "closed"] as const) expect(PAPER_ALERT_STATUSES).not.toContain(status);
    for (const status of REQUIREMENT_DELIVERY_STATUSES) expect(PAPER_ALERT_STATUSES).toContain(status);
  });

  it("keep the warning window inside the settings bounds", () => {
    expect(WARNING_DAYS.default).toBeGreaterThanOrEqual(WARNING_DAYS.min);
    expect(WARNING_DAYS.default).toBeLessThanOrEqual(WARNING_DAYS.max);
  });
});

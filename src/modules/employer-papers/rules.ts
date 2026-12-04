/**
 * Pure employer-paper rules (no I/O; client-safe; unit-tested in rules.test.ts): expiry state and badges, whether a
 * requirement is expected to have its papers, the per-requirement summary behind the "Papers" column, and the lines of
 * the daily staff digest. Dates are ISO days (YYYY-MM-DD) in the business time zone; "today" comes from the caller.
 */
import type { EmployerPaperAttestationStatus, EmployerPaperKind } from "@/db/schema/employer-papers";
import type { RequirementStatus } from "@/db/schema/operations";

import { EMPLOYER_PAPER_KIND_LABELS, PAPER_EXPECTED_STATUSES, REQUIRED_PAPER_KINDS, type PaperTone } from "./constants";

export type PaperRequirementRef = { id: string; status: RequirementStatus; countryCode: string | null };

export type PaperExpiryState = "none" | "valid" | "expiring" | "expired";
/** `daysLeft` is negative once expired and null without an expiry date. */
export type PaperExpiry = { state: PaperExpiryState; daysLeft: number | null };

export type PaperSummary = {
  total: number;
  /** The requirement is in delivery and works abroad, so the required papers are expected. */
  expected: boolean;
  /** Required kinds with no paper yet (always empty when not expected). */
  missing: EmployerPaperKind[];
  expired: number;
  expiring: number;
  attestationPending: number;
  /** Days until the soonest expiring paper (null when none is expiring). */
  soonestDaysLeft: number | null;
};

export type PaperBadge = { tone: PaperTone; label: string };

/** Whole days from one ISO day to another (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Expiring = from today up to `warningDays` ahead (today itself has 0 days left); earlier days are expired. */
export function paperExpiry(expiresOn: string | null, today: string, warningDays: number): PaperExpiry {
  if (!expiresOn) return { state: "none", daysLeft: null };
  const daysLeft = daysBetween(today, expiresOn);
  if (daysLeft < 0) return { state: "expired", daysLeft };
  return { state: daysLeft <= warningDays ? "expiring" : "valid", daysLeft };
}

function expiresIn(daysLeft: number): string {
  if (daysLeft <= 0) return "Expires today";
  return `Expires in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`;
}

export function expiryBadge(expiry: PaperExpiry): PaperBadge {
  switch (expiry.state) {
    case "expired":
      return { tone: "danger", label: "Expired" };
    case "expiring":
      return { tone: "warning", label: expiresIn(expiry.daysLeft ?? 0) };
    case "valid":
      return { tone: "success", label: "Valid" };
    default:
      return { tone: "neutral", label: "No expiry date" };
  }
}

/**
 * Papers are expected once a requirement is in delivery and its work country is recorded and is not the home country.
 * Jobs at home do not need them, and an unknown country gives no flag rather than a false one.
 */
export function papersExpected(ref: Pick<PaperRequirementRef, "status" | "countryCode">, homeCountry: string): boolean {
  const country = ref.countryCode?.trim().toUpperCase();
  return PAPER_EXPECTED_STATUSES.includes(ref.status) && Boolean(country) && country !== homeCountry.trim().toUpperCase();
}

export function missingPaperKinds(kinds: readonly EmployerPaperKind[]): EmployerPaperKind[] {
  return REQUIRED_PAPER_KINDS.filter((k) => !kinds.includes(k));
}

export type PaperFacts = { kind: EmployerPaperKind; expiresOn: string | null; attestationStatus: EmployerPaperAttestationStatus };

export function summarisePapers(papers: readonly PaperFacts[], opts: { expected: boolean; today: string; warningDays: number }): PaperSummary {
  const summary: PaperSummary = {
    total: papers.length,
    expected: opts.expected,
    missing: opts.expected ? missingPaperKinds(papers.map((p) => p.kind)) : [],
    expired: 0,
    expiring: 0,
    attestationPending: 0,
    soonestDaysLeft: null,
  };
  for (const p of papers) {
    const expiry = paperExpiry(p.expiresOn, opts.today, opts.warningDays);
    if (expiry.state === "expired") summary.expired += 1;
    if (expiry.state === "expiring") {
      summary.expiring += 1;
      summary.soonestDaysLeft = Math.min(summary.soonestDaysLeft ?? Infinity, expiry.daysLeft ?? 0);
    }
    if (p.attestationStatus === "pending") summary.attestationPending += 1;
  }
  return summary;
}

/** The one badge for the requirements table: the most pressing problem first, or null when there is nothing to say. */
export function paperBadge(summary: PaperSummary | undefined): PaperBadge | null {
  if (!summary) return null;
  if (summary.expired) return { tone: "danger", label: `${summary.expired} expired` };
  if (summary.missing.length) return { tone: "warning", label: `${summary.missing.length} missing` };
  if (summary.expiring) return { tone: "warning", label: expiresIn(summary.soonestDaysLeft ?? 0) };
  if (summary.expected && summary.attestationPending) return { tone: "info", label: "Attestation pending" };
  if (summary.expected && summary.total) return { tone: "success", label: "All papers in" };
  if (summary.total) return { tone: "neutral", label: `${summary.total} ${summary.total === 1 ? "paper" : "papers"}` };
  return null;
}

/** "Demand letter" or "Other paper: Visa quota approval". */
export function paperName(kind: EmployerPaperKind, title: string | null): string {
  return title ? `${EMPLOYER_PAPER_KIND_LABELS[kind]}: ${title}` : EMPLOYER_PAPER_KIND_LABELS[kind];
}

export type PaperAlertStage = "expiring" | "expired";

export type PaperAlertInput = {
  kind: EmployerPaperKind;
  title: string | null;
  referenceNumber: string | null;
  requirementCode: string;
  company: string | null;
  expiresOn: string;
  daysLeft: number;
  stage: PaperAlertStage;
  url: string;
};

/** One digest line: codes, company, kind, reference and dates only (never notes or file links). */
export function paperAlertLine(p: PaperAlertInput): string {
  const name = `${paperName(p.kind, p.title)}${p.referenceNumber ? ` (ref ${p.referenceNumber})` : ""}`;
  const where = [p.requirementCode, p.company].filter(Boolean).join(", ");
  const when = p.stage === "expired" ? `expired on ${p.expiresOn}` : `expires ${p.expiresOn} (${p.daysLeft <= 0 ? "today" : `in ${p.daysLeft} ${p.daysLeft === 1 ? "day" : "days"}`})`;
  return `${name}, ${where}: ${when} ${p.url}`;
}

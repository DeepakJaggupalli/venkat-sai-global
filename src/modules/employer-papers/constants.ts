/**
 * Employer papers: labels, value lists and fixed limits (client-safe: the card, the column, the schemas and the
 * services share them). Value lists are derived from the label maps; `satisfies` keeps them identical to the schema
 * enums in src/db/schema/employer-papers.ts (checked again in constants.test.ts).
 */
import type { EmployerPaperAttestationStatus, EmployerPaperKind } from "@/db/schema/employer-papers";
import type { RequirementStatus } from "@/db/schema/operations";
import { REQUIREMENT_DELIVERY_STATUSES } from "@/modules/operations/constants";

const keysOf = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as [T, ...T[]];

export type PaperTone = "neutral" | "info" | "success" | "warning" | "danger";

export const EMPLOYER_PAPER_KIND_LABELS = {
  demand_letter: "Demand letter",
  power_of_attorney: "Power of attorney",
  employment_contract: "Employment contract",
  other: "Other paper",
} as const satisfies Record<EmployerPaperKind, string>;

export const ATTESTATION_LABELS = {
  pending: "Not attested yet",
  attested: "Attested",
  not_required: "Attestation not needed",
} as const satisfies Record<EmployerPaperAttestationStatus, string>;

export const EMPLOYER_PAPER_KIND_VALUES = keysOf(EMPLOYER_PAPER_KIND_LABELS);
export const ATTESTATION_VALUES = keysOf(ATTESTATION_LABELS);

export const ATTESTATION_TONE = { pending: "warning", attested: "success", not_required: "neutral" } as const satisfies Record<EmployerPaperAttestationStatus, PaperTone>;

/** The papers an overseas demand normally needs; a requirement in delivery without one of them shows it as missing. */
export const REQUIRED_PAPER_KINDS: readonly EmployerPaperKind[] = ["demand_letter", "power_of_attorney", "employment_contract"];

/**
 * Stages in which the papers are expected (approved up to filled: emigration clearance comes after selection). On hold
 * is left out because public requests also wait there before approval.
 */
export const PAPER_EXPECTED_STATUSES: readonly RequirementStatus[] = REQUIREMENT_DELIVERY_STATUSES;

/** Requirements whose papers the daily alert watches (not drafts, cancelled or closed requirements). */
export const PAPER_ALERT_STATUSES: readonly RequirementStatus[] = ["submitted", "under_review", "on_hold", ...REQUIREMENT_DELIVERY_STATUSES];

/** Setting employer_papers.expiry_warning_days: default and allowed range (also in the settings catalogue). */
export const WARNING_DAYS = { default: 30, min: 1, max: 180 } as const;

/**
 * Papers that expired longer ago than this are not announced. A paper recorded (or corrected) with a more recent past
 * expiry date is announced once as expired, so the whole team learns of it.
 */
export const EXPIRED_ALERT_LOOKBACK_DAYS = 30;

/** Lines in one digest; the rest are summarised as "… and N more". */
export const DIGEST_MAX_LINES = 50;

/** Field limits, the same as the CHECK constraints on employer_papers. */
export const PAPER_LIMITS = { title: 120, referenceNumber: 80, notes: 1000 } as const;

import type { OrgStatus, OrgType } from "@/db/schema/_constants";
import type { PartnerIdentifierKind } from "@/db/schema/partner-trust";
import type { ApplicationStatus, PartnerSubmissionStatus } from "@/db/schema/recruitment";
import type { StaffIdentifierKind } from "@/db/schema/staff-verifications";
import { MAX_IDENTIFIERS_PER_KIND, normalizeIdentifier, type FraudReportKind, type StaffCheckCandidate } from "@/modules/staff-check/rules";

/**
 * Pure rules of "Sourcing partner trust" (client-safe, no data access): when the public check confirms a partner, how
 * typed values become partner identifiers, the outcome of each candidate a partner referred, and the staff-only note
 * on a money report linked to a partner.
 */

/** The report kind of the public form for a partner asking for money (staff-check FRAUD_REPORT_KINDS). */
export const MONEY_REPORT_KIND = "partner_asked_money" satisfies FraudReportKind;

/**
 * Report kinds about a money demand: only these are linked to a partner (and so counted, noted and notified as a
 * partner money report). A fake website or job ad that copied a partner's contact is not a money demand by the partner.
 */
export const PARTNER_MONEY_REPORT_KINDS: readonly FraudReportKind[] = ["asked_money", MONEY_REPORT_KIND];

export function isPartnerMoneyReportKind(kind: FraudReportKind): boolean {
  return PARTNER_MONEY_REPORT_KINDS.includes(kind);
}

/** Official contacts per kind on one partner (same limit as a listed team member). */
export const MAX_PARTNER_IDENTIFIERS_PER_KIND = MAX_IDENTIFIERS_PER_KIND;

/** Reporter partners and the People Portal card look back this far in partner submissions. */
export const REPORTER_PARTNER_MONTHS = 24;

export const PARTNER_IDENTIFIER_LABELS: Record<PartnerIdentifierKind, { one: string; many: string }> = {
  phone: { one: "phone number", many: "phone numbers" },
  email: { one: "email address", many: "email addresses" },
  partner_id: { one: "partner ID", many: "partner IDs" },
};

// ---------------------------------------------------------------------------
// Public check
// ---------------------------------------------------------------------------

/** shown: the public check confirms the partner; hidden: staff hid it; not_verified: the organisation is not a verified, live partner. */
export const PARTNER_CHECK_STATES = ["shown", "hidden", "not_verified"] as const;
export type PartnerCheckState = (typeof PARTNER_CHECK_STATES)[number];

export type PartnerCheckFacts = {
  isListed: boolean;
  orgType: OrgType;
  orgStatus: OrgStatus;
  orgDeletedAt: Date | null;
  orgVerificationExpiresAt: Date | null;
};

/**
 * Whether the public check confirms a partner entry (computed, never stored): only a listed entry of a non-deleted
 * recruitment partner whose verification is current. Suspended, expired, rejected or deleted partners fall to
 * "not_verified" without anyone hiding them.
 */
export function partnerCheckState(facts: PartnerCheckFacts, now: Date = new Date()): PartnerCheckState {
  const live =
    facts.orgType === "recruitment_partner" &&
    facts.orgStatus === "verified" &&
    !facts.orgDeletedAt &&
    (!facts.orgVerificationExpiresAt || facts.orgVerificationExpiresAt.getTime() > now.getTime());
  if (!live) return "not_verified";
  return facts.isListed ? "shown" : "hidden";
}

export type PartnerCheckCandidate = { kind: PartnerIdentifierKind; value: string };

/** Staff ID card numbers and partner ID card numbers share one format: a typed ID is looked up as both. */
export function staffKindOf(kind: PartnerIdentifierKind): StaffIdentifierKind {
  return kind === "partner_id" ? "staff_id" : kind;
}

/** The exact values a visitor's text yields (parseStaffCheckQuery) as partner identifiers. */
export function toPartnerCandidates(candidates: readonly StaffCheckCandidate[]): PartnerCheckCandidate[] {
  return candidates.map((c) => ({ kind: c.kind === "staff_id" ? "partner_id" : c.kind, value: c.value }));
}

/** Partner identifiers as the staff identifiers they would collide with (the two lists never share a value). */
export function toStaffCandidates(identifiers: Record<PartnerIdentifierKind, string[]>): StaffCheckCandidate[] {
  return (Object.keys(identifiers) as PartnerIdentifierKind[]).flatMap((kind) => identifiers[kind].map((value) => ({ kind: staffKindOf(kind), value })));
}

/**
 * The admin's list of one kind (one per line) → canonical values (phones in E.164 with Indian numbers accepted without
 * +91, lower-case emails, partner IDs upper-case without spaces or hyphens), de-duplicated, with an error per
 * unreadable line and one when there are more than MAX_PARTNER_IDENTIFIERS_PER_KIND.
 */
export function parsePartnerIdentifierLines(kind: PartnerIdentifierKind, text: string | null | undefined): { values: string[]; errors: string[] } {
  const values: string[] = [];
  const errors: string[] = [];
  (text ?? "").split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const value = normalizeIdentifier(staffKindOf(kind), line);
    if (!value) errors.push(`Line ${index + 1}: not a valid ${PARTNER_IDENTIFIER_LABELS[kind].one}`);
    else if (!values.includes(value)) values.push(value);
  });
  if (values.length > MAX_PARTNER_IDENTIFIERS_PER_KIND) errors.push(`Add at most ${MAX_PARTNER_IDENTIFIERS_PER_KIND} ${PARTNER_IDENTIFIER_LABELS[kind].many}`);
  return { values, errors };
}

// ---------------------------------------------------------------------------
// Referred candidates
// ---------------------------------------------------------------------------

/**
 * Where a candidate a partner referred (one partner submission) stands. Same definitions as partner performance:
 * interviewed = a stage of category interview or later, or a completed interview; selected = a placement that is not
 * cancelled (or a hired application); departed = the placement's mobilisation has a departure.
 */
export const PARTNER_REFERRAL_OUTCOMES = ["submitted", "not_accepted", "withdrawn", "applied", "interviewed", "not_selected", "selected", "departed"] as const;
export type PartnerReferralOutcome = (typeof PARTNER_REFERRAL_OUTCOMES)[number];

export type ReferralFacts = {
  submissionStatus: PartnerSubmissionStatus;
  /** Status of the application created when the submission was accepted (null before that). */
  applicationStatus: ApplicationStatus | null;
  interviewed: boolean;
  /** A placement that is not cancelled. */
  placed: boolean;
  departed: boolean;
};

export function deriveReferralOutcome(f: ReferralFacts): PartnerReferralOutcome {
  if (f.departed) return "departed";
  if (f.placed || f.applicationStatus === "hired") return "selected";
  switch (f.submissionStatus) {
    case "withdrawn":
      return "withdrawn";
    case "rejected":
    case "duplicate":
      return "not_accepted";
    case "submitted":
    case "under_review":
      return "submitted";
    case "accepted":
      if (f.applicationStatus === "rejected" || f.applicationStatus === "withdrawn" || f.applicationStatus === "closed") return "not_selected";
      return f.interviewed ? "interviewed" : "applied";
  }
}

/** The funnel tiles, in order: how many referred candidates reached each step (counts only, no rates). */
export const REFERRAL_FUNNEL_STEPS = ["referred", "applied", "interviewed", "selected", "departed"] as const;
export type ReferralFunnelStep = (typeof REFERRAL_FUNNEL_STEPS)[number];

/** Cumulative counts: a departed candidate also counts as selected, interviewed, applied and referred. Withdrawn submissions are left out. */
export function referralFunnel(rows: readonly ReferralFacts[]): Record<ReferralFunnelStep, number> {
  const out: Record<ReferralFunnelStep, number> = { referred: 0, applied: 0, interviewed: 0, selected: 0, departed: 0 };
  for (const f of rows) {
    if (f.submissionStatus === "withdrawn") continue;
    const outcome = deriveReferralOutcome(f);
    const selected = outcome === "selected" || outcome === "departed";
    out.referred += 1;
    if (f.submissionStatus === "accepted" || selected) out.applied += 1;
    if (f.interviewed || selected) out.interviewed += 1;
    if (selected) out.selected += 1;
    if (outcome === "departed") out.departed += 1;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Money reports
// ---------------------------------------------------------------------------

export type PartnerReportNoteFacts = {
  partnerName: string;
  /** chosen: the signed-in candidate picked the partner; identifier: the number, email or ID used is on the partner's check list. */
  linkedBy: "chosen" | "identifier";
  /** The identifier kind that matched (identifier links only). */
  identifier?: PartnerIdentifierKind;
  checkState: PartnerCheckState | null;
  /** Money reports already linked to this partner, and how many of them are still open. */
  earlierReports: number;
  openReports: number;
};

const NOTE_STATE: Record<PartnerCheckState | "none", string> = {
  shown: "The public check confirms this partner at the moment.",
  hidden: "This partner is hidden from the public check.",
  not_verified: "The public check does not confirm this partner (the organisation is not a verified partner at the moment).",
  none: "This partner is not on the public check.",
};

/** The staff-only ticket note when a report is linked to a sourcing partner (never shown to the reporter or the partner). */
export function partnerReportNote(f: PartnerReportNoteFacts): string {
  const how =
    f.linkedBy === "chosen"
      ? `The reporter chose ${f.partnerName}, a sourcing partner that submitted their profile to us.`
      : `The ${PARTNER_IDENTIFIER_LABELS[f.identifier ?? "phone"].one} used belongs to ${f.partnerName}, a sourcing partner, on the partner check list.`;
  const history =
    f.earlierReports === 0
      ? "This is the first money report linked to this partner."
      : `${f.earlierReports} earlier money ${f.earlierReports === 1 ? "report is" : "reports are"} linked to this partner (${f.openReports} still open).`;
  return `${how} ${NOTE_STATE[f.checkState ?? "none"]} ${history} Never tell the partner who reported. Call the reporter back on an office number before you contact the partner.`;
}

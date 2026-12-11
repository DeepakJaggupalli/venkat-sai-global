import { z } from "zod";

import type { ResolvedContact } from "@/components/public/contact-links";
import type { SupportTicketPriority } from "@/db/schema/operations";
import type { StaffIdentifierKind } from "@/db/schema/staff-verifications";
import { LOCALE_LABELS, type Locale } from "@/i18n/config";
import { normalizePhone } from "@/lib/validation";

/**
 * Pure rules of "Verify our staff" and "Report a fake job or agent" (client-safe, no data access): rate limits, the
 * evidence file rules, parsing what a visitor typed into exact-match candidates, parsing the admin's identifier lists
 * and composing the support ticket of a report.
 */

type Limit = { limit: number; windowSeconds: number };

/** Public check, per network (IP hash only: the value searched is never part of a key). */
export const STAFF_CHECK_LIMITS = {
  ip: { limit: 15, windowSeconds: 600 },
  ipDay: { limit: 60, windowSeconds: 86_400 },
} as const satisfies Record<string, Limit>;

/** Report form: per network, per signed-in account and per reporter phone or email. */
export const REPORT_LIMITS = {
  ip: { limit: 3, windowSeconds: 3600 },
  ipDay: { limit: 10, windowSeconds: 86_400 },
  user: { limit: 5, windowSeconds: 3600 },
  contact: { limit: 3, windowSeconds: 86_400 },
} as const satisfies Record<string, Limit>;

/** The screenshot or document of a report (a subset of the ticket_attachment policy, which also allows Office files). */
export const REPORT_EVIDENCE_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export const REPORT_EVIDENCE_ACCEPT = ".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf";
export const REPORT_EVIDENCE_MAX_BYTES = 4 * 1024 * 1024;

export function isEvidenceType(mime: string | null | undefined): boolean {
  return !!mime && (REPORT_EVIDENCE_TYPES as readonly string[]).includes(mime);
}

export const FRAUD_REPORT_KINDS = ["asked_money", "partner_asked_money", "fake_staff", "fake_job_ad", "fake_website", "other"] as const;
export type FraudReportKind = (typeof FRAUD_REPORT_KINDS)[number];

/** Staff-facing (English) labels; the public form uses the staff-check catalogue (kind.<kind>). */
export const FRAUD_REPORT_KIND_LABELS: Record<FraudReportKind, string> = {
  asked_money: "Someone asked for money for a job",
  partner_asked_money: "A Venkat Sai sourcing partner or agent asked for money",
  fake_staff: "Someone said they work for Venkat Sai Global",
  fake_job_ad: "A fake job advert in our name",
  fake_website: "A fake website or social media page",
  other: "Something else",
};

export const STAFF_IDENTIFIER_LABELS: Record<StaffIdentifierKind, { one: string; many: string }> = {
  phone: { one: "phone number", many: "phone numbers" },
  email: { one: "email address", many: "email addresses" },
  staff_id: { one: "staff ID", many: "staff IDs" },
};

/** Longest text the public check accepts (the longest email address). */
export const STAFF_CHECK_QUERY_MAX = 254;
/** Official contacts per kind on one listed team member. */
export const MAX_IDENTIFIERS_PER_KIND = 5;

const STAFF_ID_PATTERN = /^[0-9A-Z]{4,20}$/;
/** Only text made of phone characters is read as a phone number (no number fished out of other text). */
const PHONE_CHARS = /^[+\d\s().-]+$/;

/** "vsg-0012 " → "VSG0012": upper-case, without spaces or hyphens; null unless 4 to 20 letters and digits. */
export function normalizeStaffId(raw: string): string | null {
  const value = raw.replace(/[\s-]+/g, "").toUpperCase();
  return STAFF_ID_PATTERN.test(value) ? value : null;
}

function normalizeEmailValue(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  return value.length <= STAFF_CHECK_QUERY_MAX && z.email().safeParse(value).success ? value : null;
}

function normalizePhoneValue(raw: string): string | null {
  const value = raw.trim();
  return PHONE_CHARS.test(value) ? normalizePhone(value) : null;
}

/** Canonical form of one identifier (see STAFF_IDENTIFIER_KINDS), or null when it is not valid for its kind. */
export function normalizeIdentifier(kind: StaffIdentifierKind, raw: string): string | null {
  if (kind === "email") return normalizeEmailValue(raw);
  if (kind === "phone") return normalizePhoneValue(raw);
  return normalizeStaffId(raw);
}

export type StaffCheckCandidate = { kind: StaffIdentifierKind; value: string };

/**
 * What a visitor typed → the exact values to look up. "@" means an email (lower-case). Anything else is tried as an
 * E.164 phone number (Indian when typed without a country code) and as a staff ID card number, so a number made of
 * digits only yields both. Empty, too long or unreadable text yields none.
 */
export function parseStaffCheckQuery(raw: string): StaffCheckCandidate[] {
  const value = raw.trim();
  if (!value || value.length > STAFF_CHECK_QUERY_MAX) return [];
  if (value.includes("@")) {
    const email = normalizeEmailValue(value);
    return email ? [{ kind: "email", value: email }] : [];
  }
  const out: StaffCheckCandidate[] = [];
  const phone = normalizePhoneValue(value);
  if (phone) out.push({ kind: "phone", value: phone });
  const staffId = normalizeStaffId(value);
  if (staffId) out.push({ kind: "staff_id", value: staffId });
  return out;
}

/** The kind the visitor most likely meant (for wording only: "Report this number / email / ID"). */
export function primaryKind(candidates: readonly StaffCheckCandidate[]): StaffIdentifierKind | null {
  return candidates[0]?.kind ?? null;
}

/**
 * The admin's list of one kind (one per line) → canonical values, de-duplicated, with an error per unreadable line
 * ("Line 2: …") and one when there are more than MAX_IDENTIFIERS_PER_KIND.
 */
export function parseIdentifierLines(kind: StaffIdentifierKind, text: string | null | undefined): { values: string[]; errors: string[] } {
  const values: string[] = [];
  const errors: string[] = [];
  (text ?? "").split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const value = normalizeIdentifier(kind, line);
    if (!value) errors.push(`Line ${index + 1}: not a valid ${STAFF_IDENTIFIER_LABELS[kind].one}`);
    else if (!values.includes(value)) values.push(value);
  });
  if (values.length > MAX_IDENTIFIERS_PER_KIND) errors.push(`Add at most ${MAX_IDENTIFIERS_PER_KIND} ${STAFF_IDENTIFIER_LABELS[kind].many}`);
  return { values, errors };
}

export type OfficeContactLists = Pick<ResolvedContact, "phones" | "whatsapp" | "emails">;

/** "phone" / "email" when a candidate is one of the office numbers or emails (contact settings), else null. */
export function matchOfficeContact(candidates: readonly StaffCheckCandidate[], contact: OfficeContactLists): "phone" | "email" | null {
  const phones = new Set([...contact.phones.map((p) => p.e164), contact.whatsapp.e164]);
  const emails = new Set(contact.emails.map((e) => e.trim().toLowerCase()));
  for (const c of candidates) {
    if (c.kind === "phone" && phones.has(c.value)) return "phone";
    if (c.kind === "email" && emails.has(c.value)) return "email";
  }
  return null;
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

export type FraudReportFacts = {
  kind: FraudReportKind;
  paidMoney: "yes" | "no";
  suspect?: string | null;
  details: string;
  locale: Locale;
  hasEvidence: boolean;
  /** How the reporter can be reached: their account, the contacts they typed (with consent), or not at all. */
  contact: "account" | "given" | "none";
};

/** Who the number, email or ID used in a report belongs to (staff-only note on the ticket). */
export type SuspectMatch =
  | { kind: "staff"; identifier: StaffIdentifierKind; publicName: string; publicRole: string; confirmedPublicly: boolean }
  | { kind: "office"; identifier: "phone" | "email" }
  | null;

const SUBJECT_MAX = 200;
const CONTACT_LINES: Record<FraudReportFacts["contact"], string> = {
  account: "Signed-in account (reply on the support request)",
  given: "Gave contact details and agreed to be contacted",
  none: "No contact details (anonymous)",
};

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * The support ticket of a report: the subject carries the number or link used (canonical form when it is a phone
 * number or email) so the support desk search finds repeat reports; the first message has labelled lines for staff,
 * then the reporter's own words. Priority is urgent once money was paid.
 */
export function composeFraudReport(facts: FraudReportFacts): { subject: string; message: string; priority: SupportTicketPriority } {
  const suspect = facts.suspect?.trim() || null;
  const canonical = suspect ? parseStaffCheckQuery(suspect).find((c) => c.kind !== "staff_id")?.value : undefined;
  const subject = clip(`Fake job report: ${canonical ?? suspect ?? FRAUD_REPORT_KIND_LABELS[facts.kind]}`, SUBJECT_MAX);
  const lines = [
    "Reported on the Verify our staff page.",
    `What happened: ${FRAUD_REPORT_KIND_LABELS[facts.kind]}`,
    `Money already paid: ${facts.paidMoney === "yes" ? "Yes" : "No"}`,
    `Number, email or link used: ${suspect ? (canonical && canonical !== suspect ? `${suspect} (${canonical})` : suspect) : "Not given"}`,
    `Screenshot or document: ${facts.hasEvidence ? "Attached" : "None"}`,
    `Reporter's language: ${LOCALE_LABELS[facts.locale].english}`,
    `Reporter contact: ${CONTACT_LINES[facts.contact]}`,
  ];
  return { subject, message: `${lines.join("\n")}\n\nDetails:\n${facts.details.trim()}`, priority: facts.paidMoney === "yes" ? "urgent" : "high" };
}

/** The staff-only note when the number, email or ID used belongs to a listed team member or an office contact. */
export function suspectMatchNote(match: SuspectMatch): string | null {
  if (!match) return null;
  if (match.kind === "office") {
    return `The ${match.identifier === "phone" ? "number" : "email"} used is one of our official office ${match.identifier === "phone" ? "numbers" : "email addresses"} (contact settings). Someone may be pretending to contact people from our office, or the reporter may have spoken to our office directly. Check before replying.`;
  }
  const shown = match.confirmedPublicly
    ? "The public check confirms this person at the moment."
    : "The public check does not confirm this person at the moment (hidden, or the account is not active staff).";
  return `The ${STAFF_IDENTIFIER_LABELS[match.identifier].one} used belongs to ${match.publicName} (${match.publicRole}) on the Verify our staff list. ${shown} Ask them about it before replying, and call the reporter back on an office number.`;
}

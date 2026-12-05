/**
 * Pure shortlist rules (no I/O; client-safe; unit-tested in rules.test.ts): names and initials, the trust rule behind
 * the detail level, the link's state and expiry, link-preview bots, answer counts, why a shortlist cannot be shared
 * yet, the default experience line, the resume redaction and a guard against contact details in staff texts.
 */
import type { EmployerShortlistDecision, EmployerShortlistDetailLevel, EmployerShortlistStatus } from "@/db/schema/employer-shortlists";
import type { RequirementStatus } from "@/db/schema/operations";
import type { ResumeDetails } from "@/modules/resume-service/schemas";

import { CLOSED_REQUIREMENT_STATUSES, DELIVERING_STATUSES, LINK_DAYS, LINK_MAX_DAYS, OPEN_DEDUPE_MINUTES, SHORTLIST_LIMITS, type LinkState } from "./constants";

const DAY_MS = 24 * 3600 * 1000;

const graphemes = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("en", { granularity: "grapheme" }) : null;

function firstGrapheme(word: string): string {
  if (graphemes) for (const g of graphemes.segment(word)) return g.segment;
  return Array.from(word)[0] ?? "";
}

/**
 * "Ravi Kumar Naidu" → "R. K. N." (at most three; Telugu and other scripts take the first grapheme of each word).
 * Empty when the name has no letters: the card then shows "Candidate N" alone.
 */
export function initialsOf(name: string | null | undefined): string {
  return (name ?? "")
    .normalize("NFC")
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+/u, ""))
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => `${firstGrapheme(w).toLocaleUpperCase("en")}.`)
    .join(" ");
}

/** The name the employer sees: the full name at the full level, else initials. */
export function shownName(level: EmployerShortlistDetailLevel, fullName: string | null | undefined): string {
  return level === "full" ? (fullName ?? "").trim().replace(/\s+/g, " ") : initialsOf(fullName);
}

/** "Candidate 3 · R. K. N." (or "Candidate 3" without a name). */
export function cardTitle(number: number, name: string | null | undefined): string {
  return name ? `Candidate ${number} · ${name}` : `Candidate ${number}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Trust and detail level
// ---------------------------------------------------------------------------------------------------------------------

/** Employer papers that show a real, current demand (a demand letter or a power of attorney). */
export const TRUST_PAPER_KINDS = ["demand_letter", "power_of_attorney"] as const;

export type TrustInput = {
  /** The requirement's organisation status (null: public form, no organisation). */
  organizationStatus: string | null;
  /** The requirement's employer papers (any kinds; only current demand letters and powers of attorney count). */
  papers: readonly { kind: string; expiresOn: string | null }[];
  /** The switch ops.employer_papers: while it is off papers do not count. */
  papersOn: boolean;
  /** YYYY-MM-DD in the business time zone. */
  today: string;
};

export type EmployerTrust = { trusted: boolean; basis: "verified_organization" | "current_paper" | null };

/** Trusted = the organisation is verified, or the requirement has a current demand letter or power of attorney. */
export function employerTrust(input: TrustInput): EmployerTrust {
  if (input.organizationStatus === "verified") return { trusted: true, basis: "verified_organization" };
  const current = input.papersOn && input.papers.some((p) => (TRUST_PAPER_KINDS as readonly string[]).includes(p.kind) && (!p.expiresOn || p.expiresOn >= input.today));
  return current ? { trusted: true, basis: "current_paper" } : { trusted: false, basis: null };
}

export function isTrustedEmployer(input: TrustInput): boolean {
  return employerTrust(input).trusted;
}

/** Staff wording for the share form. */
export function trustText(trust: EmployerTrust): string {
  if (trust.basis === "verified_organization") return "The employer's organisation is verified, so you can share full names and the CV pack.";
  if (trust.basis === "current_paper") return "This requirement has a current demand letter or power of attorney, so you can share full names and the CV pack.";
  return "Full names and the CV pack need a verified organisation, or a current demand letter or power of attorney under Employer papers. Until then the employer sees initials and a profile sheet.";
}

/** "full" only while the employer is trusted; checked again on every view and download (fails closed to initials). */
export function effectiveDetailLevel(stored: EmployerShortlistDetailLevel, trusted: boolean): EmployerShortlistDetailLevel {
  return stored === "full" && trusted ? "full" : "initials";
}

// ---------------------------------------------------------------------------------------------------------------------
// Link
// ---------------------------------------------------------------------------------------------------------------------

export type LinkFacts = { status: EmployerShortlistStatus; expiresAt: Date | null };

/** draft → stopped → closed (filled, cancelled or closed requirement) → expired (at the exact second) → open. */
export function linkState(link: LinkFacts, requirementStatus: RequirementStatus, now: Date = new Date()): LinkState {
  if (link.status === "draft") return "draft";
  if (link.status === "stopped") return "stopped";
  if (CLOSED_REQUIREMENT_STATUSES.includes(requirementStatus)) return "closed";
  if (!link.expiresAt || link.expiresAt.getTime() <= now.getTime()) return "expired";
  return "open";
}

/** The second the link is issued (whole seconds, so the token for it is the same every time it is copied). */
export function issueInstant(now: Date = new Date()): Date {
  return new Date(Math.floor(now.getTime() / 1000) * 1000);
}

/** The token's own end: LINK_MAX_DAYS after it was issued. */
export function linkCapAt(linkIssuedAt: Date): Date {
  return new Date(linkIssuedAt.getTime() + LINK_MAX_DAYS * DAY_MS);
}

/** A new link from `issuedAt` works for `days` (never past its cap). */
export function shareExpiry(issuedAt: Date, days: number): Date {
  return new Date(Math.min(issuedAt.getTime() + clampLinkDays(days) * DAY_MS, linkCapAt(issuedAt).getTime()));
}

/**
 * Extend by `days` from the current end (or from now when it has passed), never past the token's cap. `capped` when the
 * cap cut it short; `changed` is false when the link already works until its cap.
 */
export function extendExpiry(link: { linkIssuedAt: Date; expiresAt: Date | null }, days: number, now: Date = new Date()): { expiresAt: Date; capped: boolean; changed: boolean } {
  const cap = linkCapAt(link.linkIssuedAt).getTime();
  const from = Math.max(link.expiresAt?.getTime() ?? 0, now.getTime());
  const wanted = from + clampLinkDays(days) * DAY_MS;
  const next = Math.min(wanted, cap);
  return { expiresAt: new Date(next), capped: next < wanted, changed: next > (link.expiresAt?.getTime() ?? 0) && next > now.getTime() };
}

/** The setting employer_shortlists.link_days as a whole number of days (1 to 90, else 14). */
export function clampLinkDays(value: unknown): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= LINK_DAYS.min && n <= LINK_DAYS.max ? n : LINK_DAYS.default;
}

const PREVIEW_BOTS = /whatsapp|facebookexternalhit|facebot|telegrambot|slackbot|twitterbot|linkedinbot|googlebot|bingbot|discordbot|skypeuripreview|applebot|redditbot|pinterest|embedly|iframely|vkshare|\bbot\b|crawler|spider|preview/i;

/** Link previews (chat apps, search engines) get a page without candidate data and are not counted as opens. */
export function isLinkPreviewBot(userAgent: string | null | undefined): boolean {
  if (!userAgent?.trim()) return true;
  return PREVIEW_BOTS.test(userAgent);
}

/** Count an open when the same pseudonymous IP did not open the link in the last OPEN_DEDUPE_MINUTES. */
export function shouldRecordOpen(lastOpenAt: Date | null | undefined, now: Date = new Date()): boolean {
  return !lastOpenAt || now.getTime() - lastOpenAt.getTime() >= OPEN_DEDUPE_MINUTES * 60_000;
}

// ---------------------------------------------------------------------------------------------------------------------
// Answers and sharing
// ---------------------------------------------------------------------------------------------------------------------

export type AnswerSummary = { interview: number; maybe: number; notSuitable: number; open: number; total: number };

export function summariseAnswers(items: readonly { decision: EmployerShortlistDecision | null }[]): AnswerSummary {
  const out: AnswerSummary = { interview: 0, maybe: 0, notSuitable: 0, open: 0, total: items.length };
  for (const i of items) {
    if (i.decision === "interview") out.interview++;
    else if (i.decision === "maybe") out.maybe++;
    else if (i.decision === "not_suitable") out.notSuitable++;
    else out.open++;
  }
  return out;
}

/** "Interview 2 · Maybe 1 · Not suitable 0 · Not answered 1". */
export function answerSummaryText(s: AnswerSummary): string {
  return `Interview ${s.interview} · Maybe ${s.maybe} · Not suitable ${s.notSuitable} · Not answered ${s.open}`;
}

type Text = string | null | undefined;

/**
 * Why the shortlist cannot be shared now (empty when it can). `shortlistTexts` (name, message) and each person's
 * `texts` (trade, experience, assessment) are what the employer reads: a phone number or email in any of them blocks
 * sharing until staff edit it out.
 */
export function shareProblems(input: {
  people: readonly { number: number; consented: boolean; texts?: readonly Text[] }[];
  requirementStatus: RequirementStatus;
  shortlistTexts?: readonly Text[];
}): string[] {
  const problems: string[] = [];
  if (!DELIVERING_STATUSES.includes(input.requirementStatus)) problems.push("The requirement must be approved and in delivery (not on hold, filled, cancelled or closed) before a shortlist is shared.");
  if (!input.people.length) problems.push("Add at least one person.");
  const missing = input.people.filter((p) => !p.consented).map((p) => `Candidate ${p.number}`);
  if (missing.length) problems.push(`Confirm that ${listText(missing)} agreed to be put forward to this employer.`);
  if (input.shortlistTexts?.some(contactDetailIn)) problems.push("Remove the phone number or email from the shortlist name or the message to the employer.");
  const withContact = input.people.filter((p) => p.texts?.some(contactDetailIn)).map((p) => `Candidate ${p.number}`);
  if (withContact.length) problems.push(`Remove the phone number or email from the card of ${listText(withContact)} (Edit card).`);
  return problems;
}

function listText(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** The first free "Candidate N" number (numbers are never reused in a shortlist, even after a removal). */
export function nextNumbers(highestEver: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => highestEver + i + 1);
}

// ---------------------------------------------------------------------------------------------------------------------
// Card texts
// ---------------------------------------------------------------------------------------------------------------------

export const NO_TRADE = "Trade not given";

/**
 * The trade on a new card: the first of the worker's own texts (the CV's trade, or the profile's job title, preferred
 * roles and headline) that is not empty and carries no phone number or email, cut to the trade limit. Workers type
 * these, so a text with contact details is skipped (checked before cutting, so a cut cannot hide a number).
 */
export function defaultTrade(candidates: readonly Text[]): string {
  for (const value of candidates) {
    const text = value?.trim();
    if (text && !contactDetailIn(text)) return text.slice(0, SHORTLIST_LIMITS.trade).trim();
  }
  return NO_TRADE;
}

const years = (n: number) => `${n} ${n === 1 ? "year" : "years"}`;

/** The first experience line on a new card (staff edit it). Null when nothing is known. */
export function defaultExperienceSummary(input: { abroadYears?: number | null; indiaYears?: number | null; totalYears?: number | null; totalMonths?: number | null }): string | null {
  const abroad = input.abroadYears ?? 0;
  const india = input.indiaYears ?? 0;
  if (abroad > 0 && india > 0) return `${years(abroad)} abroad and ${years(india)} in India`;
  if (abroad > 0) return `${years(abroad)} abroad`;
  if (india > 0) return `${years(india)} in India`;
  if (input.totalYears && input.totalYears > 0) return `${years(input.totalYears)} of experience`;
  if (input.totalMonths && input.totalMonths > 0) {
    const y = Math.floor(input.totalMonths / 12);
    return y > 0 ? `${years(y)} of experience` : `${input.totalMonths} ${input.totalMonths === 1 ? "month" : "months"} of experience`;
  }
  return null;
}

/**
 * The resume-service details without contact and identity fields, for the employer's CV pack: no phone numbers, email,
 * address, religion, father's name, passport details or declaration (it names the home town). The photo is never
 * passed to the renderer.
 */
export function redactResumeDetails(details: ResumeDetails): ResumeDetails {
  return {
    ...details,
    contactPhone: "",
    alternatePhone: undefined,
    email: undefined,
    permanentAddress: undefined,
    religion: undefined,
    fatherName: undefined,
    passport: {},
    declaration: { include: false },
  };
}

/** venkat-sai-vsg-shl-000123-candidate-3-profile.pdf (never a name). */
export function packFilename(code: string, number: number, level: EmployerShortlistDetailLevel): string {
  const slug = code.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "shortlist";
  return `venkat-sai-${slug}-candidate-${number}-${level === "full" ? "cv-pack" : "profile"}.pdf`;
}

const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i;
const PHONES = [/\+\s?\d(?:[\s-]?\d){7,14}/, /(?<!\d)[6-9]\d{4}[\s-]?\d{5}(?!\d)/, /(?<!\d)[6-9]\d{2}[\s-]\d{3}[\s-]\d{4}(?!\d)/];

/** Staff texts the employer reads must not carry an email or a phone number. Null when the text looks clean. */
export function contactDetailIn(text: string | null | undefined): "email" | "phone" | null {
  if (!text) return null;
  if (EMAIL.test(text)) return "email";
  return PHONES.some((re) => re.test(text)) ? "phone" : null;
}

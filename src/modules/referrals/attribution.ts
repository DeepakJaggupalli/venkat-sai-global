/**
 * Refer a friend for workers: the pure rules of attribution and of the worker's view (client-safe, no server imports).
 *
 * Every CV that arrives with a referral code gets one outcome, checked in this order: the referrer's own number
 * (self_referral), a number we already had a CV for (already_known), over the referrer's monthly limit
 * (monthly_limit), otherwise counted. Only counted CVs keep cv_submissions.referralCode. A worker sees counted friends
 * only, by first name, with a plain stage and the date they applied: never a number, trade, document or reward.
 */
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { ReferralOutcome } from "@/db/schema/referral-attributions";
import type { Locale } from "@/i18n/config";

import { publicReferralStage, referrerFirstName, type PublicReferralStage } from "./schemas";

// ---------------------------------------------------------------------------
// Monthly limit (setting referrals.monthly_limit)
// ---------------------------------------------------------------------------

export const MONTHLY_LIMIT_DEFAULT = 10;
export const MONTHLY_LIMIT_MIN = 1;
export const MONTHLY_LIMIT_MAX = 100;

/** The saved setting as a whole number from 1 to 100; anything unusable falls back to the default (10). */
export function clampMonthlyLimit(value: unknown): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN;
  if (!Number.isFinite(n)) return MONTHLY_LIMIT_DEFAULT;
  return Math.min(MONTHLY_LIMIT_MAX, Math.max(MONTHLY_LIMIT_MIN, Math.trunc(n)));
}

// ---------------------------------------------------------------------------
// Outcome
// ---------------------------------------------------------------------------

export type ReferralFacts = {
  /** The CV carries the referrer's own number. */
  selfReferral: boolean;
  /** Another CV with this number already exists. */
  alreadyKnown: boolean;
  /** Friends already counted for this referrer in the current office month. */
  countedThisMonth: number;
  monthlyLimit: number;
};

/** Precedence: self_referral, already_known, monthly_limit (reached at exactly the limit), counted. */
export function decideReferralOutcome(facts: ReferralFacts): ReferralOutcome {
  if (facts.selfReferral) return "self_referral";
  if (facts.alreadyKnown) return "already_known";
  if (facts.countedThisMonth >= facts.monthlyLimit) return "monthly_limit";
  return "counted";
}

// ---------------------------------------------------------------------------
// Worker pages and sharing
// ---------------------------------------------------------------------------

export const WORKER_REFERRALS_PATH = "/talent/refer";

/** Most friends one worker page lists (newest first; the counts cover everyone). */
export const WORKER_FRIENDS_LIMIT = 100;

/** The refer page behind a worker's private check-in link, optionally in a language. */
export function checkinReferralPath(code: string, locale?: Locale): string {
  return `/checkin/${code}/refer${locale ? `?lang=${locale}` : ""}`;
}

/** wa.me link that lets the worker pick the chat or group (no number); the text is already in their language. */
export function workerShareHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** One counted friend as the worker sees them. */
export type WorkerReferralItem = {
  /** "Ravi" (never the surname). */
  firstName: string;
  stage: PublicReferralStage;
  /** YYYY-MM-DD in the office time zone. */
  appliedOn: string;
};

/** Calendar date (YYYY-MM-DD) of a moment in a time zone; Asia/Kolkata when the zone is unknown. */
function dayIn(at: Date, timeZone: string): string {
  const format = (zone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  try {
    return format(timeZone);
  } catch {
    return format("Asia/Kolkata");
  }
}

export function toWorkerReferralItem(row: { name: string; status: CvSubmissionStatus; createdAt: Date }, timeZone = "Asia/Kolkata"): WorkerReferralItem {
  return { firstName: referrerFirstName(row.name), stage: publicReferralStage(row.status), appliedOn: dayIn(row.createdAt, timeZone) };
}

/** What a worker sees on their refer page: their link (null until they ask for it) and the friends who counted. */
export type WorkerReferralView = {
  link: { code: string; url: string; active: boolean } | null;
  items: WorkerReferralItem[];
  counts: { applied: number; placed: number; thisMonth: number };
  monthlyLimit: number;
};

/** Result of the "Get my link" actions (the share text is already translated and encoded). */
export type WorkerLinkResult = { code: string; url: string; whatsappHref: string };

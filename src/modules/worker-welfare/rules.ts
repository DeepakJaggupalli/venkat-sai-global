/**
 * Worker insurance and emergencies: constants and pure rules (client-safe: type-only schema imports).
 *
 * Nothing here decides who must buy which policy or attend PDOT: staff record what was done, and the official
 * eMigrate, PBBY and PDOT pages are linked instead (src/modules/seo-landing/content/before-you-fly.ts).
 */
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { EmergencyCaseKind, EmergencyCaseStatus } from "@/db/schema/worker-welfare";

import type { PolicyState } from "./labels";

export const WELFARE_FEATURE = "ops.worker_welfare" as const;
export const WELFARE_REMINDERS_FEATURE = "ops.welfare_reminders" as const;
export const WELFARE_CARD_FEATURE = "talent.welfare_card" as const;
export const EMERGENCIES_FEATURE = "ops.emergencies" as const;
export const EMERGENCY_FROM_HELP_FEATURE = "ops.emergency_from_help" as const;
export const EMERGENCY_ALERTS_FEATURE = "ops.emergency_alerts" as const;

export const WELFARE_PATH = "/admin/welfare";
export const EMERGENCIES_PATH = "/admin/emergencies";

/** Welfare cards and the list; writes on mobilisations. CV writes also need candidates.manage. */
export const WELFARE_PERMISSION = "recruitment.mobilisation" as const;
export const EMERGENCY_PERMISSION = "candidates.manage" as const;

export const WARNING_DAYS_SETTING = "welfare.insurance_warning_days" as const;
export const STALE_HOURS_SETTING = "emergencies.stale_hours" as const;
/** Same bounds as the settings catalog (used when a stored value is out of range). */
export const WARNING_DAYS = { default: 30, min: 1, max: 120 } as const;
export const STALE_HOURS = { default: 24, min: 2, max: 168 } as const;

/** The welfare list also shows policies that ended this many days ago (then they drop off). */
export const ENDED_LOOKBACK_DAYS = 30;
/** Rows per list tab. */
export const LIST_LIMIT = 200;
/** Lines in one staff digest (the rest is counted). */
export const DIGEST_MAX_LINES = 20;

/** CV stages that show the welfare card and accept edits: Selected to Departed (the medical and visa tracker's). */
export const WELFARE_CV_STATUSES = ["selected", "medical", "visa", "ticket", "departed"] as const satisfies readonly CvSubmissionStatus[];
/** CV stages where a missing policy is listed (travel is close or done). */
export const POLICY_EXPECTED_CV_STATUSES = ["ticket", "departed"] as const satisfies readonly CvSubmissionStatus[];
/** Mobilisation stages where a missing policy is listed. */
export const POLICY_EXPECTED_MOBILISATION_STATUSES = ["emigration_clearance", "travel_booked", "departed", "arrived"] as const;

export function isWelfareCvStatus(status: CvSubmissionStatus): boolean {
  return (WELFARE_CV_STATUSES as readonly string[]).includes(status);
}

/** A setting value kept inside its catalog bounds. */
export function clampSetting(value: unknown, bounds: { default: number; min: number; max: number }): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : Number(value);
  if (!Number.isFinite(n)) return bounds.default;
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(n)));
}

const DAY_MS = 86_400_000;

/** Whole days from one YYYY-MM-DD to another (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** YYYY-MM-DD plus whole days. */
export function addDaysIso(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** none (no number and no end date) · ended (end date before today) · ending (within the warning days) · active. */
export function policyState(policy: { policyNumber: string | null; policyEndsOn: string | null } | null, today: string, warningDays: number): PolicyState {
  if (!policy || (!policy.policyNumber && !policy.policyEndsOn)) return "none";
  if (!policy.policyEndsOn) return "active";
  const left = daysBetween(today, policy.policyEndsOn);
  if (left < 0) return "ended";
  return left <= warningDays ? "ending" : "active";
}

/** "•••• 1234": the worker sees only the last 4 characters of the policy number. */
export function maskPolicyNumber(value: string | null): string | null {
  if (!value) return null;
  const clean = value.replace(/\s+/g, "");
  return clean.length <= 4 ? "••••" : `•••• ${clean.slice(-4)}`;
}

/** An open case with no update for longer than `hours` (closed cases are never stale). */
export function isStale(c: { status: EmergencyCaseStatus; lastUpdateAt: Date }, now: Date, hours: number): boolean {
  return c.status !== "closed" && now.getTime() - c.lastUpdateAt.getTime() > hours * 3_600_000;
}

/** One stale reminder per stale period: never before, or the last reminder is older than the last update + period. */
export function staleReminderDue(c: { status: EmergencyCaseStatus; lastUpdateAt: Date; staleAlertedAt: Date | null }, now: Date, hours: number): boolean {
  if (!isStale(c, now, hours)) return false;
  return !c.staleAlertedAt || c.staleAlertedAt < c.lastUpdateAt || now.getTime() - c.staleAlertedAt.getTime() > hours * 3_600_000;
}

/** Data category of a case read in the data access log. */
export function caseDataCategory(kind: EmergencyCaseKind): string {
  if (kind === "hospital" || kind === "death") return "health";
  if (kind === "legal") return "legal";
  return "welfare";
}

/** Insurer helpline as a link: tel: for a number, mailto: for an email, the URL itself for https; otherwise none. */
export function helplineHref(value: string | null): string | null {
  if (!value) return null;
  const v = value.trim();
  if (/^https:\/\/\S+$/i.test(v)) return v;
  const email = v.match(/[^\s@:]+@[^\s@]+\.[a-z]{2,}/i);
  if (email) return `mailto:${email[0]}`;
  const phone = v.match(/\+?\d[\d\s()-]{5,}\d/);
  if (phone) {
    const digits = phone[0].replace(/\D/g, "");
    return `tel:${phone[0].trim().startsWith("+") ? "+" : ""}${digits}`;
  }
  return null;
}

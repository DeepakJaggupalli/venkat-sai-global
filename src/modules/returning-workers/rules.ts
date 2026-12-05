/**
 * Returning workers: constants, English admin labels and the pure rules (client-safe; imports only types from the
 * schema, so client components do not pull in Drizzle). Worker-facing words live in the `worker-return` catalogue
 * (en/hi/te). rules.test.ts checks that the label maps cover the schema enums.
 */
import type { Tone } from "@/components/shared/tones";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { SkillAssessmentResult } from "@/db/schema/training";
import type { WorkerReturnOutcome, WorkerReturnSource, WorkerReturnStaffOutcome, WorkerReturnStatus } from "@/db/schema/worker-returns";
import { displayFirstName } from "@/modules/family-contacts/rules";
import { addDays } from "@/modules/training/rules";

/** The staff list (Command Centre). */
export const RETURNING_PATH = "/admin/returning-workers";
/** The worker's page in the People Portal (reached from the home card; no menu item). */
export const NEXT_JOB_PATH = "/talent/next-job";

export const MAX_COUNTRIES = 5;
export const MAX_TRADES = 3;
export const MAX_TRADE_LENGTH = 80;
export const WORKER_NOTE_MAX = 500;
export const STAFF_NOTE_MAX = 1000;
/** Open rows nobody touched for this long are closed as "expired" by the daily task. */
export const STALE_DAYS = 365;
/** Closed rows are deleted this long after they were closed. */
export const CLOSED_KEEP_DAYS = 365;
/** Setting returning_workers.remind_days_before: default and bounds (0 = no reminders). */
export const REMIND_DAYS_DEFAULT = 45;
export const REMIND_DAYS_MAX = 120;
/** The list's "available" and "coming back" views are capped; closed rows show the latest only. */
export const OPEN_LIST_LIMIT = 300;
export const CLOSED_LIST_LIMIT = 100;

const DAY_MS = 86_400_000;

/** What the worker (or staff) reports: back in India and looking for work, or still abroad until a contract end. */
export const RETURN_SITUATIONS = ["back", "abroad"] as const;
export type ReturnSituation = (typeof RETURN_SITUATIONS)[number];

/** Tabs of the staff list. "coming" = still abroad with a recorded contract end. */
export const RETURN_TABS = ["available", "coming", "closed"] as const;
export type ReturnTab = (typeof RETURN_TABS)[number];

export const TAB_LABELS = {
  available: "Available",
  coming: "Coming back",
  closed: "Closed",
} as const satisfies Record<ReturnTab, string>;

export const STATUS_LABELS = {
  abroad: "Abroad",
  available: "Back and looking for work",
  closed: "Closed",
} as const satisfies Record<WorkerReturnStatus, string>;

export const STATUS_TONE = {
  abroad: "info",
  available: "success",
  closed: "neutral",
} as const satisfies Record<WorkerReturnStatus, Tone>;

export const SOURCE_LABELS = {
  talent_portal: "People Portal",
  staff: "Recorded by staff",
} as const satisfies Record<WorkerReturnSource, string>;

/** Outcomes staff choose when they close a row (copy of the schema enum: rules.test.ts keeps them equal). */
export const STAFF_OUTCOME_LABELS = {
  redeployed: "Redeployed: a new job through us",
  not_looking: "Not looking for work",
  found_elsewhere: "Found work elsewhere",
  unreachable: "Could not reach the worker",
  other: "Other",
} as const satisfies Record<WorkerReturnStaffOutcome, string>;
export const STAFF_OUTCOME_VALUES = Object.keys(STAFF_OUTCOME_LABELS) as [WorkerReturnStaffOutcome, ...WorkerReturnStaffOutcome[]];

export const OUTCOME_LABELS = {
  ...STAFF_OUTCOME_LABELS,
  expired: "Closed after a year without news",
} as const satisfies Record<WorkerReturnOutcome, string>;

/** Results of a Venkat Sai assessment in the work history (labelled as our own assessment, never a certification). */
export const ASSESSMENT_RESULT_LABELS = {
  pending: "Result pending",
  pass: "Pass",
  fail: "Fail",
  retest: "Retest",
} as const satisfies Record<SkillAssessmentResult, string>;

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

export type DateField = "availableFrom" | "returnedOn" | "contractEndsOn";

/**
 * Dates a report may carry, as YYYY-MM-DD around today: the first working day from 30 days ago to a year ahead, the
 * day of return up to today, and a contract end from 60 days ago (a worker who is late telling us) to two years ahead.
 */
export function dateBounds(today: string): { availableFrom: { min: string; max: string }; returnedOn: { max: string }; contractEndsOn: { min: string; max: string } } {
  return {
    availableFrom: { min: addDays(today, -30), max: addDays(today, 365) },
    returnedOn: { max: today },
    contractEndsOn: { min: addDays(today, -60), max: addDays(today, 730) },
  };
}

/**
 * The date fields that are out of range for the situation (empty = fine). Only the fields the situation uses are
 * checked; the service stores null for the others. A return or a contract end before the travel date is refused.
 */
export function checkDates(
  input: { situation: ReturnSituation; availableFrom?: string | null; returnedOn?: string | null; contractEndsOn?: string | null },
  today: string,
  departedOn: string | null,
): DateField[] {
  const b = dateBounds(today);
  const bad: DateField[] = [];
  if (input.situation === "back") {
    const from = input.availableFrom;
    if (!from || from < b.availableFrom.min || from > b.availableFrom.max) bad.push("availableFrom");
    const back = input.returnedOn;
    if (back && (back > b.returnedOn.max || (departedOn !== null && back < departedOn))) bad.push("returnedOn");
  } else {
    const ends = input.contractEndsOn;
    if (!ends || ends < b.contractEndsOn.min || ends > b.contractEndsOn.max || (departedOn !== null && ends <= departedOn)) bad.push("contractEndsOn");
  }
  return bad;
}

/** YYYY-MM-DD of an instant in UTC (dates of timestamps for the retention rules). */
function isoDay(at: Date): string {
  return at.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Placements (CV journeys with one phone number)
// ---------------------------------------------------------------------------

export type PhoneCv = { id: string; status: CvSubmissionStatus; createdAt: Date; statusChangedAt: Date | null };

/** When the worker travelled: the stage change to Departed (or when the row was made, for imported rows). */
export function departedAt(cv: Pick<PhoneCv, "createdAt" | "statusChangedAt">): Date {
  return cv.statusChangedAt ?? cv.createdAt;
}

/** The placement a return belongs to: the latest Departed CV of the phone number (null = never placed by us). */
export function latestDeparted<T extends PhoneCv>(cvs: readonly T[]): T | null {
  let latest: T | null = null;
  for (const cv of cvs) {
    if (cv.status !== "departed") continue;
    if (!latest || departedAt(cv) > departedAt(latest) || (departedAt(cv).getTime() === departedAt(latest).getTime() && cv.id > latest.id)) latest = cv;
  }
  return latest;
}

/** Other CVs of the same number made after the placement's travel date, newest first (the redeploy candidates). */
export function newerApplications<T extends PhoneCv>(cvs: readonly T[], placement: PhoneCv): T[] {
  const since = departedAt(placement);
  return cvs.filter((cv) => cv.id !== placement.id && cv.createdAt > since).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/**
 * The later application "Mark redeployed" suggests (newest first, as newerApplications gives them): one that already
 * travelled, else one still in progress. An application we turned down never means a new job through us.
 */
export function redeploySuggestion<T extends Pick<PhoneCv, "status">>(newer: readonly T[]): T | null {
  return newer.find((cv) => cv.status === "departed") ?? newer.find((cv) => cv.status !== "not_suitable") ?? null;
}

/** A new CV journey already under way (not departed, not turned down): the worker is in the normal process again. */
export function activeNewJourney<T extends PhoneCv>(cvs: readonly T[], placement: PhoneCv): T | null {
  return newerApplications(cvs, placement).find((cv) => cv.status !== "departed" && cv.status !== "not_suitable") ?? null;
}

// ---------------------------------------------------------------------------
// State changes
// ---------------------------------------------------------------------------

export type ReturnState = { status: WorkerReturnStatus; contractEndsOn: string | null } | null;

export type ReportDecision = {
  status: Extract<WorkerReturnStatus, "available" | "abroad">;
  /** The row moves to available now: availableSince is set (list order, one alert per report). */
  becameAvailable: boolean;
  /** Staff get the "worker back" alert (worker reports only). */
  alert: boolean;
  /** The contract-end reminder must go out again (new date, or newly abroad). */
  resetReminder: boolean;
  /** A closed row opens again: outcome, closedAt, closedBy and the new CV link are cleared together. */
  reopened: boolean;
};

function decide(current: ReturnState, situation: ReturnSituation, contractEndsOn: string | null): ReportDecision {
  const status = situation === "back" ? "available" : "abroad";
  const becameAvailable = status === "available" && current?.status !== "available";
  const resetReminder = status === "abroad" && (current?.status !== "abroad" || current.contractEndsOn !== contractEndsOn);
  return { status, becameAvailable, alert: false, resetReminder, reopened: current?.status === "closed" };
}

/**
 * A worker's report from the People Portal against the row saved for their placement (null = none yet). Staff are
 * alerted only when the row becomes available (from none, abroad or closed): a second report that changes only
 * preferences sends nothing. A worker who already started a new CV journey is sent to it instead.
 */
export function decideWorkerReport(current: ReturnState, situation: ReturnSituation, opts: { contractEndsOn: string | null; newJourney: boolean }): ReportDecision | "new_journey" {
  if (opts.newJourney) return "new_journey";
  const decision = decide(current, situation, opts.contractEndsOn);
  return { ...decision, alert: decision.becameAvailable };
}

/** Staff record the same after a call: the same states, never an alert (staff already know). */
export function decideStaffSave(current: ReturnState, situation: ReturnSituation, contractEndsOn: string | null): ReportDecision {
  return decide(current, situation, contractEndsOn);
}

// ---------------------------------------------------------------------------
// Daily task
// ---------------------------------------------------------------------------

/** The setting as a usable number of days: 0 to 120, the default when the stored value is not a whole number in range. */
export function remindDaysFrom(value: unknown): number {
  // Number(null) and Number("") are 0: a missing value must not switch reminders off.
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  return Number.isInteger(n) && n >= 0 && n <= REMIND_DAYS_MAX ? n : REMIND_DAYS_DEFAULT;
}

/**
 * The contract-end reminder is due once per recorded date: the row is abroad, not reminded for this date yet, and the
 * date is between today and `days` ahead (inclusive). `days` 0 switches reminders off.
 */
export function dueForReminder(row: { status: WorkerReturnStatus; contractEndsOn: string | null; remindedAt: Date | null }, today: string, days: number): boolean {
  if (days <= 0 || row.status !== "abroad" || !row.contractEndsOn || row.remindedAt) return false;
  return row.contractEndsOn >= today && row.contractEndsOn <= addDays(today, days);
}

/**
 * An open row nobody touched for STALE_DAYS is closed as "expired": an available row, or an abroad row whose contract
 * ended at least STALE_DAYS ago (an abroad row with a contract still running is kept however old it is).
 */
export function staleVerdict(row: { status: WorkerReturnStatus; updatedAt: Date; contractEndsOn: string | null }, now: Date): boolean {
  const cutoff = staleCutoff(now);
  if (row.status === "closed" || row.updatedAt > cutoff.at) return false;
  if (row.status === "available") return true;
  return row.contractEndsOn !== null && row.contractEndsOn <= cutoff.day;
}

/** STALE_DAYS before now: the instant compared with updatedAt, and its UTC day compared with a contract end (the SQL filter uses both). */
export function staleCutoff(now: Date): { at: Date; day: string } {
  const at = new Date(now.getTime() - STALE_DAYS * DAY_MS);
  return { at, day: isoDay(at) };
}

/** Closed rows are deleted CLOSED_KEEP_DAYS after closing; the SQL delete uses the same cutoff. */
export function closedRetentionCutoff(now: Date): Date {
  return new Date(now.getTime() - CLOSED_KEEP_DAYS * DAY_MS);
}

export function retentionDue(closedAt: Date | null, now: Date): boolean {
  return closedAt !== null && closedAt <= closedRetentionCutoff(now);
}

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------

/** "5 Jan 2027": a date-only value in the admin's English format (UTC, so the day never shifts). */
export function shortDate(isoDate: string): string {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00.000Z`));
}

/** The badge on a matched CV: an open return of the same worker. */
export type ReturningFlag = { returnId: string; status: Extract<WorkerReturnStatus, "available" | "abroad">; label: string };

/** "Back · available now", "Back · from 5 Jan 2027" or "Abroad · contract ends 1 Mar 2027"; null for a closed row. */
export function returningFlagFor(row: { id: string; status: WorkerReturnStatus; availableFrom: string | null; contractEndsOn: string | null }, today: string): ReturningFlag | null {
  if (row.status === "available") {
    const label = !row.availableFrom || row.availableFrom <= today ? "Back · available now" : `Back · from ${shortDate(row.availableFrom)}`;
    return { returnId: row.id, status: "available", label };
  }
  if (row.status === "abroad") {
    return { returnId: row.id, status: "abroad", label: row.contractEndsOn ? `Abroad · contract ends ${shortDate(row.contractEndsOn)}` : "Abroad" };
  }
  return null;
}

/** Sort helper for matches: available returning workers first, everyone else keeps their order (use a stable sort). */
export function compareReturning(a: ReturningFlag | null | undefined, b: ReturningFlag | null | undefined): number {
  const rank = (flag: ReturningFlag | null | undefined) => (flag?.status === "available" ? 0 : 1);
  return rank(a) - rank(b);
}

/** "Ends in 20 days", "Ends today", "Ended 3 days ago". */
export function contractEndText(contractEndsOn: string, today: string): string {
  const days = Math.round((Date.parse(`${contractEndsOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
  if (days === 0) return "Ends today";
  if (days > 0) return `Ends in ${days} ${days === 1 ? "day" : "days"}`;
  return `Ended ${-days} ${days === -1 ? "day" : "days"} ago`;
}

export function placementsText(count: number): string {
  return `Placed by us ${count} ${count === 1 ? "time" : "times"}`;
}

/**
 * The WhatsApp text staff send a returning worker: first name and trade only (no phone, no notes), the requirements
 * page when it is switched on. Plain sentences, no promises.
 */
export function welcomeBackText(name: string, trade: string, requirementsUrl: string | null): string {
  const first = displayFirstName(name);
  const lines = [
    `${first ? `Hello ${first},` : "Hello,"} this is Venkat Sai Global. Welcome back. We placed you abroad as ${trade.trim() || "a skilled worker"}.`,
    "Are you looking for a new job? Tell us when you can start and which countries you would like to work in.",
  ];
  if (requirementsUrl) lines.push(`Current requirements: ${requirementsUrl}`);
  return lines.join("\n");
}

/**
 * Monthly salary check for workers abroad: constants, English admin labels and the pure rules (client-safe: no server
 * imports). The one value taken from the schema is SALARY_CHECK_PROBLEM_ANSWERS, the shared list of problem answers
 * (the employer scorecard uses the same list); everything else from the schema is a type. Worker-facing words live in
 * the `worker-salary` catalogue (en/hi/te). rules.test.ts keeps the label maps equal to the schema enums.
 *
 * Months are calendar months written as their first day, "YYYY-MM-01" (the column is a date).
 */
import { intlLocale } from "@/components/jobs/labels";
import type { Tone } from "@/components/shared/tones";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { EmployerWatchReason } from "@/db/schema/employer-watch";
import { SALARY_CHECK_PROBLEM_ANSWERS, type SalaryCheckAnswer, type SalaryCheckOutcome, type SalaryCheckSource, type SalaryCheckStatus } from "@/db/schema/salary-checks";
import type { WorkerReturnStatus } from "@/db/schema/worker-returns";
import { displayFirstName } from "@/modules/family-contacts/rules";

/** The staff queue (Command Centre). Tabs: ?show=problems|send|waiting|resolved|employers, filter ?org=<id>. */
export const SALARY_CHECKS_PATH = "/admin/checkins/salary";

/** The worker's salary page: a sub-page of their private check-in link (any check-in code of the CV works). */
export function salaryLinkPath(code: string, lang?: string | null): string {
  return `/checkin/${code}/salary${lang ? `?lang=${lang}` : ""}`;
}

/** The People Portal home card (the notification links here). */
export const PORTAL_SALARY_ANCHOR = "/talent#salary-check";

/** A waiting month closes as "no answer" this many days after it was asked. */
export const ANSWER_DAYS = 35;
/** Rows are deleted this many months after their salary month (open items are kept until resolved). */
export const KEEP_MONTHS = 24;
/** Setting salary_checks.day_of_month: default and bounds (28, so every month has the day). */
export const DAY_DEFAULT = 15;
export const DAY_MAX = 28;
/** Setting salary_checks.max_months: default and bounds. */
export const MAX_MONTHS_DEFAULT = 24;
export const MAX_MONTHS_MAX = 60;
export const COMMENT_MAX = 500;
export const STAFF_NOTE_MAX = 1000;
/** The By employer tab counts the last 12 salary months. */
export const EMPLOYER_WINDOW_MONTHS = 12;
export const OPEN_LIST_LIMIT = 300;
export const RESOLVED_LIST_LIMIT = 100;
/** CVs looked at per batch by the daily task. */
export const TASK_BATCH = 500;
/** Months shown as a short history on a queue row, and on the CV page card. */
export const ROW_HISTORY_MONTHS = 6;
export const CV_HISTORY_LIMIT = 24;

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------
// Labels (English, Command Centre)
// ---------------------------------------------------------------------------

export const SALARY_ANSWER_LABELS = {
  on_time: "Full salary on time",
  late: "Paid late",
  not_paid: "Not paid",
  paid_less: "Paid less",
} as const satisfies Record<SalaryCheckAnswer, string>;
export const SALARY_ANSWER_VALUES = Object.keys(SALARY_ANSWER_LABELS) as [SalaryCheckAnswer, ...SalaryCheckAnswer[]];

/** The English words the worker picked (staff alerts quote them). */
export const SALARY_ANSWER_WORDS = {
  on_time: "Yes, full salary on time",
  late: "Yes, but it came late",
  not_paid: "No, not paid yet",
  paid_less: "I was paid less",
} as const satisfies Record<SalaryCheckAnswer, string>;

export const SALARY_STATUS_LABELS = {
  waiting: "Waiting for an answer",
  ok: "On time",
  open: "Open",
  resolved: "Resolved",
  no_answer: "No answer",
} as const satisfies Record<SalaryCheckStatus, string>;

export const SALARY_OUTCOME_LABELS = {
  paid: "Paid in full after we followed up",
  partly_paid: "Partly paid",
  still_unpaid: "Still not paid",
  no_problem: "Checked: no real problem",
  worker_declined: "The worker asked us not to act",
} as const satisfies Record<SalaryCheckOutcome, string>;
export const SALARY_OUTCOME_VALUES = Object.keys(SALARY_OUTCOME_LABELS) as [SalaryCheckOutcome, ...SalaryCheckOutcome[]];

export const SALARY_SOURCE_LABELS = {
  checkin: "Check-in link",
  portal: "People Portal",
  staff: "Recorded by staff",
} as const satisfies Record<SalaryCheckSource, string>;

export const SALARY_TABS = ["problems", "send", "waiting", "resolved", "employers"] as const;
export type SalaryTab = (typeof SALARY_TABS)[number];

export const SALARY_TAB_LABELS = {
  problems: "Problems",
  send: "To send",
  waiting: "Sent, no answer yet",
  resolved: "Resolved",
  employers: "By employer",
} as const satisfies Record<SalaryTab, string>;

export function salaryTabHref(tab: SalaryTab, organizationId?: string | null): string {
  return `${SALARY_CHECKS_PATH}?show=${tab}${organizationId ? `&org=${organizationId}` : ""}`;
}

// ---------------------------------------------------------------------------
// Answers and state changes
// ---------------------------------------------------------------------------

/** Late, not paid and paid less open an item for staff. */
export function isSalaryProblem(answer: SalaryCheckAnswer | null | undefined): boolean {
  return (SALARY_CHECK_PROBLEM_ANSWERS as readonly string[]).includes(answer ?? "");
}

/** A month that counts as a problem: a problem answer that staff did not close as "no real problem". */
export function isProblemMonth(row: { answer: SalaryCheckAnswer | null; outcome?: SalaryCheckOutcome | null }): boolean {
  return isSalaryProblem(row.answer) && row.outcome !== "no_problem";
}

export function statusForAnswer(answer: SalaryCheckAnswer): Extract<SalaryCheckStatus, "ok" | "open"> {
  return isSalaryProblem(answer) ? "open" : "ok";
}

/**
 * Staff record what the worker said on a call: a waiting or unanswered month takes the answer; an on-time month can
 * become a problem (a later call found one); anything else is reported back (an open item is resolved instead, and
 * resolved items are never reopened).
 */
export function decideStaffAnswer(status: SalaryCheckStatus, answer: SalaryCheckAnswer): "set" | "escalate" | "already_answered" {
  if (status === "waiting" || status === "no_answer") return "set";
  return status === "ok" && isSalaryProblem(answer) ? "escalate" : "already_answered";
}

/** The watch-list reason a salary problem suggests: late pay, or unpaid wages for not paid and paid less. */
export function watchReasonFor(answer: SalaryCheckAnswer | null | undefined): Extract<EmployerWatchReason, "late_pay" | "unpaid_wages"> | null {
  if (answer === "late") return "late_pay";
  return isSalaryProblem(answer) ? "unpaid_wages" : null;
}

export type SalarySummary = { status: SalaryCheckStatus; answer: SalaryCheckAnswer | null };
export type SalaryBadgeView = { label: string; tone: Tone };

/** The badge of one month: the answer once given (neutral when resolved), otherwise the waiting / no-answer state. */
export function salaryBadge(summary: SalarySummary): SalaryBadgeView {
  if (!summary.answer || summary.status === "waiting" || summary.status === "no_answer") {
    return { label: SALARY_STATUS_LABELS[summary.status], tone: summary.status === "waiting" ? "info" : "neutral" };
  }
  const label = SALARY_ANSWER_LABELS[summary.answer];
  if (summary.status === "resolved") return { label, tone: "neutral" };
  if (summary.answer === "on_time") return { label, tone: "success" };
  return { label, tone: summary.answer === "late" ? "warning" : "danger" };
}

/**
 * Problem months in a row ending with `month` (that month included): a month without an answer, an on-time month, a
 * month closed as "no real problem" or a missing month ends the run.
 */
export function problemStreak(history: readonly { month: string; answer: SalaryCheckAnswer | null; outcome?: SalaryCheckOutcome | null }[], month: string): number {
  const byMonth = new Map(history.map((h) => [h.month, h]));
  let streak = 0;
  for (let m = month; ; m = addMonths(m, -1)) {
    const row = byMonth.get(m);
    if (!row || !isProblemMonth(row)) return streak;
    streak += 1;
  }
}

// ---------------------------------------------------------------------------
// Months
// ---------------------------------------------------------------------------

const MONTH_PARAM = /^(\d{4})-(\d{2})$/;

/** The month a calendar day (YYYY-MM-DD) is in, as YYYY-MM-01. */
export function monthStart(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`;
}

/** A month `n` months later (negative = earlier). */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const index = y * 12 + (m - 1) + n;
  return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}-01`;
}

/** Whole months from `from` to `to` (0 for the same month; negative when `to` is earlier). */
export function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number) as [number, number];
  const [ty, tm] = to.split("-").map(Number) as [number, number];
  return (ty - fy) * 12 + (tm - fm);
}

/** "2026-11-01" → "2026-11" (the value forms post). */
export function toMonthParam(month: string): string {
  return month.slice(0, 7);
}

/** "2026-11" → "2026-11-01"; null for anything that is not a real month. */
export function fromMonthParam(value: string | null | undefined): string | null {
  const match = MONTH_PARAM.exec(value ?? "");
  if (!match) return null;
  const month = Number(match[2]);
  return Number(match[1]) >= 2000 && month >= 1 && month <= 12 ? `${match[1]}-${match[2]}-01` : null;
}

/**
 * The month to ask about on a given office day: the month before, once the day of the month has reached the setting
 * (so a missed day catches up the next day); null earlier in the month.
 */
export function askMonthFor(today: string, day: number): string | null {
  return Number(today.slice(8, 10)) >= day ? addMonths(monthStart(today), -1) : null;
}

/**
 * The first month asked about: the first FULL calendar month after travel (the day-30 safety check-in already asks
 * about the first pay). A worker who travelled on the 1st works that whole month.
 */
export function firstSalaryMonth(departedOn: string): string {
  const month = monthStart(departedOn);
  return departedOn.slice(8, 10) === "01" ? month : addMonths(month, 1);
}

/** The month is asked about for a placement: from the first full month, for at most `maxMonths` months. */
export function salaryMonthDue(departedOn: string, month: string, maxMonths: number): boolean {
  const n = monthsBetween(firstSalaryMonth(departedOn), month);
  return n >= 0 && n < maxMonths;
}

export const STOP_REASONS = ["not_departed", "no_checkin", "later_placement", "back", "contract_ended", "not_yet", "max_months"] as const;
export type StopReason = (typeof STOP_REASONS)[number];

/** Why a placement is not asked about a month (the CV page card). */
export const STOP_REASON_TEXT = {
  not_departed: "Not asked: the CV is not at the Departed stage.",
  no_checkin: "Not asked yet: the worker has had no safety check-in, so there is no private link to send.",
  later_placement: "Stopped: a later placement with the same phone number is asked instead.",
  back: "Stopped: the worker is back (Returning workers shows them available or closed).",
  contract_ended: "Stopped: the recorded contract end has passed.",
  not_yet: "Not asked yet: it starts with the first full calendar month after travel.",
  max_months: "Stopped: asked for as many months as Settings allows.",
} as const satisfies Record<StopReason, string>;

/**
 * The first rule that stops asking about `month` for a placement, in this order: not Departed, no check-in, a later
 * placement of the same phone, the worker is back (a return available or closed), the recorded contract ended before
 * the month, the month is before the first full month, or past the setting's number of months. Null = it is asked.
 */
export function salaryStopReason(input: {
  cvStatus: CvSubmissionStatus;
  hasCheckin: boolean;
  isLatestPlacement: boolean;
  returnStatus: WorkerReturnStatus | null;
  contractEndsOn: string | null;
  departedOn: string;
  month: string;
  maxMonths: number;
}): StopReason | null {
  if (input.cvStatus !== "departed") return "not_departed";
  if (!input.hasCheckin) return "no_checkin";
  if (!input.isLatestPlacement) return "later_placement";
  if (input.returnStatus === "available" || input.returnStatus === "closed") return "back";
  if (input.contractEndsOn && input.contractEndsOn < input.month) return "contract_ended";
  const n = monthsBetween(firstSalaryMonth(input.departedOn), input.month);
  if (n < 0) return "not_yet";
  return n >= input.maxMonths ? "max_months" : null;
}

/** "November 2026" in the worker's language (month names come from Intl, not the catalogue). */
export function monthLabel(month: string, locale: string = "en"): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month.slice(0, 7)}-01T00:00:00.000Z`));
}

/** "Nov 2026" for short history lines (English, Command Centre). */
export function shortMonthLabel(month: string): string {
  return new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${month.slice(0, 7)}-01T00:00:00.000Z`));
}

// ---------------------------------------------------------------------------
// Settings and the daily task
// ---------------------------------------------------------------------------

function wholeNumber(value: unknown): number {
  // Number(null) and Number("") are 0: a missing value must fall back to the default, not to 0.
  return typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
}

/** Setting salary_checks.day_of_month as a usable day: 1 to 28, else the default. */
export function clampDay(value: unknown): number {
  const n = wholeNumber(value);
  return Number.isInteger(n) && n >= 1 && n <= DAY_MAX ? n : DAY_DEFAULT;
}

/** Setting salary_checks.max_months as a usable number: 1 to 60, else the default. */
export function clampMaxMonths(value: unknown): number {
  const n = wholeNumber(value);
  return Number.isInteger(n) && n >= 1 && n <= MAX_MONTHS_MAX ? n : MAX_MONTHS_DEFAULT;
}

/** Waiting rows asked at or before this instant close as "no answer". */
export function unansweredCutoff(now: Date): Date {
  return new Date(now.getTime() - ANSWER_DAYS * DAY_MS);
}

/** Rows whose salary month is before this month are deleted (unless still open). */
export function retentionMonth(today: string): string {
  return addMonths(monthStart(today), -KEEP_MONTHS);
}

// ---------------------------------------------------------------------------
// WhatsApp text (English: staff send it)
// ---------------------------------------------------------------------------

/** The message staff send with the private link: the first name and the month only, the link at the end. */
export function salaryCheckText(name: string, monthText: string, url: string): string {
  const first = displayFirstName(name);
  return `${first ? `Hello ${first},` : "Hello,"} this is Venkat Sai. Did you receive your full salary for ${monthText} on time? Please tell us with one tap (only our team sees your answer): ${url}`;
}

/** The prefilled WhatsApp text a worker sends the office about a salary problem (English: our team reads it). */
export function officeSalaryMessage(monthText: string): string {
  return `Hello Venkat Sai, I have a problem with my salary for ${monthText} (from my salary check).`;
}

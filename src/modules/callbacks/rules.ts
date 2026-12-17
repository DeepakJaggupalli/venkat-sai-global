import type { CallbackLanguage, CallbackOutcome, CallbackStatus, CallbackTimeWindow, CallbackTopic } from "@/db/schema/callback-requests";

/**
 * Pure rules of "Request a call back" (client-safe, no I/O): office call windows in India time, queue tabs and what a
 * logged call does to a request. Times are India Standard Time (UTC+5:30, no daylight saving); the office calls
 * Monday to Saturday.
 */

export const CALLBACK_PATH = "/call-back";
export const CALLBACK_ADMIN_PATH = "/admin/call-backs";
/** Queue, outcomes, tasks and CVs. Revealing the number also needs candidates.view_contact; the lead link leads.manage. */
export const CALLBACK_PERMISSION = "candidates.manage" as const;

export const CALLBACK_NAME_MAX = 120;
export const CALLBACK_NOTE_MAX = 1000;
export const CALLBACK_TRADE_MAX = 120;
/** A request closes by itself when this many calls were logged and the last one was not answered. */
export const CALLBACK_MAX_NO_ANSWER = 3;
/** After "no answer" the next try is at least this many hours later (in the chosen window). */
export const CALLBACK_RETRY_HOURS = 2;
/** A window is offered only when at least this many minutes of it are left. */
export const CALLBACK_MIN_LEAD_MINUTES = 30;
/** Open requests whose window ended this many days ago are closed as "no answer" by the daily task. */
export const CALLBACK_STALE_DAYS = 30;
/** Follow-up calls can be planned up to this many days ahead. */
export const CALLBACK_FOLLOW_UP_MAX_DAYS = 60;
export const CALLBACK_KEEP_DAYS = { default: 90, min: 30, max: 730 } as const;

export const CALLBACK_TIME_ZONE = "Asia/Kolkata";
const IST_OFFSET_MS = 330 * 60_000;
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

/** Start and end hour (India time) of each window. */
export const CALLBACK_WINDOW_HOURS: Record<CallbackTimeWindow, readonly [number, number]> = {
  morning: [9, 12],
  afternoon: [12, 15],
  evening: [15, 18],
  any: [9, 18],
};

// English labels for the Command Centre and staff alerts (the public form uses the worker-callback namespace).
export const CALLBACK_WINDOW_LABELS: Record<CallbackTimeWindow, string> = {
  morning: "Morning (9:00 to 12:00)",
  afternoon: "Afternoon (12:00 to 15:00)",
  evening: "Evening (15:00 to 18:00)",
  any: "Any time (9:00 to 18:00)",
};
export const CALLBACK_LANGUAGE_LABELS: Record<CallbackLanguage, string> = { en: "English", hi: "Hindi", te: "Telugu", other: "Another language" };
export const CALLBACK_TOPIC_LABELS: Record<CallbackTopic, string> = {
  job_abroad: "Job abroad",
  trade_test: "Trade test",
  training: "Training",
  employer: "Employer enquiry",
  other: "Something else",
};
export const CALLBACK_OUTCOME_LABELS: Record<CallbackOutcome, string> = {
  reached: "Reached",
  no_answer: "No answer",
  wrong_number: "Wrong number",
  not_interested: "Not interested",
  follow_up: "Follow-up call planned",
};
export const CALLBACK_STATUS_LABELS: Record<CallbackStatus, string> = { open: "Open", closed: "Closed" };

/** Outcomes that close the request at once. */
export const CLOSING_OUTCOMES: readonly CallbackOutcome[] = ["reached", "wrong_number", "not_interested"];

export const CALLBACK_TABS = ["new", "due", "overdue", "later", "done"] as const;
export type CallbackTab = (typeof CALLBACK_TABS)[number];
export const CALLBACK_TAB_LABELS: Record<CallbackTab, string> = { new: "New", due: "Due now", overdue: "Overdue", later: "Called, next try later", done: "Done" };

export type CallWindow = { dueAt: Date; dueBy: Date };

type IstDay = { y: number; m: number; d: number };

function istDayOf(at: Date, plusDays = 0): IstDay & { dow: number } {
  const shifted = new Date(at.getTime() + IST_OFFSET_MS + plusDays * DAY_MS);
  return { y: shifted.getUTCFullYear(), m: shifted.getUTCMonth(), d: shifted.getUTCDate(), dow: shifted.getUTCDay() };
}

function istAt(day: IstDay, hour: number): Date {
  return new Date(Date.UTC(day.y, day.m, day.d, hour) - IST_OFFSET_MS);
}

/** Today's date in India as YYYY-MM-DD. */
export function istToday(now: Date): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * The next office-day window (Monday to Saturday) that still has at least CALLBACK_MIN_LEAD_MINUTES left after `from`.
 * A request sent inside its window is due at once; one sent after 18:00 or on a Sunday goes to the next office day.
 */
export function windowFor(window: CallbackTimeWindow, from: Date): CallWindow {
  const [startHour, endHour] = CALLBACK_WINDOW_HOURS[window];
  for (let offset = 0; offset < 8; offset++) {
    const day = istDayOf(from, offset);
    if (day.dow === 0) continue;
    const start = istAt(day, startHour);
    const end = istAt(day, endHour);
    if (end.getTime() - from.getTime() >= CALLBACK_MIN_LEAD_MINUTES * 60_000) {
      return { dueAt: start.getTime() > from.getTime() ? start : from, dueBy: end };
    }
  }
  // Unreachable: a week always has an office day.
  throw new Error("No office day found");
}

/**
 * A follow-up window chosen by staff: a YYYY-MM-DD India date and a window. An error for a Sunday, a window that has
 * already ended, or a day too far ahead.
 */
export function followUpWindow(date: string, window: CallbackTimeWindow, now: Date): CallWindow | { error: string } {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const day = { y, m: m - 1, d };
  if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0) return { error: "The office is closed on Sundays. Choose another day." };
  const [startHour, endHour] = CALLBACK_WINDOW_HOURS[window];
  const start = istAt(day, startHour);
  const end = istAt(day, endHour);
  if (end.getTime() - now.getTime() < CALLBACK_MIN_LEAD_MINUTES * 60_000) return { error: "That time has already passed. Choose a later day or window." };
  if (start.getTime() - now.getTime() > CALLBACK_FOLLOW_UP_MAX_DAYS * DAY_MS) return { error: `Plan the next call within ${CALLBACK_FOLLOW_UP_MAX_DAYS} days.` };
  return { dueAt: start.getTime() > now.getTime() ? start : now, dueBy: end };
}

/** Which queue tab an open or closed request is in right now. */
export function queueTab(row: { status: CallbackStatus; attempts: number; dueAt: Date; dueBy: Date }, now: Date): CallbackTab {
  if (row.status === "closed") return "done";
  if (row.dueBy.getTime() <= now.getTime()) return "overdue";
  if (row.dueAt.getTime() <= now.getTime()) return "due";
  return row.attempts === 0 ? "new" : "later";
}

export type OutcomePatch = { attempts: number; close: boolean; autoClosed: boolean; dueAt: Date; dueBy: Date };

/**
 * What a logged call does: reached, wrong number and not interested close the request; no answer moves it to the next
 * window at least CALLBACK_RETRY_HOURS later and closes it once CALLBACK_MAX_NO_ANSWER calls were logged; follow-up
 * keeps it open at the window staff chose.
 */
export function applyOutcome(
  current: { attempts: number; timeWindow: CallbackTimeWindow; dueAt: Date; dueBy: Date },
  outcome: CallbackOutcome,
  now: Date,
  followUp: CallWindow | null,
): OutcomePatch {
  const attempts = current.attempts + 1;
  if (CLOSING_OUTCOMES.includes(outcome)) return { attempts, close: true, autoClosed: false, dueAt: current.dueAt, dueBy: current.dueBy };
  if (outcome === "follow_up") {
    if (!followUp) throw new Error("A follow-up needs a day and a window");
    return { attempts, close: false, autoClosed: false, ...followUp };
  }
  if (attempts >= CALLBACK_MAX_NO_ANSWER) return { attempts, close: true, autoClosed: true, dueAt: current.dueAt, dueBy: current.dueBy };
  return { attempts, close: false, autoClosed: false, ...windowFor(current.timeWindow, new Date(now.getTime() + CALLBACK_RETRY_HOURS * HOUR_MS)) };
}

export function clampKeepDays(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : CALLBACK_KEEP_DAYS.default;
  return Math.min(CALLBACK_KEEP_DAYS.max, Math.max(CALLBACK_KEEP_DAYS.min, n));
}

export function callbackAdminHref(id: string): string {
  return `${CALLBACK_ADMIN_PATH}/${id}`;
}

/** /call-back with the page it was opened from and an optional topic (used by the "Request a call back" links). */
export function callbackHref(opts: { from?: string | null; topic?: CallbackTopic | null } = {}): string {
  const params = new URLSearchParams();
  if (opts.from && opts.from.startsWith("/") && !opts.from.startsWith("//")) params.set("from", opts.from);
  if (opts.topic) params.set("topic", opts.topic);
  const query = params.toString();
  return query ? `${CALLBACK_PATH}?${query}` : CALLBACK_PATH;
}

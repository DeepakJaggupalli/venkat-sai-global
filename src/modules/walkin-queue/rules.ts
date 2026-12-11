/**
 * Pure token queue logic (client-safe, unit-tested): status moves, queue order, people ahead, the display and ticket
 * models, the end-of-day counts, counters typed one per line, link end times and first names.
 */
import { QUEUE_TOKEN_SOURCES, QUEUE_TOKEN_STATUSES, type QueueTokenSource, type QueueTokenStatus } from "@/db/schema/walkin-queue";
import { venueDateTimeToUtc, venueNow } from "@/modules/bookings/rules";

import type { TokenAction } from "./schemas";

/** Same limit as booking_slots.venue, so a queue opened from a slot always fits. */
export const QUEUE_VENUE_MAX = 300;
export const QUEUE_TITLE_MAX = 80;
export const COUNTER_MAX = 30;
export const MAX_COUNTERS = 12;
export const FIRST_NAME_MAX = 40;
/** Token numbers per day: 1 to 999, said aloud without letters. */
export const MAX_TOKEN_NUMBER = 999;
export const MAX_CALL_COUNT = 50;
/** Numbers shown under "Next" on the display. */
export const DISPLAY_NEXT_COUNT = 8;
/** Door QR tokens one day can take (bounds the damage of a poster photo shared outside). */
export const DOOR_TOKENS_PER_DAY_CAP = 300;
/** A queue can be prepared up to this many days ahead. */
export const QUEUE_DAYS_AHEAD = 60;
/** Polling of the waiting-room display and of the person's ticket page. */
export const DISPLAY_POLL_MS = 5_000;
export const TICKET_POLL_MS = 10_000;
/** The staff list shows closed queues of this many past days. */
export const PAST_DAYS_LISTED = 30;

export const KEEP_DAYS_DEFAULT = 30;
export const KEEP_DAYS_MIN = 1;
export const KEEP_DAYS_MAX = 365;

/** Setting walkin_queue.keep_days, clamped to its bounds (a bad stored value falls back to the default). */
export function clampKeepDays(value: unknown): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN;
  if (!Number.isFinite(n)) return KEEP_DAYS_DEFAULT;
  return Math.min(KEEP_DAYS_MAX, Math.max(KEEP_DAYS_MIN, Math.round(n)));
}

// ---------------------------------------------------------------------------
// Status moves
// ---------------------------------------------------------------------------

/** Statuses a token never leaves (not_seen comes only from closing the day). */
export const FINAL_STATUSES: readonly QueueTokenStatus[] = ["served", "not_seen", "cancelled"];

/** Each desk action: the statuses it may start from and the status it gives. */
export const TOKEN_TRANSITIONS: Record<TokenAction, { from: readonly QueueTokenStatus[]; to: QueueTokenStatus }> = {
  served: { from: ["called"], to: "served" },
  no_show: { from: ["called"], to: "no_show" },
  skip: { from: ["waiting", "called"], to: "skipped" },
  call_again: { from: ["called"], to: "called" },
  back_to_waiting: { from: ["called", "skipped", "no_show"], to: "waiting" },
  cancel: { from: ["waiting", "called", "skipped", "no_show"], to: "cancelled" },
};

export function canTransition(from: QueueTokenStatus, action: TokenAction): boolean {
  return TOKEN_TRANSITIONS[action].from.includes(from);
}

export function nextStatus(action: TokenAction): QueueTokenStatus {
  return TOKEN_TRANSITIONS[action].to;
}

/** The status needs finished_at (the database check: everything except waiting and called). */
export function isFinished(status: QueueTokenStatus): boolean {
  return status !== "waiting" && status !== "called";
}

/** Desk actions offered for a token in this status, in button order. */
export function actionsFor(status: QueueTokenStatus): TokenAction[] {
  return (Object.keys(TOKEN_TRANSITIONS) as TokenAction[]).filter((a) => canTransition(status, a));
}

// ---------------------------------------------------------------------------
// Queue order
// ---------------------------------------------------------------------------

type Ordered = { queuedAt: Date; number: number };

/** Queue order: when the person joined (or was put back), then the token number. */
export function compareQueue(a: Ordered, b: Ordered): number {
  return a.queuedAt.getTime() - b.queuedAt.getTime() || a.number - b.number;
}

/** Waiting people before this token (0 when the token is not waiting). */
export function peopleAhead<T extends Ordered & { id: string; status: QueueTokenStatus }>(tokens: readonly T[], id: string): number {
  const me = tokens.find((t) => t.id === id);
  if (!me || me.status !== "waiting") return 0;
  return tokens.filter((t) => t.status === "waiting" && t.id !== id && compareQueue(t, me) < 0).length;
}

// ---------------------------------------------------------------------------
// Display and ticket
// ---------------------------------------------------------------------------

/**
 * The waiting-room display: numbers and counters only. By type it has no names, phones or booking codes, because the
 * screen is seen by everyone in the room.
 */
export type DisplayModel = {
  title: string | null;
  venue: string;
  closed: boolean;
  /** Latest call per counter, newest first. `callCount` changes on Call again, so the screen chimes again. */
  nowServing: { number: number; counter: string; calledAt: string; callCount: number }[];
  /** The next waiting numbers in queue order. */
  next: number[];
};

type DisplayToken = Ordered & { status: QueueTokenStatus; counter: string | null; calledAt: Date | null; callCount: number };

export function displayModel(day: { title: string | null; venue: string; status: "open" | "closed" }, tokens: readonly DisplayToken[], nextCount: number = DISPLAY_NEXT_COUNT): DisplayModel {
  const latest = new Map<string, DisplayToken>();
  for (const t of tokens) {
    if (t.status !== "called" || !t.counter || !t.calledAt) continue;
    const seen = latest.get(t.counter);
    if (!seen || seen.calledAt!.getTime() < t.calledAt.getTime()) latest.set(t.counter, t);
  }
  const nowServing = [...latest.values()]
    .sort((a, b) => b.calledAt!.getTime() - a.calledAt!.getTime() || b.number - a.number)
    .map((t) => ({ number: t.number, counter: t.counter!, calledAt: t.calledAt!.toISOString(), callCount: t.callCount }));
  const next = tokens
    .filter((t) => t.status === "waiting")
    .sort(compareQueue)
    .slice(0, Math.max(0, nextCount))
    .map((t) => t.number);
  const closed = day.status === "closed";
  return { title: day.title, venue: day.venue, closed, nowServing: closed ? [] : nowServing, next: closed ? [] : next };
}

/** What the person's own ticket page shows (their own token only). */
export type TicketModel = {
  number: number;
  status: QueueTokenStatus;
  /** Where to go, while called. */
  counter: string | null;
  peopleAhead: number;
  closed: boolean;
};

export function ticketModel(day: { status: "open" | "closed" }, token: Ordered & { id: string; status: QueueTokenStatus; counter: string | null }, waiting: readonly (Ordered & { id: string; status: QueueTokenStatus })[]): TicketModel {
  return {
    number: token.number,
    status: token.status,
    counter: token.status === "called" ? token.counter : null,
    peopleAhead: token.status === "waiting" ? peopleAhead([...waiting.filter((t) => t.id !== token.id), token], token.id) : 0,
    closed: day.status === "closed",
  };
}

// ---------------------------------------------------------------------------
// End of day
// ---------------------------------------------------------------------------

export type DaySummary = {
  issued: number;
  bySource: Record<QueueTokenSource, number>;
  byStatus: Record<QueueTokenStatus, number>;
  /** Median minutes from getting the token to being called (people who were called); null when nobody was. */
  medianWaitMinutes: number | null;
};

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Counts by source and status and the median wait. Wait = token given (createdAt) to the latest call; people called
 * again count from their latest call. Cancelled tokens are counted as issued and cancelled, but not in the wait.
 */
export function daySummary(tokens: readonly { source: QueueTokenSource; status: QueueTokenStatus; createdAt: Date; calledAt: Date | null }[]): DaySummary {
  const bySource = Object.fromEntries(QUEUE_TOKEN_SOURCES.map((s) => [s, 0])) as Record<QueueTokenSource, number>;
  const byStatus = Object.fromEntries(QUEUE_TOKEN_STATUSES.map((s) => [s, 0])) as Record<QueueTokenStatus, number>;
  const waits: number[] = [];
  for (const t of tokens) {
    bySource[t.source] += 1;
    byStatus[t.status] += 1;
    if (t.calledAt && t.status !== "cancelled") waits.push(Math.max(0, (t.calledAt.getTime() - t.createdAt.getTime()) / 60_000));
  }
  const m = median(waits);
  return { issued: tokens.length, bySource, byStatus, medianWaitMinutes: m === null ? null : Math.round(m) };
}

/** Whole minutes since `from` (never negative). */
export function waitedMinutes(from: Date, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - from.getTime()) / 60_000));
}

// ---------------------------------------------------------------------------
// Counters, dates and names
// ---------------------------------------------------------------------------

/** Counters typed one per line: trimmed, blank lines dropped, 1 to 12, each 1 to 30 characters, no duplicates (ignoring case). */
export function parseCounters(text: string): { counters: string[] } | { error: string } {
  const counters = text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  if (!counters.length) return { error: "Type at least one counter or room, one per line" };
  if (counters.length > MAX_COUNTERS) return { error: `Up to ${MAX_COUNTERS} counters or rooms` };
  const tooLong = counters.find((c) => [...c].length > COUNTER_MAX);
  if (tooLong) return { error: `"${tooLong.slice(0, COUNTER_MAX)}…" is too long (up to ${COUNTER_MAX} characters)` };
  const seen = new Set<string>();
  for (const c of counters) {
    const key = c.toLocaleLowerCase("en");
    if (seen.has(key)) return { error: `"${c}" is listed twice` };
    seen.add(key);
  }
  return { counters };
}

/** The first and last date a queue can be opened for (venue time). */
export function queueDateWindow(now: Date = new Date()): { min: string; max: string } {
  return { min: venueNow(now).date, max: venueNow(new Date(now.getTime() + QUEUE_DAYS_AHEAD * 86_400_000)).date };
}

/** The last second of a venue date (23:59:59 India time): display, door and ticket links end there. */
export function linkEndsAt(date: string): Date {
  return new Date(venueDateTimeToUtc(date, "00:00").getTime() + 86_400_000 - 1000);
}

/** YYYY-MM-DD `days` before `date` (pure calendar arithmetic). */
export function dateMinusDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

/** First word of a name, at most 40 characters: the only part of a name a token keeps. */
export function firstNameOf(name: string): string {
  const first = name.normalize("NFKC").trim().split(/\s+/)[0] ?? "";
  return [...first].slice(0, FIRST_NAME_MAX).join("");
}

function firstNameKey(name: string): string {
  return firstNameOf(name).toLocaleLowerCase("en").replace(/[.]+$/g, "");
}

/** The same first name as people retype it: case, extra spaces and a trailing dot do not matter; scripts compare as typed. */
export function sameFirstName(a: string, b: string): boolean {
  const key = firstNameKey(a);
  return key !== "" && key === firstNameKey(b);
}

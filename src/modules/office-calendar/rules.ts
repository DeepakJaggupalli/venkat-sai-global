/**
 * Office calendar: constants, English labels and the pure rules (client-safe: no server imports and only types from
 * the schema, so the calendar's client components and the tests can use them).
 *
 * Every day is an ISO calendar date (YYYY-MM-DD) and weeks start on Monday (the office week). Date words are written
 * by hand with fixed English names, like bookings/rules.ts, so the server and the browser print the same text.
 */
import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import type { BookingSlotKind } from "@/db/schema/bookings";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import { addDays, enumerateDates } from "@/modules/analytics/range";
import { formatClock } from "@/modules/bookings/rules";
import { BOOKING_KIND_VALUES, BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";

import type { CalendarItem, CalendarSourceKey, CalendarType, CalendarView } from "./types";

// ---------------------------------------------------------------------------------------------------------------------
// Paths, views and kinds of dates
// ---------------------------------------------------------------------------------------------------------------------

export const OFFICE_CALENDAR_PATH = "/admin/calendar";
export const CALENDAR_LINK_PATH = "/admin/calendar/link";
/** The private calendar link: /api/v1/calendar/<token>.ics. */
export const FEED_PATH_PREFIX = "/api/v1/calendar/";

export const CALENDAR_VIEWS = ["month", "week", "agenda"] as const;
export const VIEW_LABELS = { month: "Month", week: "Week", agenda: "Agenda" } as const satisfies Record<CalendarView, string>;

/** The kinds of dates (the type filter), in display order. */
export const CALENDAR_TYPES = ["interview", "trade_test", "training", "travel", "requirement", "contract_end", "passport", "help_request", "follow_up", "event", "staff_leave", "office_holiday"] as const;

export const CALENDAR_TYPE_LABELS = {
  interview: "Interviews",
  trade_test: "Trade tests",
  training: "Training",
  travel: "Travel",
  requirement: "Requirements",
  contract_end: "Contract ends",
  passport: "Passport expiries",
  help_request: "Help requests",
  follow_up: "Follow-ups and tasks",
  event: "Events",
  staff_leave: "Staff leave",
  office_holiday: "Office closed",
} as const satisfies Record<CalendarType, string>;

/** One item's kind, said before its title to screen readers and written into the calendar link. */
export const CALENDAR_TYPE_ITEM_LABELS = {
  interview: "Interview",
  trade_test: "Trade test",
  training: "Training",
  travel: "Travel",
  requirement: "Requirement",
  contract_end: "Contract end",
  passport: "Passport expiry",
  help_request: "Help request",
  follow_up: "Follow-up",
  event: "Event",
  staff_leave: "Staff leave",
  office_holiday: "Office hours",
} as const satisfies Record<CalendarType, string>;

/**
 * Kinds a calendar link may carry: every kind except help requests (urgent welfare matters handled through alerts,
 * whose kind itself is sensitive). rules.test.ts keeps this equal to CALENDAR_TYPES without help_request.
 */
export const CALENDAR_FEED_TYPES = ["interview", "trade_test", "training", "travel", "requirement", "contract_end", "passport", "follow_up", "event", "staff_leave", "office_holiday"] as const satisfies readonly CalendarType[];
export type CalendarFeedType = (typeof CALENDAR_FEED_TYPES)[number];

// ---------------------------------------------------------------------------------------------------------------------
// Sources: where each kind of date comes from, and who may see it
// ---------------------------------------------------------------------------------------------------------------------

export const CALENDAR_SOURCE_KEYS = [
  "booking_slot",
  "interview",
  "skill_assessment",
  "mobilisation",
  "cv_departure",
  "cv_travel_step",
  "requirement_joining",
  "employer_paper",
  "contract_end",
  "cv_passport",
  "help_request",
  "lead_follow_up",
  "staff_task",
  "cms_event",
  "compliance_item",
  "staff_leave",
  "office_holiday",
] as const;

export type CalendarSourceDef = {
  types: readonly CalendarType[];
  /**
   * The requireStaff() rule of the page the item links to (layouts included): a staff member sees an item only if
   * they could open its page. source-permissions.test.ts reads the page files and keeps the two equal.
   */
  permissions: readonly PlatformPermission[];
  mode: "all" | "any";
  /** A switch whose page or card disappears while it is off. */
  feature?: FeatureKey;
  /** Carried by calendar links (help requests never are). */
  inFeed: boolean;
  /** Route pattern of the target page: its file is src/app<path>/page.tsx. */
  path: string;
  /** Query keys itemHref may add. */
  query?: readonly string[];
  /**
   * A source open to all staff whose target page has its own rule: items link to `path` only for viewers with all of
   * these permissions; others see the item without a link (`CalendarItem.linked` false).
   */
  linkPermissions?: readonly PlatformPermission[];
};

export const CALENDAR_SOURCES = {
  booking_slot: { types: ["interview", "trade_test", "training"], permissions: [BOOKINGS_PERMISSION], mode: "all", inFeed: true, path: "/admin/bookings/[id]" },
  // The Command Centre area switches (admin.interviews, admin.assessments, admin.mobilisation): an area switched off
  // takes its dates off the calendar too.
  interview: { types: ["interview"], permissions: ["recruitment.view", "recruitment.manage"], mode: "any", feature: "admin.interviews", inFeed: true, path: "/admin/interviews/[id]" },
  skill_assessment: {
    types: ["trade_test"],
    permissions: ["recruitment.assessments", "recruitment.view"],
    mode: "any",
    feature: "admin.assessments",
    inFeed: true,
    path: "/admin/assessments/[id]",
  },
  mobilisation: {
    types: ["travel"],
    permissions: ["recruitment.mobilisation", "recruitment.view"],
    mode: "any",
    feature: "admin.mobilisation",
    inFeed: true,
    path: "/admin/mobilisation/[id]",
  },
  cv_departure: { types: ["travel"], permissions: ["candidates.view"], mode: "all", inFeed: true, path: "/admin/cv-submissions/[id]" },
  // Medical appointments and planned travel dates of the medical and visa tracker (the CV page's card).
  cv_travel_step: { types: ["travel"], permissions: ["candidates.view"], mode: "all", feature: "ops.medical_visa_tracker", inFeed: true, path: "/admin/cv-submissions/[id]" },
  requirement_joining: { types: ["requirement"], permissions: ["requirements.view"], mode: "all", inFeed: true, path: "/admin/requirements/[id]" },
  employer_paper: { types: ["requirement"], permissions: ["requirements.view"], mode: "all", feature: "ops.employer_papers", inFeed: true, path: "/admin/requirements/[id]" },
  contract_end: {
    types: ["contract_end"],
    permissions: ["candidates.manage"],
    mode: "all",
    feature: "ops.returning_workers",
    inFeed: true,
    path: "/admin/returning-workers",
    query: ["tab", "q"],
  },
  cv_passport: { types: ["passport"], permissions: ["candidates.view"], mode: "all", inFeed: true, path: "/admin/cv-submissions/[id]" },
  help_request: { types: ["help_request"], permissions: ["candidates.manage"], mode: "all", inFeed: false, path: "/admin/help-requests/[id]" },
  lead_follow_up: { types: ["follow_up"], permissions: ["leads.view"], mode: "all", inFeed: true, path: "/admin/leads/[id]" },
  // Only the viewer's own tasks: /admin/tasks is open to every staff member.
  staff_task: { types: ["follow_up"], permissions: [], mode: "all", inFeed: true, path: "/admin/tasks", query: ["task"] },
  cms_event: { types: ["event"], permissions: ["content.view"], mode: "all", feature: "content.events", inFeed: true, path: "/admin/content/[collection]/[entryId]" },
  // Open company compliance dates (src/modules/compliance; the page's rule is settings.view).
  compliance_item: { types: ["follow_up"], permissions: ["settings.view"], mode: "all", feature: "ops.compliance_calendar_dates", inFeed: true, path: "/admin/compliance" },
  // Approved staff leave (src/modules/staff-attendance): name and dates only, open to all staff.
  staff_leave: { types: ["staff_leave"], permissions: [], mode: "all", feature: "hr.leave_calendar", inFeed: true, path: "/admin/leave" },
  // Office closed days and special hours (src/modules/office-hours): public office text, shown to every staff member.
  // Only settings.view holders get the link to Office hours. The switch's parents include site.office_hours.
  office_holiday: {
    types: ["office_holiday"],
    permissions: [],
    mode: "all",
    feature: "ops.calendar_holidays",
    inFeed: true,
    path: "/admin/settings/office-hours",
    linkPermissions: ["settings.view"],
  },
} as const satisfies Record<CalendarSourceKey, CalendarSourceDef>;

/** Booking slot kinds sit with the kind of the same name. */
export const BOOKING_KIND_TYPE = { interview: "interview", trade_test: "trade_test", training: "training" } as const satisfies Record<BookingSlotKind, CalendarType>;

/** CVs in process (Contacted to Ticket): received, departed, not suitable and on hold are left out. */
export const PASSPORT_CV_STATUSES = ["contacted", "trade_test", "selected", "medical", "visa", "ticket"] as const satisfies readonly CvSubmissionStatus[];

// ---------------------------------------------------------------------------------------------------------------------
// Limits (constants on purpose: a setting can replace one later without a schema change)
// ---------------------------------------------------------------------------------------------------------------------

/** Rows per source on one page view (a per-kind notice says when more exist). */
export const WEB_SOURCE_LIMIT = 300;
/** Rows per source in one calendar link read. */
export const FEED_SOURCE_LIMIT = 500;
export const AGENDA_DAYS = 30;
/** Items shown in a month cell before "+N more". */
export const DAY_CELL_LIMIT = 3;
/** Length of a timed item without an end (calendar link). */
export const DEFAULT_DURATION_MINUTES = 60;
/** The calendar link covers 30 days back (recent passports and contract ends) to 180 days ahead. */
export const FEED_PAST_DAYS = 30;
export const FEED_FUTURE_DAYS = 180;
/** A link works for a year after it was made; New link exists for a link that may have leaked. */
export const FEED_LINK_DAYS = 365;
/** In its last 14 days the link carries a "make a new link" item. */
export const FEED_RENEW_NOTICE_DAYS = 14;
/** lastReadAt is written at most once an hour. */
export const READ_TOUCH_MINUTES = 60;
export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------------------------------------------------
// Access
// ---------------------------------------------------------------------------------------------------------------------

/** The same any/all rule as staffCan, plus the source's switch. A source without permissions is open to all staff. */
export function sourceAllowed(def: Pick<CalendarSourceDef, "permissions" | "mode" | "feature">, permissions: ReadonlySet<string>, enabled: ReadonlySet<FeatureKey>): boolean {
  if (def.feature && !enabled.has(def.feature)) return false;
  if (!def.permissions.length) return true;
  return def.mode === "all" ? def.permissions.every((p) => permissions.has(p)) : def.permissions.some((p) => permissions.has(p));
}

export function visibleSources(permissions: ReadonlySet<string>, enabled: ReadonlySet<FeatureKey>): CalendarSourceKey[] {
  return CALENDAR_SOURCE_KEYS.filter((key) => sourceAllowed(CALENDAR_SOURCES[key], permissions, enabled));
}

/** Kinds of dates the person may see, in display order (never empty: everyone has their own tasks). */
export function visibleTypes(permissions: ReadonlySet<string>, enabled: ReadonlySet<FeatureKey>): CalendarType[] {
  const types = new Set<CalendarType>(visibleSources(permissions, enabled).flatMap((key) => CALENDAR_SOURCES[key].types));
  return CALENDAR_TYPES.filter((t) => types.has(t));
}

/** "interview,travel" → the known kinds in display order; repeats and unknown words are dropped. Null means all. */
export function parseTypesParam(raw: string | null | undefined): CalendarType[] | null {
  if (!raw) return null;
  const wanted = new Set(raw.split(",").map((part) => part.trim()));
  const types = CALENDAR_TYPES.filter((t) => wanted.has(t));
  return types.length ? types : null;
}

/** Requested ∩ visible. Nothing left (or nothing asked) gives every visible kind, so a stale link never shows an empty calendar. */
export function selectedTypes(requested: readonly CalendarType[] | null, visible: readonly CalendarType[]): CalendarType[] {
  if (!requested) return [...visible];
  const chosen = visible.filter((t) => requested.includes(t));
  return chosen.length ? chosen : [...visible];
}

/** The sources that give at least one of the selected kinds. */
export function sourcesFor(selected: readonly CalendarType[], sources: readonly CalendarSourceKey[]): CalendarSourceKey[] {
  return sources.filter((key) => CALENDAR_SOURCES[key].types.some((t) => selected.includes(t)));
}

export function bookingKindsFor(selected: readonly CalendarType[]): BookingSlotKind[] {
  return BOOKING_KIND_VALUES.filter((kind) => selected.includes(BOOKING_KIND_TYPE[kind]));
}

/**
 * Link to the item's page, built from the source's own path so the link and the permission rule come from one entry:
 * [id] and [entryId] take the id, [collection] the collection, and only the source's documented query keys are added.
 */
export function itemHref(source: CalendarSourceKey, parts: { id?: string; collection?: string; query?: Record<string, string> }): string {
  const def: CalendarSourceDef = CALENDAR_SOURCES[source];
  const path = def.path
    .replace("[collection]", encodeURIComponent(parts.collection ?? ""))
    .replace(/\[(id|entryId)\]/, encodeURIComponent(parts.id ?? ""));
  const allowed = def.query ?? [];
  const query = Object.entries(parts.query ?? {}).filter(([key]) => allowed.includes(key));
  return query.length ? `${path}?${new URLSearchParams(query).toString()}` : path;
}

/** False when the source links only for some viewers (`linkPermissions`) and this viewer lacks one of them. */
export function itemLinked(source: CalendarSourceKey, permissions: ReadonlySet<string>): boolean {
  const def: CalendarSourceDef = CALENDAR_SOURCES[source];
  return (def.linkPermissions ?? []).every((p) => permissions.has(p));
}

// ---------------------------------------------------------------------------------------------------------------------
// Ranges and date words
// ---------------------------------------------------------------------------------------------------------------------

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

/** Monday-first column headings of the month grid. */
export const WEEKDAY_HEADINGS = WEEKDAYS.map((name) => ({ short: name.slice(0, 3), full: name }));

export type CalendarRange = { from: string; to: string; month?: string };

/** 0 = Monday … 6 = Sunday. */
function weekdayIndex(date: string): number {
  return (new Date(`${date}T00:00:00.000Z`).getUTCDay() + 6) % 7;
}

function startOfWeek(date: string): string {
  return addDays(date, -weekdayIndex(date));
}

function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** First day of the month `n` months after the month of `date`. */
function addMonths(date: string, n: number): string {
  const d = new Date(`${monthStart(date)}T00:00:00.000Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

function parts(date: string): { day: number; month: string; year: number; weekday: string } {
  const d = new Date(`${date}T00:00:00.000Z`);
  return { day: d.getUTCDate(), month: MONTHS[d.getUTCMonth()]!, year: d.getUTCFullYear(), weekday: WEEKDAYS[weekdayIndex(date)]! };
}

/** The month of `anchor` as Monday-first weeks (4 to 6), with the days before and after it that fill the weeks. */
export function monthGrid(anchor: string): { from: string; to: string; month: string; weeks: string[][] } {
  const first = monthStart(anchor);
  const last = addDays(addMonths(first, 1), -1);
  const from = startOfWeek(first);
  const to = addDays(startOfWeek(last), 6);
  const days = enumerateDates(from, to);
  const weeks: string[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return { from, to, month: first.slice(0, 7), weeks };
}

export function weekRange(anchor: string): CalendarRange {
  const from = startOfWeek(anchor);
  return { from, to: addDays(from, 6) };
}

/** AGENDA_DAYS days from the anchor (inclusive). */
export function agendaRange(anchor: string): CalendarRange {
  return { from: anchor, to: addDays(anchor, AGENDA_DAYS - 1) };
}

export function viewRange(view: CalendarView, anchor: string): CalendarRange {
  if (view === "month") {
    const { from, to, month } = monthGrid(anchor);
    return { from, to, month };
  }
  return view === "week" ? weekRange(anchor) : agendaRange(anchor);
}

/** A month view is anchored on the 1st. */
export function normaliseAnchor(view: CalendarView, anchor: string): string {
  return view === "month" ? monthStart(anchor) : anchor;
}

/** Previous or next page: a month, 7 days or 30 days. */
export function shiftAnchor(view: CalendarView, anchor: string, direction: -1 | 1): string {
  if (view === "month") return addMonths(anchor, direction);
  return addDays(anchor, (view === "week" ? 7 : AGENDA_DAYS) * direction);
}

/** "December 2026", "7 to 13 December 2026", "30 November to 6 December 2026", "11 December 2026 to 9 January 2027". */
export function rangeTitle(view: CalendarView, range: CalendarRange): string {
  if (view === "month") {
    const p = parts(`${range.month ?? range.from.slice(0, 7)}-01`);
    return `${p.month} ${p.year}`;
  }
  const a = parts(range.from);
  const b = parts(range.to);
  if (a.year !== b.year) return `${a.day} ${a.month} ${a.year} to ${b.day} ${b.month} ${b.year}`;
  if (a.month !== b.month) return `${a.day} ${a.month} to ${b.day} ${b.month} ${b.year}`;
  return `${a.day} to ${b.day} ${b.month} ${b.year}`;
}

/** "Tuesday 15 December 2026", or "Tuesday 15 December" without the year (week columns). */
export function dayHeading(date: string, withYear = true): string {
  const p = parts(date);
  return withYear ? `${p.weekday} ${p.day} ${p.month} ${p.year}` : `${p.weekday} ${p.day} ${p.month}`;
}

/** "15 December". */
export function dayAndMonth(date: string): string {
  const p = parts(date);
  return `${p.day} ${p.month}`;
}

export function dayOfMonth(date: string): number {
  return parts(date).day;
}

/**
 * /admin/calendar with the view, date and kinds, leaving out the defaults: the month view, today (in a month view: any
 * day of this month) and every kind (pass null).
 */
export function calendarHref(input: { view: CalendarView; date?: string | null; types?: readonly CalendarType[] | null; today?: string }): string {
  const params: string[] = [];
  if (input.view !== "month") params.push(`view=${input.view}`);
  const date = input.date ?? null;
  const isToday = date && input.today ? (input.view === "month" ? date.slice(0, 7) === input.today.slice(0, 7) : date === input.today) : !date;
  if (date && !isToday) params.push(`date=${date}`);
  // Views, ISO dates and kinds are URL-safe words, so the list stays readable (no %2C).
  if (input.types?.length) params.push(`types=${input.types.join(",")}`);
  return params.length ? `${OFFICE_CALENDAR_PATH}?${params.join("&")}` : OFFICE_CALENDAR_PATH;
}

// ---------------------------------------------------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------------------------------------------------

/** By day, then all-day items first, then start time, then the kind's display order, then the title. */
export function compareItems(a: CalendarItem, b: CalendarItem): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  const time = (a.start?.getTime() ?? 0) - (b.start?.getTime() ?? 0);
  if (time) return time;
  const kind = CALENDAR_TYPES.indexOf(a.type) - CALENDAR_TYPES.indexOf(b.type);
  if (kind) return kind;
  return a.title.localeCompare(b.title, "en") || a.key.localeCompare(b.key, "en");
}

/** Items per day, days in order and each day sorted with compareItems. */
export function groupByDay(items: readonly CalendarItem[]): Map<string, CalendarItem[]> {
  const sorted = [...items].sort(compareItems);
  const days = new Map<string, CalendarItem[]>();
  for (const item of sorted) {
    const list = days.get(item.date);
    if (list) list.push(item);
    else days.set(item.date, [item]);
  }
  return days;
}

/** The first `limit` items of a month cell and how many more there are. */
export function cellItems<T>(items: readonly T[], limit: number = DAY_CELL_LIMIT): { shown: T[]; more: number } {
  return { shown: items.slice(0, limit), more: Math.max(0, items.length - limit) };
}

/** "HH:MM" (24 hours) of an instant in a zone; UTC when the zone is unknown. */
function clockIn(at: Date, zone: string): string {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  } catch {
    formatter = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  }
  const p = formatter.formatToParts(at);
  const hour = p.find((x) => x.type === "hour")?.value ?? "00";
  const minute = p.find((x) => x.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
}

/** "All day", "9:30 am", or "9:30 am (8:00 am Asia/Dubai)" when the item was arranged in another zone. */
export function timeLabel(item: Pick<CalendarItem, "allDay" | "start" | "ownTimeZone">, zone: string): string {
  if (item.allDay || !item.start) return "All day";
  const own = formatClock(clockIn(item.start, zone));
  if (item.ownTimeZone && item.ownTimeZone !== zone) return `${own} (${formatClock(clockIn(item.start, item.ownTimeZone))} ${item.ownTimeZone})`;
  return own;
}

export function isPastDay(date: string, today: string): boolean {
  return date < today;
}

/** "no dates", "1 date", "4 dates" (a month cell's accessible name). */
export function datesWord(count: number): string {
  if (count === 0) return "no dates";
  return count === 1 ? "1 date" : `${count} dates`;
}

/** "interviews, trade tests and travel": kinds in display order, lower case, for notices. */
export function typeListWords(types: readonly CalendarType[]): string {
  const words = CALENDAR_TYPES.filter((t) => types.includes(t)).map((t) => CALENDAR_TYPE_LABELS[t].toLowerCase());
  return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : (words[0] ?? "");
}

// ---------------------------------------------------------------------------------------------------------------------
// Calendar link
// ---------------------------------------------------------------------------------------------------------------------

/** The link stops working FEED_LINK_DAYS after it was made. */
export function feedCapAt(linkIssuedAt: Date): Date {
  return new Date(linkIssuedAt.getTime() + FEED_LINK_DAYS * DAY_MS);
}

/** True in the last FEED_RENEW_NOTICE_DAYS days before the cap. */
export function feedRenewDue(capAt: Date, now: Date): boolean {
  return capAt.getTime() - now.getTime() <= FEED_RENEW_NOTICE_DAYS * DAY_MS;
}

export function feedRange(today: string): CalendarRange {
  return { from: addDays(today, -FEED_PAST_DAYS), to: addDays(today, FEED_FUTURE_DAYS) };
}

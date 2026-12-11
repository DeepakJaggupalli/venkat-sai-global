/**
 * Staff tasks and follow-ups: pure rules (client-safe; no server imports). Who may see or change a task, the list
 * views, snooze times, quick follow-up times and the next due time of a repeating task. Times are worked out as
 * wall-clock times in an IANA zone, so "tomorrow morning" and "every Monday at 10:00" mean what staff expect,
 * daylight saving included.
 */
import type { PlatformPermission } from "@/config/permissions";
import type { StaffTaskRecurrence, StaffTaskStatus } from "@/db/schema/operations";
import { addDays, localDate } from "@/modules/analytics/range";
import { utcToZonedLocal, zonedLocalToUtc } from "@/modules/recruitment/timezone";

import type { RelatedEntityType } from "./constants";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export const STAFF_TASK_RECURRENCE_LABELS = {
  none: "Does not repeat",
  daily: "Every day",
  mon_sat: "Every working day (Monday to Saturday)",
  weekly: "Every week",
  monthly: "Every month",
} as const satisfies Record<StaffTaskRecurrence, string>;
export const STAFF_TASK_RECURRENCE_VALUES = Object.keys(STAFF_TASK_RECURRENCE_LABELS) as [StaffTaskRecurrence, ...StaffTaskRecurrence[]];

/** Short names of the records a task can be linked to (staff wording). */
export const RELATED_ENTITY_LABELS = {
  lead: "Lead",
  enquiry: "Enquiry",
  requirement: "Requirement",
  ticket: "Support request",
  task: "Task",
  organization: "Organisation",
  candidate: "Candidate",
  application: "Application",
  job: "Job",
  placement: "Placement",
  partner_assignment: "Partner assignment",
  partner_submission: "Partner submission",
  interview: "Interview",
  offer: "Offer",
  cv_submission: "CV",
  booking_slot: "Booking",
  help_request: "Help request",
} as const satisfies Record<RelatedEntityType, string>;

/**
 * Staff permission needed to open each kind of linked record (and so to see tasks linked to it). `null` means the
 * link gives no extra visibility (a task linked to another task is seen by its own creator and assignee only).
 */
export const RELATED_ENTITY_PERMISSION = {
  lead: "leads.view",
  enquiry: "leads.view",
  requirement: "requirements.view",
  ticket: "support.view",
  task: null,
  organization: "orgs.view",
  candidate: "candidates.view",
  application: "recruitment.view",
  job: "jobs.view",
  placement: "recruitment.view",
  partner_assignment: "partners.view",
  partner_submission: "partners.view",
  interview: "recruitment.view",
  offer: "recruitment.view",
  cv_submission: "candidates.view",
  booking_slot: "recruitment.assessments",
  help_request: "candidates.manage",
} as const satisfies Record<RelatedEntityType, PlatformPermission | null>;

/** Record pages that show the "Tasks and follow-ups" card (and accept one-click follow-ups). */
export const RECORD_TASK_TYPES = ["cv_submission", "organization", "requirement", "booking_slot", "help_request"] as const satisfies readonly RelatedEntityType[];
export type RecordTaskType = (typeof RECORD_TASK_TYPES)[number];

export const QUICK_FOLLOW_UP_LABELS = { tomorrow: "Tomorrow", in_3_days: "In 3 days", next_week: "Next week" } as const;
export type QuickFollowUpWhen = keyof typeof QUICK_FOLLOW_UP_LABELS;
export const QUICK_FOLLOW_UP_VALUES = Object.keys(QUICK_FOLLOW_UP_LABELS) as [QuickFollowUpWhen, ...QuickFollowUpWhen[]];
const QUICK_FOLLOW_UP_DAYS: Record<QuickFollowUpWhen, number> = { tomorrow: 1, in_3_days: 3, next_week: 7 };

/** List views of /admin/tasks ("team" needs tasks.team; "record" needs the record's permission). */
export const TASK_VIEW_LABELS = {
  today: "Today",
  overdue: "Overdue",
  upcoming: "Upcoming",
  done: "Done",
  created: "Created by me",
  team: "Team",
  record: "This record",
} as const;
export type TaskView = keyof typeof TASK_VIEW_LABELS;
export const TASK_VIEWS = Object.keys(TASK_VIEW_LABELS) as [TaskView, ...TaskView[]];

/** The Done view looks this far back. */
export const DONE_VIEW_DAYS = 90;
/** A snooze can move a task at most this far ahead. */
export const SNOOZE_MAX_DAYS = 90;
/** Open tasks listed on a record card (the rest are one click away). */
export const RECORD_CARD_LIMIT = 10;

export const OPEN_TASK_STATUSES = ["todo", "in_progress"] as const satisfies readonly StaffTaskStatus[];

export function isOpenTask(status: StaffTaskStatus): boolean {
  return status === "todo" || status === "in_progress";
}

/** Open and past its due time. */
export function isTaskOverdue(task: { status: StaffTaskStatus; dueAt: Date | null }, now: Date): boolean {
  return isOpenTask(task.status) && task.dueAt !== null && task.dueAt.getTime() < now.getTime();
}

export function snoozedText(count: number): string {
  return `Snoozed ${count} ${count === 1 ? "time" : "times"}`;
}

// ---------------------------------------------------------------------------
// Who may see and change a task
// ---------------------------------------------------------------------------

/** The parts of a StaffContext the rules need (a StaffContext fits). */
export type TaskViewer = { user: { id: string }; isSuperAdmin: boolean; permissions: ReadonlySet<string> };
type TaskPeople = { createdByUserId: string | null; assignedToUserId: string | null };

/** Super admins and holders of tasks.team see every task, the Team view and the workload. */
export function canSeeAllTasks(viewer: TaskViewer): boolean {
  return viewer.isSuperAdmin || viewer.permissions.has("tasks.team");
}

/** Link types whose tasks the viewer sees because they can open that kind of record. */
export function relatedTypesFor(permissions: ReadonlySet<string>): RelatedEntityType[] {
  return (Object.keys(RELATED_ENTITY_PERMISSION) as RelatedEntityType[]).filter((type) => {
    const permission = RELATED_ENTITY_PERMISSION[type];
    return permission !== null && permissions.has(permission);
  });
}

/** Created by me, assigned to me, linked to a record I can open, or I see all tasks. */
export function canSeeTask(viewer: TaskViewer, task: TaskPeople & { relatedType: string | null }): boolean {
  if (canSeeAllTasks(viewer) || task.createdByUserId === viewer.user.id || task.assignedToUserId === viewer.user.id) return true;
  return task.relatedType !== null && (relatedTypesFor(viewer.permissions) as string[]).includes(task.relatedType);
}

/** Edit, reassign, complete, snooze, reopen or cancel: the creator, the assignee, tasks.team or a super admin. */
export function canEditTask(viewer: TaskViewer, task: TaskPeople): boolean {
  return canSeeAllTasks(viewer) || task.createdByUserId === viewer.user.id || task.assignedToUserId === viewer.user.id;
}

/** "CV VSG-CV-000123", "Requirement VSG-REQ-000045", an organisation's name, or just the kind when no label is known. */
export function relatedText(type: RelatedEntityType, label: string | null): string {
  if (type === "organization") return label ?? RELATED_ENTITY_LABELS.organization;
  return label ? `${RELATED_ENTITY_LABELS[type]} ${label}` : RELATED_ENTITY_LABELS[type];
}

/** Title of a one-click follow-up: codes or a business name only, never a person's name or phone. */
export function followUpTitle(type: RelatedEntityType, label: string | null): string {
  return `Follow up: ${relatedText(type, label)}`.slice(0, 200);
}

// ---------------------------------------------------------------------------
// Times (wall-clock in a zone)
// ---------------------------------------------------------------------------

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Local date and HH:mm of an instant in a zone. */
function wallClock(at: Date, zone: string): { date: string; time: string } {
  const local = utcToZonedLocal(at, zone);
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

function at(date: string, time: string, zone: string): Date {
  return zonedLocalToUtc(`${date}T${time}`, zone);
}

function weekday(date: string): number {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

function morningTime(hour: number): string {
  const h = Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 9;
  return `${pad(h)}:00`;
}

/** The given number of days from today (in the zone), at the morning hour. */
function morningIn(days: number, now: Date, zone: string, morningHour: number): Date {
  return at(addDays(localDate(now, zone), days), morningTime(morningHour), zone);
}

export const SNOOZE_PRESET_LABELS = { hour: "In 1 hour", tomorrow: "Tomorrow morning", monday: "Next Monday morning" } as const;
export type SnoozeKey = keyof typeof SNOOZE_PRESET_LABELS;
export const SNOOZE_PRESET_VALUES = Object.keys(SNOOZE_PRESET_LABELS) as [SnoozeKey, ...SnoozeKey[]];
export type SnoozeOption = { key: SnoozeKey; label: string; until: Date };

/**
 * End of a preset snooze counted from `now`: one hour later, tomorrow at the morning hour, or next Monday at the
 * morning hour (a week ahead on a Monday). The server works it out when the preset is picked, so a page left open
 * never snoozes to a time worked out when it was loaded.
 */
export function snoozePresetUntil(key: SnoozeKey, now: Date, zone: string, morningHour: number): Date {
  if (key === "hour") return new Date(now.getTime() + HOUR_MS);
  if (key === "tomorrow") return morningIn(1, now, zone, morningHour);
  return morningIn((1 - weekday(localDate(now, zone)) + 7) % 7 || 7, now, zone, morningHour);
}

/** Every preset with its end as of `now` (the Snooze menu shows these times when it opens). */
export function snoozeOptions(now: Date, zone: string, morningHour: number): SnoozeOption[] {
  return SNOOZE_PRESET_VALUES.map((key) => ({ key, label: SNOOZE_PRESET_LABELS[key], until: snoozePresetUntil(key, now, zone, morningHour) }));
}

/** Due time of a one-click follow-up: 1, 3 or 7 days from today at the morning hour. */
export function quickFollowUpDue(when: QuickFollowUpWhen, now: Date, zone: string, morningHour: number): Date {
  return morningIn(QUICK_FOLLOW_UP_DAYS[when], now, zone, morningHour);
}

/** Is a snooze time acceptable (in the future, at most SNOOZE_MAX_DAYS ahead)? */
export function snoozeAllowed(until: Date, now: Date): boolean {
  const ms = until.getTime() - now.getTime();
  return ms > 0 && ms <= SNOOZE_MAX_DAYS * DAY_MS;
}

function monthDate(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const total = m - 1 + months;
  const year = y + Math.floor(total / 12);
  const month = (((total % 12) + 12) % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(Math.min(d, lastDay))}`;
}

function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number) as [number, number];
  const [ty, tm] = to.split("-").map(Number) as [number, number];
  return (ty - fy) * 12 + (tm - fm);
}

function daysBetween(from: string, to: string): number {
  return Math.round((new Date(`${to}T00:00:00.000Z`).getTime() - new Date(`${from}T00:00:00.000Z`).getTime()) / DAY_MS);
}

/**
 * Due time of the next task in a series, counted from `base` (the first due time of the finished task, before any
 * snooze): the same local clock time on the next day (Monday to Saturday skips Sundays), week or month (the 29th to
 * 31st move to the last day of a shorter month). Occurrences already passed are skipped, so the next task is always
 * due after `now`. Null for a task that does not repeat.
 */
export function nextOccurrence(base: Date, recurrence: StaffTaskRecurrence, zone: string, now: Date): Date | null {
  if (recurrence === "none") return null;
  const { date: baseDate, time } = wallClock(base, zone);
  const today = localDate(now, zone);
  const later = (candidate: Date) => candidate.getTime() > now.getTime() && candidate.getTime() > base.getTime();

  if (recurrence === "daily" || recurrence === "mon_sat") {
    const yesterday = addDays(today, -1);
    let day = baseDate > yesterday ? baseDate : yesterday;
    for (let i = 0; i < 14; i += 1) {
      day = addDays(day, 1);
      if (recurrence === "mon_sat" && weekday(day) === 0) continue;
      const candidate = at(day, time, zone);
      if (later(candidate)) return candidate;
    }
    return null;
  }

  if (recurrence === "weekly") {
    const start = Math.max(1, Math.floor(daysBetween(baseDate, today) / 7));
    for (let k = start; k < start + 4; k += 1) {
      const candidate = at(addDays(baseDate, 7 * k), time, zone);
      if (later(candidate)) return candidate;
    }
    return null;
  }

  const start = Math.max(1, monthsBetween(baseDate, today));
  for (let k = start; k < start + 4; k += 1) {
    const candidate = at(monthDate(baseDate, k), time, zone);
    if (later(candidate)) return candidate;
  }
  return null;
}

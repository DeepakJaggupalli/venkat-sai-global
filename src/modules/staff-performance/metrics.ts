/**
 * Staff performance: what each number counts, who may open the list behind it, and the page's search params (pure,
 * client-safe). Every number comes from a column that records the staff member who did the work, or from the audit
 * log; records without such a column are listed in NOT_COUNTED instead. The SQL is in queries.ts. Periods are the
 * owner report's (`reportRange`): this file only adds the sort.
 */
import { z } from "zod";

import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import type { SearchParams } from "@/lib/http";
import { reportHref, reportParamsSchema } from "@/modules/owner-report/periods";
import type { CountPair, ReportKind } from "@/modules/owner-report/types";

export const STAFF_PERFORMANCE_PATH = "/admin/reports/staff";
/** The manager "team view" key and the business-summary key (decision 3 of wave 7): both are needed. */
export const STAFF_PERFORMANCE_PERMISSIONS = ["tasks.team", "dashboard.view"] as const satisfies readonly PlatformPermission[];
export const STAFF_PERFORMANCE_AUDIT = { viewed: "staff_performance.viewed" } as const;

export const STAFF_METRIC_KEYS = [
  "cvs_moved",
  "cvs_added",
  "bookings",
  "callbacks",
  "tasks_done",
  "tasks_overdue",
  "interviews",
  "cvs_selected",
  "day_selected",
  "departures",
  "help_closed",
  "wa_opened",
] as const;
export type StaffMetricKey = (typeof STAFF_METRIC_KEYS)[number];

export type StaffMetricDef = {
  key: StaffMetricKey;
  /** Column heading. */
  label: string;
  /** What the number counts, in plain words (the "What each number counts" list). */
  counts: string;
  /** count: the period compared with the period before. now: the state right now (no comparison). */
  kind: "count" | "now";
  /** The switch of the feature it counts: off = the column is not shown and its query never runs. */
  feature?: FeatureKey;
  /** All of these are needed to open the list the number links to (otherwise the number is plain text). */
  linkPermissions: readonly PlatformPermission[];
  /** The list behind the number (filtered to the person where that list can filter by person). None: no list shows it. */
  href?: (userId: string) => string;
};

const fixed = (href: string) => () => href;
const teamTasks = (userId: string) => `/admin/tasks?view=team&assignee=${userId}`;
const CV_LIST: readonly PlatformPermission[] = ["candidates.view"];
const BOOKINGS: readonly PlatformPermission[] = ["recruitment.assessments"];

export const STAFF_METRIC_DEFS: readonly StaffMetricDef[] = [
  {
    key: "cvs_moved",
    label: "CVs moved to a new stage",
    counts: "Different CVs the person moved to another stage (stage history with their name; the first stage a CV gets on arrival is not counted).",
    kind: "count",
    linkPermissions: CV_LIST,
    href: fixed("/admin/cv-submissions"),
  },
  {
    key: "cvs_added",
    label: "CVs added",
    counts: "CVs created by the person's Excel imports, plus CVs they added one by one, for example from a call-back request (audit log).",
    kind: "count",
    linkPermissions: CV_LIST,
    href: fixed("/admin/cv-submissions"),
  },
  {
    key: "bookings",
    label: "Bookings made",
    counts: "Bookings for trade test, training or interview days the person made for someone (not cancelled). Bookings people made on the website are not counted.",
    kind: "count",
    feature: "site.bookings",
    linkPermissions: BOOKINGS,
    href: fixed("/admin/bookings"),
  },
  {
    key: "callbacks",
    label: "Call-backs handled",
    counts: "Different call-back requests where the person saved the outcome of a call (audit log).",
    kind: "count",
    feature: "site.callbacks",
    linkPermissions: ["candidates.manage"],
    href: fixed("/admin/call-backs?tab=done"),
  },
  {
    key: "tasks_done",
    label: "Tasks done",
    counts: "Tasks and follow-ups the person marked done in the period.",
    kind: "count",
    feature: "ops.staff_tasks",
    // Not linked: the team list shows open tasks only, and the Done list is the viewer's own.
    linkPermissions: ["tasks.team"],
  },
  {
    key: "tasks_overdue",
    label: "Tasks overdue now",
    counts: "Open tasks assigned to the person that are past their due time right now. Not compared with the period before.",
    kind: "now",
    feature: "ops.staff_tasks",
    linkPermissions: ["tasks.team"],
    href: teamTasks,
  },
  {
    key: "interviews",
    label: "Interviews arranged",
    counts: "Employer Portal interviews the person scheduled (audit log). Interviews an employer scheduled are not counted.",
    kind: "count",
    feature: "portal.employer",
    linkPermissions: ["recruitment.view"],
    href: fixed("/admin/interviews"),
  },
  {
    key: "cvs_selected",
    label: "CVs moved to Selected",
    counts: "Different CVs the person moved to Selected.",
    kind: "count",
    linkPermissions: CV_LIST,
    href: fixed("/admin/cv-submissions?status=selected"),
  },
  {
    key: "day_selected",
    label: "Selected at interview days",
    counts: "Interview day bookings where the person recorded the result Selected. A separate record from CVs moved to Selected: the two are never added, as one worker can be in both.",
    kind: "count",
    feature: "ops.interview_days",
    linkPermissions: BOOKINGS,
    href: fixed("/admin/bookings"),
  },
  {
    key: "departures",
    label: "CVs moved to Departed",
    counts: "Different CVs the person moved to Departed.",
    kind: "count",
    linkPermissions: CV_LIST,
    href: fixed("/admin/cv-submissions?status=departed"),
  },
  {
    key: "help_closed",
    label: "Help requests closed",
    counts: "Help requests from workers abroad that the person closed.",
    kind: "count",
    feature: "ops.help_requests",
    linkPermissions: ["candidates.manage"],
    href: fixed("/admin/help-requests?status=resolved"),
  },
  {
    key: "wa_opened",
    label: "WhatsApp chats opened",
    counts: "People in WhatsApp batches whose chat the person opened first.",
    kind: "count",
    feature: "ops.whatsapp_batches",
    linkPermissions: ["candidates.manage", "candidates.view"],
    href: fixed("/admin/whatsapp"),
  },
];

/** Work this page cannot give to a person, and why (shown under the table). */
export type NotCountedItem = { label: string; reason: string };

export const NOT_COUNTED: readonly NotCountedItem[] = [
  {
    label: "CVs people sent themselves",
    reason: "CVs from the website, a requirement poster or a sourcing partner were sent by the person or the partner, not by a staff member.",
  },
  {
    label: "Stage changes saved by the system",
    reason: "Stages the system set (for example Received when a CV arrives) carry no staff name.",
  },
  {
    label: "People Portal placements that departed",
    reason: "The travel record of a placement does not record which staff member marked the departure.",
  },
  {
    label: "Phone calls and WhatsApp messages outside a WhatsApp batch",
    reason: "We keep no record of who made them.",
  },
];

/** The columns this viewer gets: switched-off features are left out. */
export function visibleStaffMetrics(on: (feature: FeatureKey) => boolean): StaffMetricDef[] {
  return STAFF_METRIC_DEFS.filter((m) => !m.feature || on(m.feature));
}

export const STAFF_SORT_KEYS = ["name", ...STAFF_METRIC_KEYS] as const;
export type StaffSortKey = (typeof STAFF_SORT_KEYS)[number];

/** `?period=week|month&start=YYYY-MM-DD&sort=<column>&dir=asc|desc`; anything unexpected falls back to the default. */
export const staffPerformanceParamsSchema = reportParamsSchema.extend({
  sort: z.enum(STAFF_SORT_KEYS).catch("name"),
  dir: z.enum(["asc", "desc"]).catch("asc"),
});
export type StaffPerformanceParams = z.infer<typeof staffPerformanceParamsSchema>;

/** Page link of a period, keeping the sort (the default sort is left out of the URL). */
export function staffPerformanceHref(kind: ReportKind, start?: string | null, sort?: { by: StaffSortKey; dir: "asc" | "desc" }): string {
  const base = reportHref(STAFF_PERFORMANCE_PATH, kind, start);
  if (!sort || (sort.by === "name" && sort.dir === "asc")) return base;
  return `${base}&sort=${sort.by}&dir=${sort.dir}`;
}

/** The search params the table's sort links keep (the period only, validated). */
export function periodSearchParams(kind: ReportKind, start: string | null): SearchParams {
  return start ? { period: kind, start } : { period: kind };
}

export type StaffPerformanceRow = {
  userId: string;
  name: string;
  /** One pair per visible column ("now" columns use `current` only). */
  values: Record<StaffMetricKey, CountPair>;
};

const ZERO: CountPair = { current: 0, previous: 0 };

/** A row with every column at zero. */
export function emptyValues(): Record<StaffMetricKey, CountPair> {
  return Object.fromEntries(STAFF_METRIC_KEYS.map((k) => [k, ZERO])) as Record<StaffMetricKey, CountPair>;
}

/** Rows sorted by name, or by a column's number for the period (ties by name). Never reorders the input array. */
export function sortStaffRows(rows: readonly StaffPerformanceRow[], by: StaffSortKey, dir: "asc" | "desc"): StaffPerformanceRow[] {
  const byName = (a: StaffPerformanceRow, b: StaffPerformanceRow) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.userId.localeCompare(b.userId);
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (by === "name") return sign * byName(a, b);
    return sign * (a.values[by].current - b.values[by].current) || byName(a, b);
  });
}

/** The largest number of a column for the period (the bars are drawn against it). */
export function columnMax(rows: readonly StaffPerformanceRow[], key: StaffMetricKey): number {
  return rows.reduce((max, r) => Math.max(max, r.values[key].current), 0);
}

/** Anything to show for these columns (either period, or "now")? */
export function hasAnyActivity(rows: readonly StaffPerformanceRow[], keys: readonly StaffMetricKey[]): boolean {
  return rows.some((r) => keys.some((k) => r.values[k].current > 0 || r.values[k].previous > 0));
}

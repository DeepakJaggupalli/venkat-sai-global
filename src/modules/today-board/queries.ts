import "server-only";

import { unstable_rethrow } from "next/navigation";

import type { Tone } from "@/components/shared/tones";
import type { FeatureKey } from "@/config/features";
import { formatDateTime, formatRelative } from "@/lib/format";
import type { PageQuery } from "@/lib/http";
import { logger } from "@/lib/logger";
import { localDate } from "@/modules/analytics/range";
import { listApprovals } from "@/modules/approvals/service";
import { listSlotsForStaff } from "@/modules/bookings/queries";
import { formatTimeRange, VENUE_TIME_ZONE, venueNow } from "@/modules/bookings/rules";
import { BOOKING_KIND_LABELS, BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";
import { countCallbackTabs, listCallbacks } from "@/modules/callbacks/queries";
import { CALLBACK_PERMISSION, CALLBACK_TOPIC_LABELS, type CallbackTab } from "@/modules/callbacks/rules";
import { countOpenContractChecks } from "@/modules/contract-checks/service";
import { listRequestsForStaff } from "@/modules/document-requests/queries";
import { HELP_KIND_LABELS, HELP_STATUS_LABELS, HELP_STATUS_TONE } from "@/modules/help-requests/labels";
import { countHelpRequests, listHelpRequests } from "@/modules/help-requests/queries";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { viewerZone } from "@/modules/office-calendar/queries";
import { calendarHref, visibleTypes } from "@/modules/office-calendar/rules";
import { loadCalendarItems } from "@/modules/office-calendar/sources";
import type { CalendarType } from "@/modules/office-calendar/types";
import { listStaffTasks, taskViewCounts } from "@/modules/operations/queries";
import { staffZone } from "@/modules/operations/task-access";
import { countSalaryChecks } from "@/modules/salary-checks/queries";
import { getSetting } from "@/modules/settings";
import { listTravelBoard } from "@/modules/travel-steps/queries";
import { MEDICAL_VISA_FEATURE, TRAVEL_BLOCK_LABELS, TRAVEL_STEP_LABELS, TRAVEL_STEPS_PERMISSION } from "@/modules/travel-steps/rules";
import { listQueueDays } from "@/modules/walkin-queue/queries";
import { QUEUE_PERMISSION } from "@/modules/walkin-queue/schemas";

/**
 * Today board of the Command Centre home (switch ops.today_board): read-only. Every block reuses the public queries
 * of the module that owns the page it links to, and runs only when its own switch is on and the viewer passes that
 * page's requireStaff() rule (permissions, never role names). A block whose query fails shows "could not load"; the
 * rest of the board still renders.
 */

/** Rows listed per block (setting today_board.item_limit, kept within 3..20); the count and "Open all" cover the rest. */
const ITEM_LIMIT_MIN = 3;
const ITEM_LIMIT_MAX = 20;
const ITEM_LIMIT_DEFAULT = 5;

async function itemLimit(): Promise<number> {
  const raw = await getSetting("today_board.item_limit").catch(() => ITEM_LIMIT_DEFAULT);
  const n = typeof raw === "number" && Number.isFinite(raw) ? Math.round(raw) : ITEM_LIMIT_DEFAULT;
  return Math.min(ITEM_LIMIT_MAX, Math.max(ITEM_LIMIT_MIN, n));
}

export type TodayBlockKey = "help" | "tasks" | "schedule" | "queue" | "callbacks" | "problems" | "documents" | "travel";

export type TodayLink = { label: string; href: string };

export type TodayItem = {
  id: string;
  title: string;
  meta: string | null;
  href: string;
  status: { label: string; tone: Tone } | null;
  /** A second link on the row (day badges of a slot). `label` is spoken in full by screen readers. */
  extra: (TodayLink & { srLabel: string }) | null;
};

/** A count that opens a filtered list ("2 overdue"). */
export type TodayChip = { key: string; count: number; label: string; href: string };

export type TodayBlock = {
  key: TodayBlockKey;
  title: string;
  /** Null when the block failed to load. */
  count: number | null;
  /** How many rows exist behind `items` ("Showing 5 of N"), when the count is not a count of rows (waiting tokens). */
  rowTotal: number | null;
  /** Word after the count: "3 due", "2 waiting". */
  countLabel: string;
  items: TodayItem[];
  chips: TodayChip[];
  openAll: TodayLink;
  empty: { title: string; description: string; action?: TodayLink };
  /** A source of the block did not load (the rest did). */
  note: string | null;
  failed: boolean;
};

export type TodayBoard = {
  blocks: TodayBlock[];
  /** Sum of the block counts: "N things need you today". */
  needsYou: number;
};

const FIRST = (pageSize: number): PageQuery => ({ page: 1, pageSize, offset: 0 });

type BlockBase = Omit<TodayBlock, "count" | "rowTotal" | "items" | "chips" | "note" | "failed">;
type BlockData = Pick<TodayBlock, "count" | "items"> & Partial<Pick<TodayBlock, "rowTotal" | "chips" | "note">>;

/**
 * Runs one block's queries. A failure is logged by block (error name and database code only: a failed query's
 * message can carry parameters) and the block shows "could not load". Next.js control flow is rethrown.
 */
async function block(base: BlockBase, load: () => Promise<BlockData>): Promise<TodayBlock> {
  try {
    const data = await load();
    return { ...base, rowTotal: null, chips: [], note: null, ...data, failed: false };
  } catch (error) {
    unstable_rethrow(error);
    const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
    logger.warn("Today board block failed", { block: base.key, errorName: error instanceof Error ? error.name : typeof error, code: typeof cause?.code === "string" ? cause.code : undefined });
    return { ...base, count: null, rowTotal: null, items: [], chips: [], note: null, failed: true };
  }
}

/** "3:00 pm" in a zone. */
function clock(at: Date, zone: string): string {
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: zone }).format(at).toLowerCase();
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

const chip = (key: string, count: number, label: string, href: string): TodayChip[] => (count > 0 ? [{ key, count, label, href }] : []);

const BADGE_KINDS: readonly string[] = ["interview", "trade_test"];

// ---------------------------------------------------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------------------------------------------------

/** Urgent help requests from workers abroad (the help requests page: candidates.manage). */
function helpBlock(ctx: StaffContext, limit: number): Promise<TodayBlock> {
  return block(
    {
      key: "help",
      title: "Help requests",
      countLabel: "open",
      openAll: { label: "All help requests", href: "/admin/help-requests" },
      empty: { title: "No open help requests", description: "When a worker abroad presses the help button, the request shows here first." },
    },
    async () => {
      const counts = await countHelpRequests(ctx);
      const open = counts.open > 0 ? await listHelpRequests(ctx, "open") : [];
      const busy = open.length < limit && counts.in_progress > 0 ? await listHelpRequests(ctx, "in_progress") : [];
      const items = [...open, ...busy].slice(0, limit).map(
        (r): TodayItem => ({
          id: r.id,
          title: `${HELP_KIND_LABELS[r.kind]}: ${r.name ?? r.code}`,
          meta: [r.code, r.countryName, r.assigneeName ? `With ${r.assigneeName}` : null, `Sent ${formatRelative(r.createdAt)}`].filter(Boolean).join(" · "),
          href: `/admin/help-requests/${r.id}`,
          status: { label: HELP_STATUS_LABELS[r.status], tone: HELP_STATUS_TONE[r.status] },
          extra: null,
        }),
      );
      return {
        count: counts.open + counts.in_progress,
        items,
        chips: [...chip("open", counts.open, "waiting", "/admin/help-requests?status=open"), ...chip("in_progress", counts.in_progress, "in progress", "/admin/help-requests?status=in_progress")],
      };
    },
  );
}

/** My open tasks due today or overdue (My tasks is open to every staff member; the Today tab holds both). */
function tasksBlock(ctx: StaffContext, now: Date, limit: number): Promise<TodayBlock> {
  const zone = staffZone(ctx);
  return block(
    {
      key: "tasks",
      title: "My tasks",
      countLabel: "for today",
      openAll: { label: "All my tasks", href: "/admin/tasks" },
      empty: { title: "Nothing due today", description: "Your tasks due today, overdue ones and tasks with no due time show here." },
    },
    async () => {
      const [counts, list] = await Promise.all([taskViewCounts(ctx, now), listStaffTasks(ctx, { view: "today" }, FIRST(limit), now)]);
      const items = list.items.map((t): TodayItem => {
        const overdue = t.dueAt !== null && t.dueAt.getTime() < now.getTime();
        const due = !t.dueAt ? "No due time" : overdue ? `Was due ${formatDateTime(t.dueAt, { timeZone: zone })}` : `Due today at ${clock(t.dueAt, zone)}`;
        return {
          id: t.id,
          title: t.title,
          meta: [due, t.relatedLabel].filter(Boolean).join(" · "),
          href: `/admin/tasks?task=${t.id}`,
          status: overdue ? { label: "Overdue", tone: "warning" } : null,
          extra: null,
        };
      });
      return { count: counts.today, items, chips: chip("overdue", counts.overdue, "overdue", "/admin/tasks?view=overdue") };
    },
  );
}

const SCHEDULE_TYPES: readonly CalendarType[] = ["interview", "trade_test", "training"];

/**
 * Today's interviews, trade tests and training: from the office calendar (each source follows its own page rule and
 * switch), else today's booking dates (recruitment.assessments). Null when the viewer can see neither.
 */
function scheduleBlock(ctx: StaffContext, on: ReadonlySet<FeatureKey>, now: Date, limit: number): Promise<TodayBlock> | null {
  const badges = on.has("ops.day_badges") && staffCan(ctx, "recruitment.assessments");
  const badgeLink = (slotId: string, kind: string, title: string): TodayItem["extra"] =>
    badges && BADGE_KINDS.includes(kind) ? { label: "Badges", srLabel: `Print day badges for ${title}`, href: `/admin/bookings/${slotId}/badges` } : null;
  const empty = { title: "Nothing booked for today", description: "Interviews, trade tests and training held today show here with their times." };

  if (on.has("ops.office_calendar")) {
    const selected = visibleTypes(ctx.permissions, on).filter((t) => SCHEDULE_TYPES.includes(t));
    if (selected.length === 0) return null;
    const zone = viewerZone(ctx);
    const today = localDate(now, zone);
    return block(
      {
        key: "schedule",
        title: "Today's interviews, tests and training",
        countLabel: "today",
        openAll: { label: "Open the calendar", href: calendarHref({ view: "agenda", types: selected, today }) },
        empty,
      },
      async () => {
        const loaded = await loadCalendarItems(ctx, { from: today, to: today, zone, selected, limit: 50, now, forFeed: false, enabled: on });
        const items = loaded.items.slice(0, limit).map((item): TodayItem => {
          const when = item.allDay || !item.start ? "All day" : item.end ? `${clock(item.start, zone)} to ${clock(item.end, zone)}` : clock(item.start, zone);
          return {
            id: item.key,
            title: item.title,
            meta: [when, item.detail].filter(Boolean).join(" · "),
            href: item.href,
            status: item.status,
            extra: item.source === "booking_slot" ? badgeLink(item.id, item.type, item.title) : null,
          };
        });
        return { count: loaded.items.length, items, note: loaded.failed.length ? "Some kinds of dates did not load. Open the calendar to try again." : null };
      },
    );
  }

  if (!staffCan(ctx, BOOKINGS_PERMISSION)) return null;
  return block(
    {
      key: "schedule",
      title: "Today's test and training dates",
      countLabel: "today",
      openAll: { label: "All dates", href: "/admin/bookings" },
      empty: { ...empty, action: { label: "Open a new date", href: "/admin/bookings/new" } },
    },
    async () => {
      // Upcoming slots come soonest first, so today's are at the top of the first page.
      const list = await listSlotsForStaff(ctx, { when: "upcoming" }, FIRST(50), now);
      const today = venueNow(now).date;
      const rows = list.items.filter((s) => s.date === today && s.status !== "cancelled");
      const items = rows.slice(0, limit).map((s): TodayItem => {
        const title = `${BOOKING_KIND_LABELS[s.kind]}: ${s.title}`;
        return {
          id: s.id,
          title,
          meta: [formatTimeRange(s.startTime, s.endTime), `${s.bookedSeats} of ${s.capacity} seats booked`, s.venue].join(" · "),
          href: `/admin/bookings/${s.id}`,
          status: s.status === "closed" ? { label: "Closed for booking", tone: "neutral" } : null,
          extra: badgeLink(s.id, s.kind, title),
        };
      });
      return { count: rows.length, items };
    },
  );
}

/** Today's open token queues (queue pages: recruitment.assessments + ops.walkin_queue). */
function queueBlock(ctx: StaffContext, now: Date, limit: number): Promise<TodayBlock> {
  return block(
    {
      key: "queue",
      title: "Token queue",
      countLabel: "waiting",
      openAll: { label: "All queues", href: "/admin/queue" },
      empty: { title: "No token queue today", description: "On an interview or test day, start a queue so people wait by number.", action: { label: "Start a queue", href: "/admin/queue/new" } },
    },
    async () => {
      const { current } = await listQueueDays(ctx, now);
      const date = venueNow(now).date;
      const today = current.filter((d) => d.date === date);
      return {
        count: today.reduce((sum, d) => sum + d.waiting, 0),
        rowTotal: today.length,
        items: today.slice(0, limit).map(
          (d): TodayItem => ({
            id: d.id,
            title: d.title ? `${d.title} · ${d.venue}` : d.venue,
            meta: `${d.waiting} waiting · ${d.served} served · ${plural(d.issued, "token")} given`,
            href: `/admin/queue/${d.id}`,
            status: null,
            extra: null,
          }),
        ),
      };
    },
  );
}

const CALLBACK_STATUS: Record<"overdue" | "due" | "new", { label: string; tone: Tone }> = {
  overdue: { label: "Overdue", tone: "warning" },
  due: { label: "Due now", tone: "info" },
  new: { label: "New", tone: "neutral" },
};

/** Call-backs to make: overdue, due now and new (Call-backs page: candidates.manage + site.callbacks). */
function callbacksBlock(ctx: StaffContext, now: Date, limit: number): Promise<TodayBlock> {
  return block(
    {
      key: "callbacks",
      title: "Call-backs",
      countLabel: "to call",
      openAll: { label: "All call-backs", href: "/admin/call-backs" },
      empty: { title: "No calls waiting", description: "People who ask us to phone them from the website show here when their call is due." },
    },
    async () => {
      const search = { topic: null, language: null, mine: false, q: null };
      const tabs: ("overdue" | "due" | "new")[] = ["overdue", "due", "new"];
      const counts = await countCallbackTabs(ctx, search, now);
      const lists = await Promise.all(tabs.map((tab) => (counts[tab] > 0 ? listCallbacks(ctx, { ...search, tab }, FIRST(limit), now).then((r) => r.items) : Promise.resolve([]))));
      const items = tabs
        .flatMap((tab, i) => (lists[i] ?? []).map((c) => ({ tab, c })))
        .slice(0, limit)
        .map(
          ({ tab, c }): TodayItem => ({
            id: c.id,
            title: c.name,
            meta: [CALLBACK_TOPIC_LABELS[c.topic], tab === "new" ? null : `${tab === "overdue" ? "Was due by" : "Call by"} ${formatDateTime(c.dueBy, { timeZone: VENUE_TIME_ZONE })} India time`, c.attempts > 0 ? `Tried ${plural(c.attempts, "time")}` : null].filter(Boolean).join(" · "),
            href: `/admin/call-backs/${c.id}`,
            status: CALLBACK_STATUS[tab],
            extra: null,
          }),
        );
      const tabChip = (tab: CallbackTab, label: string) => chip(tab, counts[tab], label, `/admin/call-backs?tab=${tab}`);
      return { count: counts.overdue + counts.due + counts.new, items, chips: [...tabChip("overdue", "overdue"), ...tabChip("due", "due now"), ...tabChip("new", "new")] };
    },
  );
}

/** Salary and contract problems reported by workers abroad (check-in pages: candidates.manage). */
function problemsBlock(ctx: StaffContext, on: ReadonlySet<FeatureKey>): Promise<TodayBlock> {
  const salaryOn = on.has("ops.salary_checks");
  const contractsOn = on.has("ops.contract_checks");
  return block(
    {
      key: "problems",
      title: "Salary and contract problems",
      countLabel: "open",
      openAll: salaryOn ? { label: "Salary checks", href: "/admin/checkins/salary" } : { label: "Contract checks", href: "/admin/checkins/contracts" },
      empty: { title: "No open problems", description: "Workers who say their salary is late or their job is not as in the contract show here." },
    },
    async () => {
      const [salary, contracts] = await Promise.all([salaryOn ? countSalaryChecks(ctx).then((c) => c.open) : Promise.resolve(0), contractsOn ? countOpenContractChecks(ctx) : Promise.resolve(0)]);
      const items: TodayItem[] = [
        ...(salary > 0
          ? [{ id: "salary", title: "Salary problems from workers", meta: "Late, not paid or paid less", href: "/admin/checkins/salary", status: { label: `${salary} open`, tone: "warning" as const }, extra: null }]
          : []),
        ...(contracts > 0
          ? [{ id: "contracts", title: "Contract problems from workers", meta: "Job or pay not as in the contract", href: "/admin/checkins/contracts", status: { label: `${contracts} open`, tone: "warning" as const }, extra: null }]
          : []),
      ];
      return { count: salary + contracts, rowTotal: items.length, items };
    },
  );
}

/**
 * Documents waiting for staff: uploads on document request links (ops.document_requests; candidates.view and
 * candidates.manage) and candidate documents in the approval centre (approvals.view). Null when the viewer has neither.
 */
function documentsBlock(ctx: StaffContext, on: ReadonlySet<FeatureKey>, now: Date, limit: number): Promise<TodayBlock> | null {
  const requestsOn = on.has("ops.document_requests") && staffCan(ctx, ["candidates.view", "candidates.manage"]);
  const approvalsOn = staffCan(ctx, "approvals.view");
  if (!requestsOn && !approvalsOn) return null;
  const reviewHref = "/admin/document-requests?show=review";
  const approvalsHref = "/admin/approvals?type=candidate_document";
  return block(
    {
      key: "documents",
      title: "Documents to review",
      countLabel: "to check",
      openAll: requestsOn ? { label: "Document requests", href: reviewHref } : { label: "Approval centre", href: approvalsHref },
      empty: { title: "Nothing to review", description: "Documents that workers upload on a request link, and documents sent for approval, show here." },
    },
    async () => {
      const [requests, approvals] = await Promise.all([
        requestsOn ? listRequestsForStaff(ctx, { show: "review", q: null, requirementId: null, page: 1 }, now) : null,
        approvalsOn ? listApprovals({ status: "open", type: "candidate_document" }, FIRST(limit)) : null,
      ]);
      const items: TodayItem[] = [
        ...(requests?.items ?? []).map(
          (r): TodayItem => ({
            id: r.id,
            title: r.personName ?? r.personRef ?? r.code,
            meta: `${r.code} · ${plural(r.waitingReview, "upload")} to check`,
            href: `/admin/document-requests/${r.id}`,
            status: null,
            extra: null,
          }),
        ),
        ...(approvals?.items ?? []).map(
          ({ request }): TodayItem => ({
            id: request.id,
            title: request.title,
            meta: `${request.code} · Candidate document · Sent ${formatRelative(request.createdAt)}`,
            href: `/admin/approvals/${request.id}`,
            status: null,
            extra: null,
          }),
        ),
      ].slice(0, limit);
      const waiting = requests?.total ?? 0;
      const toApprove = approvals?.total ?? 0;
      return {
        count: waiting + toApprove,
        items,
        chips: [...chip("requests", waiting, waiting === 1 ? "request to check" : "requests to check", reviewHref), ...chip("approvals", toApprove, "to approve", approvalsHref)],
      };
    },
  );
}

/** Medical and visa steps that have not moved for medical_visa.stuck_days (tracker: recruitment.mobilisation). */
function travelBlock(ctx: StaffContext, now: Date, limit: number): Promise<TodayBlock> {
  return block(
    {
      key: "travel",
      title: "Stuck medical and visa steps",
      countLabel: "stuck",
      openAll: { label: "Medical and visa tracker", href: "/admin/medical-visa?stuck=1" },
      empty: { title: "Nothing stuck", description: "Workers whose medical, visa or ticket step has not moved for too long show here." },
    },
    async () => {
      const board = await listTravelBoard(ctx, { stuck: "1" }, now);
      return {
        count: board.rows.length,
        items: board.rows.slice(0, limit).map(
          (r): TodayItem => ({
            id: r.key,
            title: `${r.name} (${r.code})`,
            meta: [TRAVEL_STEP_LABELS[r.step], `${plural(r.daysOnStep, "day")} on this step`, r.employerName].filter(Boolean).join(" · "),
            href: r.href,
            status: r.block ? { label: TRAVEL_BLOCK_LABELS[r.block], tone: "danger" } : { label: "Stuck", tone: "warning" },
            extra: null,
          }),
        ),
        note: board.truncated ? "The tracker has more workers than it lists at once. Open it to see all." : null,
      };
    },
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Board
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The blocks this staff member may see, most urgent first. Hidden blocks run no query. `on` is the set of switches
 * that are on (enabledFeatures()); the caller checks ops.today_board. Rows per block: setting today_board.item_limit.
 */
export async function getTodayBoard(ctx: StaffContext, on: ReadonlySet<FeatureKey>, now: Date = new Date()): Promise<TodayBoard> {
  const manage = staffCan(ctx, "candidates.manage");
  const limit = await itemLimit();
  const planned: (Promise<TodayBlock> | null)[] = [
    on.has("ops.help_requests") && manage ? helpBlock(ctx, limit) : null,
    on.has("ops.staff_tasks") ? tasksBlock(ctx, now, limit) : null,
    on.has("ops.today_board_schedule") ? scheduleBlock(ctx, on, now, limit) : null,
    on.has("ops.walkin_queue") && staffCan(ctx, QUEUE_PERMISSION) ? queueBlock(ctx, now, limit) : null,
    on.has("site.callbacks") && staffCan(ctx, CALLBACK_PERMISSION) ? callbacksBlock(ctx, now, limit) : null,
    on.has("ops.worker_checkins") && (on.has("ops.salary_checks") || on.has("ops.contract_checks")) && manage ? problemsBlock(ctx, on) : null,
    on.has("ops.today_board_documents") ? documentsBlock(ctx, on, now, limit) : null,
    on.has(MEDICAL_VISA_FEATURE) && staffCan(ctx, TRAVEL_STEPS_PERMISSION) ? travelBlock(ctx, now, limit) : null,
  ];
  const blocks = await Promise.all(planned.filter((p): p is Promise<TodayBlock> => p !== null));
  return { blocks, needsYou: blocks.reduce((sum, b) => sum + (b.count ?? 0), 0) };
}

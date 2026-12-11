import "server-only";

import { and, count, desc, eq, gte, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { tasks, users } from "@/db/schema";
import type { StaffTaskPriority } from "@/db/schema/operations";
import { ActionError } from "@/lib/actions";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { addDays, localDate } from "@/modules/analytics/range";
import type { StaffContext } from "@/modules/identity/authz";
import { zonedLocalToUtc } from "@/modules/recruitment/timezone";

import type { RelatedEntityType } from "./constants";
import { entityExists, entityLabel, entityLabels } from "./entities";
import { staffZone, visibleTaskCondition } from "./task-access";
import { canSeeAllTasks, DONE_VIEW_DAYS, OPEN_TASK_STATUSES, RELATED_ENTITY_PERMISSION, relatedText, type TaskView } from "./task-rules";
import type { StaffTaskRow } from "./work";

/**
 * Staff task reads. Every query applies the visibility rule (task-access.ts). Days ("today", "upcoming") are the
 * viewer's own days: account time zone, else the office zone.
 */

export type StaffTaskListFilters = {
  view: TaskView;
  priority?: StaffTaskPriority;
  /** Team view: one person's tasks. */
  assigneeId?: string;
  /** Record view: the record. */
  relatedType?: RelatedEntityType;
  relatedId?: string;
};

export type StaffTaskListItem = StaffTaskRow & {
  assigneeName: string | null;
  createdByName: string | null;
  /** "CV VSG-CV-000123", an organisation's name, or the kind of record; null for a task linked to nothing. */
  relatedLabel: string | null;
};

const open = () => inArray(tasks.status, [...OPEN_TASK_STATUSES]);

/** 00:00 tomorrow in the zone (the end of "today"). */
function endOfToday(zone: string, now: Date): Date {
  return zonedLocalToUtc(`${addDays(localDate(now, zone), 1)}T00:00`, zone);
}

function isRelatedType(value: string | null): value is RelatedEntityType {
  return value !== null && Object.hasOwn(RELATED_ENTITY_PERMISSION, value);
}

/** Can the viewer open records of this kind (and so list every task on one)? */
function canOpenRecordKind(ctx: StaffContext, type: RelatedEntityType): boolean {
  const permission = RELATED_ENTITY_PERMISSION[type];
  return permission !== null && ctx.permissions.has(permission);
}

/** Tasks on one record; for an organisation also the tasks on its requirements and other records (organisationId). */
function recordCondition(type: RelatedEntityType, id: string): SQL {
  const linked = and(eq(tasks.relatedType, type), eq(tasks.relatedId, id))!;
  return type === "organization" ? or(linked, eq(tasks.organizationId, id))! : linked;
}

function viewConditions(ctx: StaffContext, f: StaffTaskListFilters, now: Date): SQL[] | null {
  const me = ctx.user.id;
  const mine = eq(tasks.assignedToUserId, me);
  switch (f.view) {
    case "today":
      return [mine, open(), or(isNull(tasks.dueAt), lt(tasks.dueAt, endOfToday(staffZone(ctx), now)))!];
    case "overdue":
      return [mine, open(), lt(tasks.dueAt, now)];
    case "upcoming":
      return [mine, open(), gte(tasks.dueAt, endOfToday(staffZone(ctx), now))];
    case "done":
      return [or(mine, eq(tasks.completedByUserId, me))!, inArray(tasks.status, ["done", "cancelled"]), gte(tasks.updatedAt, new Date(now.getTime() - DONE_VIEW_DAYS * 86_400_000))];
    case "created":
      return [eq(tasks.createdByUserId, me), open(), or(isNull(tasks.assignedToUserId), ne(tasks.assignedToUserId, me))!];
    case "team":
      return [open(), ...(f.assigneeId ? [eq(tasks.assignedToUserId, f.assigneeId)] : [])];
    case "record":
      if (!f.relatedType || !f.relatedId || !canOpenRecordKind(ctx, f.relatedType)) return null;
      return [recordCondition(f.relatedType, f.relatedId)];
  }
}

const creator = alias(users, "creator");
const taskColumns = { task: tasks, assigneeName: users.displayName, createdByName: creator.displayName };
type TaskJoinRow = { task: StaffTaskRow; assigneeName: string | null; createdByName: string | null };

/** Readable labels for the linked records of a page of tasks: one small lookup per kind of record. */
async function withLabels(rows: TaskJoinRow[]): Promise<StaffTaskListItem[]> {
  const idsByType = new Map<RelatedEntityType, Set<string>>();
  for (const { task } of rows) {
    if (!isRelatedType(task.relatedType) || !task.relatedId) continue;
    idsByType.set(task.relatedType, (idsByType.get(task.relatedType) ?? new Set<string>()).add(task.relatedId));
  }
  const labels = new Map(await Promise.all([...idsByType].map(async ([type, ids]) => [type, await entityLabels(db, type, [...ids])] as const)));
  return rows.map(({ task, assigneeName, createdByName }) => {
    const type = task.relatedType;
    const relatedLabel = isRelatedType(type) && task.relatedId ? relatedText(type, labels.get(type)?.get(task.relatedId) ?? null) : null;
    return { ...task, assigneeName: assigneeName ?? null, createdByName: createdByName ?? null, relatedLabel };
  });
}

/** One page of a task view (see TASK_VIEW_LABELS), visible tasks only. */
export async function listStaffTasks(ctx: StaffContext, filters: StaffTaskListFilters, page: PageQuery, now: Date = new Date()): Promise<Paginated<StaffTaskListItem>> {
  const view = viewConditions(ctx, filters, now);
  if (!view) return paginated([], 0, page);
  const condition = and(...view, ...(filters.priority ? [eq(tasks.priority, filters.priority)] : []), visibleTaskCondition(ctx));
  const order =
    filters.view === "done"
      ? [sql`coalesce(${tasks.completedAt}, ${tasks.updatedAt}) desc`]
      : [sql`case when ${tasks.status} in ('todo', 'in_progress') then 0 else 1 end`, sql`${tasks.dueAt} asc nulls last`, desc(tasks.createdAt)];
  const [rows, totals] = await Promise.all([
    db
      .select(taskColumns)
      .from(tasks)
      .leftJoin(users, eq(users.id, tasks.assignedToUserId))
      .leftJoin(creator, eq(creator.id, tasks.createdByUserId))
      .where(condition)
      .orderBy(...order)
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ value: count() }).from(tasks).where(condition),
  ]);
  return paginated(await withLabels(rows), totals[0]?.value ?? 0, page);
}

/** One task, or null when it does not exist or the viewer may not see it. */
export async function getStaffTask(ctx: StaffContext, id: string): Promise<StaffTaskListItem | null> {
  const rows = await db
    .select(taskColumns)
    .from(tasks)
    .leftJoin(users, eq(users.id, tasks.assignedToUserId))
    .leftJoin(creator, eq(creator.id, tasks.createdByUserId))
    .where(and(eq(tasks.id, id), visibleTaskCondition(ctx)))
    .limit(1);
  return (await withLabels(rows))[0] ?? null;
}

/**
 * Open tasks on one record for its "Tasks and follow-ups" card (soonest first), with the total. Null when the viewer
 * cannot open that kind of record.
 */
export async function listRecordTasks(ctx: StaffContext, type: RelatedEntityType, id: string, limit: number): Promise<{ items: StaffTaskListItem[]; total: number } | null> {
  if (!canOpenRecordKind(ctx, type)) return null;
  const condition = and(recordCondition(type, id), open(), visibleTaskCondition(ctx));
  const [rows, totals] = await Promise.all([
    db
      .select(taskColumns)
      .from(tasks)
      .leftJoin(users, eq(users.id, tasks.assignedToUserId))
      .leftJoin(creator, eq(creator.id, tasks.createdByUserId))
      .where(condition)
      .orderBy(sql`${tasks.dueAt} asc nulls last`, desc(tasks.createdAt))
      .limit(limit),
    db.select({ value: count() }).from(tasks).where(condition),
  ]);
  return { items: await withLabels(rows), total: totals[0]?.value ?? 0 };
}

/**
 * Heading of the record view ("CV VSG-CV-000123", an organisation's name): null when the viewer cannot open that kind
 * of record or the record does not exist.
 */
export async function recordViewLabel(ctx: StaffContext, type: RelatedEntityType, id: string): Promise<string | null> {
  if (!canOpenRecordKind(ctx, type) || !(await entityExists(db, type, id))) return null;
  return relatedText(type, await entityLabel(db, type, id));
}

/** Counts for the Today and Overdue tabs (my open tasks; Today also holds tasks with no due time). */
export async function taskViewCounts(ctx: StaffContext, now: Date = new Date()): Promise<{ today: number; overdue: number }> {
  const end = endOfToday(staffZone(ctx), now);
  const [row] = await db
    .select({
      today: sql<number>`count(*) filter (where ${tasks.dueAt} is null or ${tasks.dueAt} < ${end})::int`,
      overdue: sql<number>`count(*) filter (where ${tasks.dueAt} < ${now})::int`,
    })
    .from(tasks)
    .where(and(eq(tasks.assignedToUserId, ctx.user.id), open()));
  return { today: row?.today ?? 0, overdue: row?.overdue ?? 0 };
}

export type TeamLoadRow = { userId: string | null; name: string | null; active: boolean; open: number; overdue: number };

/** Open and overdue tasks per person (tasks.team or super admin), most overdue first; unassigned tasks as one row. */
export async function teamTaskLoad(ctx: StaffContext, now: Date = new Date()): Promise<TeamLoadRow[]> {
  if (!canSeeAllTasks(ctx)) throw new ActionError("You do not have access to the team view.", { code: "forbidden" });
  const overdue = sql<number>`count(*) filter (where ${tasks.dueAt} < ${now})::int`;
  const rows = await db
    .select({ userId: tasks.assignedToUserId, name: users.displayName, status: users.status, open: sql<number>`count(*)::int`, overdue })
    .from(tasks)
    .leftJoin(users, eq(users.id, tasks.assignedToUserId))
    .where(open())
    .groupBy(tasks.assignedToUserId, users.displayName, users.status)
    .orderBy(desc(overdue), desc(sql`count(*)`), users.displayName)
    .limit(200);
  return rows.map((r) => ({ userId: r.userId, name: r.name ?? null, active: r.status === "active", open: r.open, overdue: r.overdue }));
}

export type StaffTaskStats = {
  created: number;
  completed: number;
  /** Open tasks past their due time at `now`. */
  openOverdue: number;
  /** Per assignee (user id only; no names, titles or records). */
  byAssignee: { userId: string; created: number; completed: number; openOverdue: number }[];
};

/** Counts for the owner's weekly report: tasks created and completed in [from, to), and open overdue now. */
export async function staffTaskStats(range: { from: Date; to: Date }, now: Date = new Date()): Promise<StaffTaskStats> {
  const rows = await db
    .select({
      userId: tasks.assignedToUserId,
      created: sql<number>`count(*) filter (where ${tasks.createdAt} >= ${range.from} and ${tasks.createdAt} < ${range.to})::int`,
      completed: sql<number>`count(*) filter (where ${tasks.status} = 'done' and ${tasks.completedAt} >= ${range.from} and ${tasks.completedAt} < ${range.to})::int`,
      openOverdue: sql<number>`count(*) filter (where ${tasks.status} in ('todo', 'in_progress') and ${tasks.dueAt} < ${now})::int`,
    })
    .from(tasks)
    .groupBy(tasks.assignedToUserId);
  const sum = (key: "created" | "completed" | "openOverdue") => rows.reduce((total, r) => total + r[key], 0);
  return {
    created: sum("created"),
    completed: sum("completed"),
    openOverdue: sum("openOverdue"),
    byAssignee: rows.flatMap(({ userId, created, completed, openOverdue }) => (userId && created + completed + openOverdue > 0 ? [{ userId, created, completed, openOverdue }] : [])),
  };
}

/** Open task counters for the signed-in staff member (dashboard tile, command centre, calendar "Still open"). */
export async function myTaskCounts(ctx: StaffContext): Promise<{ open: number; overdue: number }> {
  const [row] = await db
    .select({ open: count(), overdue: sql<number>`count(*) filter (where ${tasks.dueAt} < now())::int` })
    .from(tasks)
    .where(and(eq(tasks.assignedToUserId, ctx.user.id), inArray(tasks.status, ["todo", "in_progress"])));
  return { open: row?.open ?? 0, overdue: row?.overdue ?? 0 };
}

import "server-only";

import { and, asc, count, desc, eq, gt, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { callbackRequests, cvSubmissions, leads, tasks, users } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { maskPhone } from "@/lib/format";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

import { CALLBACK_PERMISSION, CALLBACK_TABS, type CallbackTab } from "./rules";
import type { CallbackListSearch } from "./schemas";
import type { CallbackDetail, CallbackListItem } from "./types";

/** Reads of the Call-backs queue (candidates.manage). Numbers are always masked here; revealing is a logged service call. */

function assertQueueStaff(ctx: StaffContext): void {
  if (!staffCan(ctx, CALLBACK_PERMISSION)) throw new ActionError("You do not have permission to see call-back requests.", { code: "forbidden" });
}

function tabCondition(tab: CallbackTab, now: Date): SQL {
  const open = eq(callbackRequests.status, "open");
  switch (tab) {
    case "new":
      return and(open, eq(callbackRequests.attempts, 0), gt(callbackRequests.dueAt, now))!;
    case "due":
      return and(open, lte(callbackRequests.dueAt, now), gt(callbackRequests.dueBy, now))!;
    case "overdue":
      return and(open, lte(callbackRequests.dueBy, now))!;
    case "later":
      return and(open, gt(callbackRequests.attempts, 0), gt(callbackRequests.dueAt, now))!;
    case "done":
      return eq(callbackRequests.status, "closed");
  }
}

const TAB_ORDER: Record<CallbackTab, SQL[]> = {
  new: [asc(callbackRequests.dueAt), asc(callbackRequests.createdAt)],
  due: [asc(callbackRequests.dueBy), asc(callbackRequests.createdAt)],
  overdue: [asc(callbackRequests.dueBy), asc(callbackRequests.createdAt)],
  later: [asc(callbackRequests.dueAt), asc(callbackRequests.createdAt)],
  done: [desc(callbackRequests.closedAt)],
};

function filterConditions(ctx: StaffContext, search: Omit<CallbackListSearch, "tab">): SQL[] {
  const where: SQL[] = [];
  if (search.topic) where.push(eq(callbackRequests.topic, search.topic));
  if (search.language) where.push(eq(callbackRequests.language, search.language));
  if (search.mine) where.push(eq(callbackRequests.assignedToUserId, ctx.user.id));
  if (search.q) {
    const like = `%${search.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push(or(ilike(callbackRequests.code, like), ilike(callbackRequests.name, like))!);
  }
  return where;
}

/** Requests per tab for the current filters. */
export async function countCallbackTabs(ctx: StaffContext, search: Omit<CallbackListSearch, "tab">, now: Date = new Date()): Promise<Record<CallbackTab, number>> {
  assertQueueStaff(ctx);
  const filters = filterConditions(ctx, search);
  const countOf = (tab: CallbackTab) => sql<number>`count(*) filter (where ${tabCondition(tab, now)})`.mapWith(Number);
  const [row] = await db
    .select({ new: countOf("new"), due: countOf("due"), overdue: countOf("overdue"), later: countOf("later"), done: countOf("done") })
    .from(callbackRequests)
    .where(filters.length ? and(...filters) : undefined);
  return Object.fromEntries(CALLBACK_TABS.map((tab) => [tab, row?.[tab] ?? 0])) as Record<CallbackTab, number>;
}

const assignee = alias(users, "callback_assignee");

const listColumns = {
  id: callbackRequests.id,
  code: callbackRequests.code,
  name: callbackRequests.name,
  phone: callbackRequests.phone,
  topic: callbackRequests.topic,
  language: callbackRequests.language,
  timeWindow: callbackRequests.timeWindow,
  status: callbackRequests.status,
  attempts: callbackRequests.attempts,
  lastOutcome: callbackRequests.lastOutcome,
  dueAt: callbackRequests.dueAt,
  dueBy: callbackRequests.dueBy,
  closedAt: callbackRequests.closedAt,
  createdAt: callbackRequests.createdAt,
  assignedToUserId: callbackRequests.assignedToUserId,
  assigneeName: assignee.displayName,
};

type ListRow = { phone: string; assignedToUserId: string | null; assigneeName: string | null } & Omit<CallbackListItem, "phoneMasked" | "assigneeName" | "assignedToMe">;

function toItem(ctx: StaffContext, row: ListRow): CallbackListItem {
  const { phone, assignedToUserId, ...rest } = row;
  return { ...rest, phoneMasked: maskPhone(phone), assigneeName: row.assigneeName ?? null, assignedToMe: assignedToUserId === ctx.user.id };
}

/** One page of a queue tab. */
export async function listCallbacks(ctx: StaffContext, search: CallbackListSearch & { tab: CallbackTab }, page: PageQuery, now: Date = new Date()): Promise<Paginated<CallbackListItem>> {
  assertQueueStaff(ctx);
  const where = and(tabCondition(search.tab, now), ...filterConditions(ctx, search));
  const [rows, [total]] = await Promise.all([
    db
      .select(listColumns)
      .from(callbackRequests)
      .leftJoin(assignee, eq(assignee.id, callbackRequests.assignedToUserId))
      .where(where)
      .orderBy(...TAB_ORDER[search.tab])
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ n: count() }).from(callbackRequests).where(where),
  ]);
  return paginated(
    rows.map((r) => toItem(ctx, r)),
    total?.n ?? 0,
    page,
  );
}

/** One request with the names, the linked CV, task and lead (codes only). */
export async function getCallbackDetail(ctx: StaffContext, id: string): Promise<CallbackDetail | null> {
  assertQueueStaff(ctx);
  const caller = alias(users, "callback_caller");
  const closer = alias(users, "callback_closer");
  const [row] = await db
    .select({
      ...listColumns,
      staffNote: callbackRequests.staffNote,
      lastCalledAt: callbackRequests.lastCalledAt,
      lastCalledByName: caller.displayName,
      closedByName: closer.displayName,
      sourcePage: callbackRequests.sourcePage,
      locale: callbackRequests.locale,
      privacyNoticeVersion: callbackRequests.privacyNoticeVersion,
      cvId: cvSubmissions.id,
      cvCode: cvSubmissions.code,
      taskId: tasks.id,
      taskTitle: tasks.title,
      taskStatus: tasks.status,
      leadId: leads.id,
      leadCode: leads.code,
    })
    .from(callbackRequests)
    .leftJoin(assignee, eq(assignee.id, callbackRequests.assignedToUserId))
    .leftJoin(caller, eq(caller.id, callbackRequests.lastCalledByUserId))
    .leftJoin(closer, eq(closer.id, callbackRequests.closedByUserId))
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, callbackRequests.cvSubmissionId))
    .leftJoin(tasks, eq(tasks.id, callbackRequests.taskId))
    .leftJoin(leads, eq(leads.id, callbackRequests.leadId))
    .where(eq(callbackRequests.id, id))
    .limit(1);
  if (!row) return null;
  const { cvId, cvCode, taskId, taskTitle, taskStatus, leadId, leadCode, lastCalledByName, closedByName, staffNote, lastCalledAt, sourcePage, locale, privacyNoticeVersion, ...list } = row;
  return {
    ...toItem(ctx, list),
    staffNote,
    lastCalledAt,
    lastCalledByName: lastCalledByName ?? null,
    closedByName: closedByName ?? null,
    sourcePage,
    locale,
    privacyNoticeVersion,
    cv: cvId && cvCode ? { id: cvId, code: cvCode } : null,
    task: taskId && taskTitle && taskStatus ? { id: taskId, title: taskTitle, status: taskStatus } : null,
    lead: leadId && leadCode ? { id: leadId, code: leadCode } : null,
  };
}

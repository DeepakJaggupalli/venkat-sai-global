import "server-only";

import { and, asc, count, desc, eq, inArray, min, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { userNames } from "@/components/admin/queries";
import { db, type DbOrTx } from "@/db";
import { countries, cvSubmissions, helpRequestEvents, helpRequests, organizations, users, workerCheckins, workerFamilyContacts } from "@/db/schema";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { HelpRequestEventAction, HelpRequestKind, HelpRequestOutcome, HelpRequestSource, HelpRequestStatus } from "@/db/schema/help-requests";
import type { CheckinStatus } from "@/db/schema/worker-checkins";
import { ActionError } from "@/lib/actions";
import { logDataAccess } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import type { SessionUser } from "@/modules/identity/session";

import { helpContactsFor, type HelpContacts } from "./help-lines";
import { KIND_URGENCY, phoneLast4 } from "./rules";

/**
 * Reads of the urgent help queue. Staff reads re-check candidates.manage; worker reads return only the code, the
 * time and the state of their own request (never the message, notes, outcome or assignee).
 */
const PERMISSION = "candidates.manage" as const;
const CHECKIN_CODE = /^[0-9A-Z]{12}$/;

function staffOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

export type CheckinSummary = {
  dayMark: number;
  status: CheckinStatus;
  sentAt: Date | null;
  answeredAt: Date | null;
  reachedSafely: boolean | null;
  paidOnTime: boolean | null;
  treatedWell: boolean | null;
};

const checkinColumns = {
  cvSubmissionId: workerCheckins.cvSubmissionId,
  dayMark: workerCheckins.dayMark,
  status: workerCheckins.status,
  sentAt: workerCheckins.sentAt,
  answeredAt: workerCheckins.answeredAt,
  reachedSafely: workerCheckins.reachedSafely,
  paidOnTime: workerCheckins.paidOnTime,
  treatedWell: workerCheckins.treatedWell,
};

/** The most recent check-in of each CV (answered or sent first by time; never the worker's check-in message). */
async function latestCheckins(cvIds: readonly string[]): Promise<Map<string, CheckinSummary>> {
  if (!cvIds.length) return new Map();
  const rows = await db
    .selectDistinctOn([workerCheckins.cvSubmissionId], checkinColumns)
    .from(workerCheckins)
    .where(inArray(workerCheckins.cvSubmissionId, [...new Set(cvIds)]))
    .orderBy(workerCheckins.cvSubmissionId, desc(sql`coalesce(${workerCheckins.answeredAt}, ${workerCheckins.sentAt}, ${workerCheckins.createdAt})`));
  return new Map(rows.map(({ cvSubmissionId, ...c }) => [cvSubmissionId, c]));
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

export type HelpRequestListItem = {
  id: string;
  code: string;
  kind: HelpRequestKind;
  status: HelpRequestStatus;
  source: HelpRequestSource;
  createdAt: Date;
  acknowledgedAt: Date | null;
  resolvedAt: Date | null;
  outcome: HelpRequestOutcome | null;
  cvSubmissionId: string | null;
  /** CV name, else the account name ("Deleted user" after erasure). */
  name: string | null;
  trade: string | null;
  countryName: string | null;
  employer: string | null;
  assignedToUserId: string | null;
  assigneeName: string | null;
  /** Times the worker pressed (the first press and every press after it). */
  presses: number;
  familyRelation: string | null;
  lastCheckin: CheckinSummary | null;
};

const urgencyOrder = sql`case ${helpRequests.kind} ${sql.join(
  Object.entries(KIND_URGENCY).map(([kind, rank]) => sql`when ${kind} then ${sql.raw(String(rank))}`),
  sql` `,
)} else 9 end`;

/** One tab of the staff queue: open and in-progress requests by urgency then oldest first; resolved ones newest first. */
export async function listHelpRequests(ctx: StaffContext, status: HelpRequestStatus): Promise<HelpRequestListItem[]> {
  staffOnly(ctx);
  const assignee = alias(users, "assignee");
  const requester = alias(users, "requester");
  const presses = sql<number>`(select count(*)::int from ${helpRequestEvents} e where e.help_request_id = ${helpRequests.id} and e.action in ('created', 'worker_update'))`;
  const order: SQL[] = status === "resolved" ? [desc(helpRequests.resolvedAt)] : [asc(urgencyOrder), asc(helpRequests.createdAt)];
  const rows = await db
    .select({
      id: helpRequests.id,
      code: helpRequests.code,
      kind: helpRequests.kind,
      status: helpRequests.status,
      source: helpRequests.source,
      createdAt: helpRequests.createdAt,
      acknowledgedAt: helpRequests.acknowledgedAt,
      resolvedAt: helpRequests.resolvedAt,
      outcome: helpRequests.outcome,
      cvSubmissionId: helpRequests.cvSubmissionId,
      cvName: cvSubmissions.name,
      accountName: requester.displayName,
      trade: cvSubmissions.tradeLabel,
      countryName: countries.name,
      employer: organizations.name,
      assignedToUserId: helpRequests.assignedToUserId,
      assigneeName: assignee.displayName,
      presses,
      familyRelation: workerFamilyContacts.relation,
    })
    .from(helpRequests)
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, helpRequests.cvSubmissionId))
    .leftJoin(requester, eq(requester.id, helpRequests.requesterUserId))
    .leftJoin(organizations, eq(organizations.id, cvSubmissions.placedOrganizationId))
    .leftJoin(countries, eq(countries.code, sql`coalesce(${helpRequests.countryCode}, ${cvSubmissions.preferredCountryCode})`))
    .leftJoin(assignee, eq(assignee.id, helpRequests.assignedToUserId))
    .leftJoin(workerFamilyContacts, eq(workerFamilyContacts.id, helpRequests.familyContactId))
    .where(eq(helpRequests.status, status))
    .orderBy(...order)
    .limit(200);
  const checkins = await latestCheckins(rows.flatMap((r) => (r.cvSubmissionId ? [r.cvSubmissionId] : [])));
  return rows.map(({ cvName, accountName, ...r }) => ({
    ...r,
    name: cvName ?? accountName,
    presses: Number(r.presses),
    lastCheckin: r.cvSubmissionId ? (checkins.get(r.cvSubmissionId) ?? null) : null,
  }));
}

export type HelpRequestCounts = Record<HelpRequestStatus, number> & { oldestOpenAt: Date | null };

export async function countHelpRequests(ctx: StaffContext): Promise<HelpRequestCounts> {
  staffOnly(ctx);
  const rows = await db.select({ status: helpRequests.status, n: count(), oldest: min(helpRequests.createdAt) }).from(helpRequests).groupBy(helpRequests.status);
  const out: HelpRequestCounts = { open: 0, in_progress: 0, resolved: 0, oldestOpenAt: null };
  for (const r of rows) {
    out[r.status] = r.n;
    if (r.status === "open" && r.oldest) out.oldestOpenAt = new Date(r.oldest);
  }
  return out;
}

export type HelpRequestEventItem = {
  id: string;
  action: HelpRequestEventAction;
  actorName: string | null;
  /** The staff member assigned ("assigned" events); null when unassigned. */
  assigneeName: string | null;
  note: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
};

export type HelpRequestDetail = {
  request: typeof helpRequests.$inferSelect;
  worker: { id: string; code: string; name: string; phone: string; trade: string; status: CvSubmissionStatus; travelledAt: Date | null } | null;
  account: { id: string; name: string; email: string | null; phone: string | null } | null;
  employer: { id: string; name: string } | null;
  family: { name: string; relation: string; phone: string; language: string } | null;
  countryCode: string | null;
  countryName: string | null;
  assigneeName: string | null;
  resolverName: string | null;
  lastCheckin: CheckinSummary | null;
  events: HelpRequestEventItem[];
  contacts: HelpContacts;
};

/** A request with everything staff need to help (phone numbers included, so each view is logged). */
export async function getHelpRequestDetail(ctx: StaffContext, id: string): Promise<HelpRequestDetail | null> {
  staffOnly(ctx);
  const requester = alias(users, "requester");
  const [row] = await db
    .select({
      request: helpRequests,
      worker: {
        id: cvSubmissions.id,
        code: cvSubmissions.code,
        name: cvSubmissions.name,
        phone: cvSubmissions.phone,
        trade: cvSubmissions.tradeLabel,
        status: cvSubmissions.status,
        statusChangedAt: cvSubmissions.statusChangedAt,
        countryCode: cvSubmissions.preferredCountryCode,
      },
      account: { id: requester.id, name: requester.displayName, email: requester.email, phone: requester.phone },
      employer: { id: organizations.id, name: organizations.name },
      family: { name: workerFamilyContacts.name, relation: workerFamilyContacts.relation, phone: workerFamilyContacts.phone, language: workerFamilyContacts.language },
    })
    .from(helpRequests)
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, helpRequests.cvSubmissionId))
    .leftJoin(requester, eq(requester.id, helpRequests.requesterUserId))
    .leftJoin(organizations, eq(organizations.id, cvSubmissions.placedOrganizationId))
    .leftJoin(workerFamilyContacts, eq(workerFamilyContacts.id, helpRequests.familyContactId))
    .where(eq(helpRequests.id, id))
    .limit(1);
  if (!row) return null;
  const { request } = row;
  const countryCode = request.countryCode ?? row.worker?.countryCode ?? null;
  const [events, country, checkins] = await Promise.all([
    db.select().from(helpRequestEvents).where(eq(helpRequestEvents.helpRequestId, id)).orderBy(desc(helpRequestEvents.createdAt), desc(helpRequestEvents.id)),
    countryCode ? db.select({ name: countries.name }).from(countries).where(eq(countries.code, countryCode)).limit(1) : Promise.resolve([]),
    latestCheckins(request.cvSubmissionId ? [request.cvSubmissionId] : []),
  ]);
  const assigneeOf = (metadata: Record<string, unknown>): string | null => (typeof metadata.assigneeUserId === "string" ? metadata.assigneeUserId : null);
  const names = await userNames([request.assignedToUserId, request.resolvedByUserId, ...events.flatMap((e) => [e.actorUserId, assigneeOf(e.metadata)])]);
  await logDataAccess({
    actorUserId: ctx.user.id,
    subjectType: "help_request",
    subjectId: id,
    subjectUserId: request.requesterUserId,
    dataCategory: "contact",
    accessType: "view",
    reason: "Urgent help request (phone numbers shown to contact the worker)",
    metadata: { code: request.code },
  });
  const w = row.worker;
  return {
    request,
    worker: w ? { id: w.id, code: w.code, name: w.name, phone: w.phone, trade: w.trade, status: w.status, travelledAt: w.status === "departed" ? w.statusChangedAt : null } : null,
    account: row.account,
    employer: row.employer,
    family: row.family,
    countryCode,
    countryName: country[0]?.name ?? null,
    assigneeName: request.assignedToUserId ? (names.get(request.assignedToUserId) ?? null) : null,
    resolverName: request.resolvedByUserId ? (names.get(request.resolvedByUserId) ?? null) : null,
    lastCheckin: request.cvSubmissionId ? (checkins.get(request.cvSubmissionId) ?? null) : null,
    events: events.map((e) => {
      const assignee = assigneeOf(e.metadata);
      return {
        id: e.id,
        action: e.action,
        actorName: e.actorUserId ? (names.get(e.actorUserId) ?? null) : null,
        assigneeName: assignee ? (names.get(assignee) ?? null) : null,
        note: e.note,
        metadata: e.metadata,
        createdAt: e.createdAt,
      };
    }),
    contacts: helpContactsFor(countryCode),
  };
}

// ---------------------------------------------------------------------------
// Workers
// ---------------------------------------------------------------------------

/** What a worker may see of their own open request. */
export type WorkerOpenRequest = { code: string; status: HelpRequestStatus; createdAt: Date };

export type CheckinHelpContext = {
  cvSubmissionId: string;
  /** Last 4 digits of the number staff call when the worker leaves the field empty. */
  phoneLast4: string | null;
  countryCode: string | null;
  openRequest: WorkerOpenRequest | null;
};

async function openRequestFor(where: SQL | undefined, executor: DbOrTx = db) {
  const [row] = await executor
    .select({ code: helpRequests.code, status: helpRequests.status, createdAt: helpRequests.createdAt, contactPhone: helpRequests.contactPhone, countryCode: helpRequests.countryCode })
    .from(helpRequests)
    .where(and(ne(helpRequests.status, "resolved"), where))
    .orderBy(asc(helpRequests.createdAt))
    .limit(1);
  return row ?? null;
}

/** For the help section of /checkin/<code> (the 12-character code is the worker's credential). */
export async function getCheckinHelpContext(code: string): Promise<CheckinHelpContext | null> {
  if (!CHECKIN_CODE.test(code)) return null;
  const [cv] = await db
    .select({ id: cvSubmissions.id, phone: cvSubmissions.phone, countryCode: cvSubmissions.preferredCountryCode })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(eq(workerCheckins.code, code))
    .limit(1);
  if (!cv) return null;
  const open = await openRequestFor(eq(helpRequests.cvSubmissionId, cv.id));
  return {
    cvSubmissionId: cv.id,
    phoneLast4: phoneLast4(open?.contactPhone ?? cv.phone),
    countryCode: open?.countryCode ?? cv.countryCode,
    openRequest: open ? { code: open.code, status: open.status, createdAt: open.createdAt } : null,
  };
}

export type LinkedHelpCv = { id: string; status: CvSubmissionStatus; countryCode: string | null };

/**
 * The website CV of a People Portal account, linked ONLY by the account's verified phone number (the same rule as
 * the People Portal home). A departed CV comes first, then the latest activity.
 */
export async function findLinkedCv(user: Pick<SessionUser, "phone" | "phoneVerifiedAt">, executor: DbOrTx = db): Promise<LinkedHelpCv | null> {
  if (!user.phone || !user.phoneVerifiedAt) return null;
  const [row] = await executor
    .select({ id: cvSubmissions.id, status: cvSubmissions.status, countryCode: cvSubmissions.preferredCountryCode })
    .from(cvSubmissions)
    .where(eq(cvSubmissions.phone, user.phone))
    .orderBy(desc(sql`(${cvSubmissions.status} = 'departed')`), desc(sql`coalesce(${cvSubmissions.statusChangedAt}, ${cvSubmissions.createdAt})`), desc(cvSubmissions.id))
    .limit(1);
  return row ?? null;
}

export type OwnHelpRequest = { code: string; status: HelpRequestStatus; createdAt: Date; resolvedAt: Date | null };

export type PortalHelpContext = {
  linkedCv: LinkedHelpCv | null;
  phoneLast4: string | null;
  countryCode: string | null;
  openRequest: WorkerOpenRequest | null;
  history: OwnHelpRequest[];
};

function ownedBy(userId: string, cvId: string | null): SQL | undefined {
  return cvId ? or(eq(helpRequests.requesterUserId, userId), eq(helpRequests.cvSubmissionId, cvId)) : eq(helpRequests.requesterUserId, userId);
}

/** For /talent/need-help and the dashboard card: only the account's own requests (by account, or by its linked CV). */
export async function getPortalHelpContext(user: Pick<SessionUser, "id" | "phone" | "phoneVerifiedAt">): Promise<PortalHelpContext> {
  const linkedCv = await findLinkedCv(user);
  const owned = ownedBy(user.id, linkedCv?.id ?? null);
  const [open, history] = await Promise.all([
    openRequestFor(owned),
    db
      .select({ code: helpRequests.code, status: helpRequests.status, createdAt: helpRequests.createdAt, resolvedAt: helpRequests.resolvedAt })
      .from(helpRequests)
      .where(owned)
      .orderBy(desc(helpRequests.createdAt))
      .limit(5),
  ]);
  return {
    linkedCv,
    phoneLast4: phoneLast4(open?.contactPhone ?? user.phone),
    countryCode: open?.countryCode ?? linkedCv?.countryCode ?? null,
    openRequest: open ? { code: open.code, status: open.status, createdAt: open.createdAt } : null,
    history,
  };
}

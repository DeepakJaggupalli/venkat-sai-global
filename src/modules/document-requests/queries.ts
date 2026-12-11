import "server-only";

import { and, asc, count, desc, eq, gte, ilike, inArray, lt, ne, or, sql, type SQL } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { candidateProfiles, cvSubmissions, documentRequestItems, documentRequests, employerShortlistItems, employerShortlists, files, requirementRequests, users } from "@/db/schema";
import type { DocumentRequestItemKind, DocumentRequestItemStatus, DocumentRequestLanguage, DocumentRequestStatus } from "@/db/schema/document-requests";
import { ActionError } from "@/lib/actions";
import { maskPhone } from "@/lib/format";
import { paginated, type Paginated } from "@/lib/http";
import type { CandidateSession } from "@/modules/candidates/types";
import { candidateIsMinorSql } from "@/modules/candidates/minor-sql";
import { fileUrl } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { accountBlocks, e164Of, optOutsForHashes, phoneHashOf, scopeBlocks, whatsappOptedOut, widerScope } from "@/modules/whatsapp-batches/opt-outs";

import {
  clampSetting,
  firstNameOf,
  itemCounts,
  MAX_REMINDERS,
  nextWhatsappKind,
  REMINDER_DAYS,
  REMINDER_EXPIRY_MARGIN_HOURS,
  requestState,
  type ItemCounts,
  type ListTab,
  type ReminderSettings,
  type WhatsappKind,
} from "./rules";
import type { ListSearch, Subject } from "./schemas";
import { readDocumentRequestToken } from "./tokens";

/**
 * Read models of document requests. Staff reads need candidates.view (lists, cards) and re-check every id; file links
 * are built only for staff who may open the file (the files route checks and logs again). The person's page reads by
 * signed token and returns only first name, reference, note, item names, statuses and ask-again reasons. People Portal
 * reads are scoped to the session: the profile, and CVs linked by the account's VERIFIED phone (minors get none).
 */

const PAGE_SIZE = 25;

function assertView(ctx: StaffContext): void {
  if (!staffCan(ctx, "candidates.view")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/** Staff who may open an uploaded file of this subject (the files policy of the purpose). */
export function canOpenFiles(ctx: StaffContext, subjectKind: Subject["kind"]): boolean {
  return subjectKind === "cv" ? staffCan(ctx, ["candidates.view_documents", "recruitment.manage"], "any") : staffCan(ctx, "candidates.view_documents");
}

export async function reminderSettings(): Promise<ReminderSettings> {
  const [days, max] = await Promise.all([getSetting("document_requests.reminder_days").catch(() => null), getSetting("document_requests.max_reminders").catch(() => null)]);
  return { reminderDays: clampSetting(days, REMINDER_DAYS), maxReminders: clampSetting(max, MAX_REMINDERS) };
}

// ---------------------------------------------------------------------------
// SQL pieces
// ---------------------------------------------------------------------------

const personName = sql<string | null>`coalesce(${cvSubmissions.name}, ${users.displayName})`;
const itemsWith = (statuses: readonly DocumentRequestItemStatus[]) =>
  sql<number>`(select count(*)::int from document_request_items dri where dri.request_id = ${documentRequests.id} and dri.status in (${sql.join(
    statuses.map((s) => sql`${s}`),
    sql`, `,
  )}))`;
const toSendSql = itemsWith(["needed", "ask_again"]);
const waitingSql = itemsWith(["uploaded"]);
/** rules.ts lastActivityAt: the latest of the request, a send, a reminder and an upload (greatest() skips nulls). */
export const lastActivitySql = sql`greatest(${documentRequests.createdAt}, ${documentRequests.lastSentAt}, ${documentRequests.lastReminderAt}, ${documentRequests.lastUploadAt})`;
const oldestUploadSql = sql`(select min(dri.uploaded_at) from document_request_items dri where dri.request_id = ${documentRequests.id} and dri.status = 'uploaded')`;
/**
 * The person may still be asked (CONVENTIONS 15.6): a website CV, or a profile that is neither closed nor under 18.
 * Checked again on every read of the link, because a profile can be closed or get a date of birth later. Needs the
 * profile joined on the request's candidateId.
 */
const askablePersonSql = sql`(${documentRequests.candidateId} is null or (${candidateProfiles.deletedAt} is null and not ${candidateIsMinorSql}))`;

function tabWhere(tab: ListTab, settings: ReminderSettings, now: Date): SQL {
  const margin = new Date(now.getTime() + REMINDER_EXPIRY_MARGIN_HOURS * 3600 * 1000);
  const quietSince = new Date(now.getTime() - settings.reminderDays * 24 * 3600 * 1000);
  switch (tab) {
    case "review":
      return sql`${waitingSql} > 0`;
    case "to_send":
      return and(eq(documentRequests.status, "open"), sql`${documentRequests.expiresAt} > ${now}`, eq(documentRequests.sentCount, 0), sql`${toSendSql} > 0`)!;
    case "reminder_due":
      return and(
        eq(documentRequests.status, "open"),
        sql`${documentRequests.expiresAt} > ${margin}`,
        sql`${documentRequests.sentCount} > 0`,
        lt(documentRequests.reminderCount, settings.maxReminders),
        sql`${toSendSql} > 0`,
        sql`${lastActivitySql} <= ${quietSince}`,
      )!;
    case "open":
      return eq(documentRequests.status, "open");
    case "closed":
      return ne(documentRequests.status, "open");
  }
}

const TAB_ORDER: Record<ListTab, SQL[]> = {
  review: [sql`${oldestUploadSql} asc nulls last`],
  to_send: [sql`${documentRequests.createdAt} asc`],
  reminder_due: [sql`${lastActivitySql} asc`],
  open: [sql`${documentRequests.expiresAt} asc`],
  closed: [sql`${documentRequests.closedAt} desc nulls last`],
};

function searchWhere(search: Pick<ListSearch, "q" | "requirementId">): SQL | undefined {
  const parts: SQL[] = [];
  if (search.requirementId) parts.push(eq(documentRequests.requirementId, search.requirementId));
  if (search.q) {
    const like = `%${search.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    parts.push(or(ilike(documentRequests.code, like), ilike(cvSubmissions.name, like), ilike(users.displayName, like), ilike(cvSubmissions.code, like))!);
  }
  return parts.length ? and(...parts) : undefined;
}

// ---------------------------------------------------------------------------
// Staff list
// ---------------------------------------------------------------------------

export type StaffRequestListItem = {
  id: string;
  code: string;
  state: DocumentRequestStatus;
  subject: Subject;
  personName: string | null;
  personRef: string | null;
  language: DocumentRequestLanguage;
  requirement: { id: string; code: string; title: string } | null;
  toSend: number;
  waitingReview: number;
  expiresAt: Date;
  createdAt: Date;
  sentCount: number;
  lastSentAt: Date | null;
  reminderCount: number;
  closedAt: Date | null;
  nextKind: WhatsappKind;
  /** Open request whose number must not get WhatsApp messages (the send button would only be refused). */
  optedOut: boolean;
};

export type StaffListCounts = Record<ListTab, number>;

/** Counts of every tab (with the requirement filter, without the text search). */
export async function countRequestsForStaff(ctx: StaffContext, search: Pick<ListSearch, "requirementId"> = { requirementId: null }, now: Date = new Date()): Promise<StaffListCounts> {
  assertView(ctx);
  const settings = await reminderSettings();
  const requirement = search.requirementId ? eq(documentRequests.requirementId, search.requirementId) : undefined;
  const one = async (tab: ListTab) => {
    const [row] = await db.select({ value: count() }).from(documentRequests).where(and(tabWhere(tab, settings, now), requirement));
    return row?.value ?? 0;
  };
  const [review, toSend, reminderDue, open, closed] = await Promise.all([one("review"), one("to_send"), one("reminder_due"), one("open"), one("closed")]);
  return { review, to_send: toSend, reminder_due: reminderDue, open, closed };
}

/**
 * The numbers among these that must not get a WhatsApp update: whatsappOptedOut(phone, "update") (the opt-out list and
 * the choice of an account with that number) for a page of rows in two queries.
 */
async function optedOutNumbers(phones: readonly string[]): Promise<Set<string>> {
  const numbers = phones.flatMap((phone) => {
    const e164 = e164Of(phone);
    const hash = e164 ? phoneHashOf(e164) : null;
    return e164 && hash ? [{ phone, e164, hash }] : [];
  });
  if (!numbers.length) return new Set();
  const [list, accounts] = await Promise.all([optOutsForHashes(numbers.map((n) => n.hash)), accountBlocks({ userIds: [], phones: numbers.map((n) => n.e164) })]);
  return new Set(numbers.filter((n) => scopeBlocks(widerScope(list.get(n.hash)?.scope, accounts.byPhone.get(n.e164)), "update")).map((n) => n.phone));
}

export async function listRequestsForStaff(ctx: StaffContext, search: ListSearch & { show: ListTab }, now: Date = new Date()): Promise<Paginated<StaffRequestListItem>> {
  assertView(ctx);
  const settings = await reminderSettings();
  const where = and(tabWhere(search.show, settings, now), searchWhere(search));
  const offset = (search.page - 1) * PAGE_SIZE;
  const [rows, [total]] = await Promise.all([
    db
      .select({
        r: documentRequests,
        personName,
        cvCode: cvSubmissions.code,
        // Only to check WhatsApp opt-outs on the server; never returned to the page.
        phone: sql<string | null>`coalesce(${cvSubmissions.phone}, ${users.phone})`,
        reqCode: requirementRequests.code,
        reqTitle: requirementRequests.title,
        toSend: toSendSql,
        waiting: waitingSql,
        hasAgain: itemsWith(["ask_again"]),
      })
      .from(documentRequests)
      .leftJoin(cvSubmissions, eq(cvSubmissions.id, documentRequests.cvSubmissionId))
      .leftJoin(candidateProfiles, eq(candidateProfiles.id, documentRequests.candidateId))
      .leftJoin(users, eq(users.id, candidateProfiles.userId))
      .leftJoin(requirementRequests, eq(requirementRequests.id, documentRequests.requirementId))
      .where(where)
      .orderBy(...TAB_ORDER[search.show], desc(documentRequests.id))
      .limit(PAGE_SIZE)
      .offset(offset),
    db
      .select({ value: count() })
      .from(documentRequests)
      .leftJoin(cvSubmissions, eq(cvSubmissions.id, documentRequests.cvSubmissionId))
      .leftJoin(candidateProfiles, eq(candidateProfiles.id, documentRequests.candidateId))
      .leftJoin(users, eq(users.id, candidateProfiles.userId))
      .leftJoin(requirementRequests, eq(requirementRequests.id, documentRequests.requirementId))
      .where(where),
  ]);
  const blocked = await optedOutNumbers(rows.flatMap((row) => (row.phone && requestState(row.r, now) === "open" ? [row.phone] : [])));
  const items = rows.map(({ r, phone, ...x }): StaffRequestListItem => ({
    id: r.id,
    code: r.code,
    state: requestState(r, now),
    subject: r.cvSubmissionId ? { kind: "cv", id: r.cvSubmissionId } : { kind: "candidate", id: r.candidateId! },
    personName: x.personName,
    personRef: x.cvCode,
    language: r.language,
    requirement: r.requirementId && x.reqCode ? { id: r.requirementId, code: x.reqCode, title: x.reqTitle ?? "" } : null,
    toSend: Number(x.toSend),
    waitingReview: Number(x.waiting),
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
    sentCount: r.sentCount,
    lastSentAt: r.lastSentAt,
    reminderCount: r.reminderCount,
    closedAt: r.closedAt,
    nextKind: nextWhatsappKind(r, Number(x.hasAgain) > 0 ? [{ status: "ask_again" }] : []),
    optedOut: Boolean(phone && blocked.has(phone)),
  }));
  return paginated(items, total?.value ?? 0, { page: search.page, pageSize: PAGE_SIZE });
}

// ---------------------------------------------------------------------------
// One request (staff)
// ---------------------------------------------------------------------------

export type StaffRequestItem = {
  id: string;
  position: number;
  kind: DocumentRequestItemKind;
  title: string | null;
  status: DocumentRequestItemStatus;
  uploadedAt: Date | null;
  uploadCount: number;
  askAgainReason: string | null;
  reviewedAt: Date | null;
  reviewedByName: string | null;
  file: { name: string; mimeType: string; url: string | null; blocked: boolean } | null;
};

export type StaffRequestDetail = {
  id: string;
  code: string;
  status: DocumentRequestStatus;
  state: DocumentRequestStatus;
  subject: Subject;
  person: { name: string; ref: string | null; href: string; phoneMasked: string | null; optedOut: boolean };
  language: DocumentRequestLanguage;
  noteToPerson: string | null;
  requirement: { id: string; code: string; title: string } | null;
  linkVersion: number;
  expiresAt: Date;
  createdAt: Date;
  createdByName: string | null;
  firstSentAt: Date | null;
  lastSentAt: Date | null;
  sentCount: number;
  reminderCount: number;
  lastReminderAt: Date | null;
  lastOpenedAt: Date | null;
  lastUploadAt: Date | null;
  closedAt: Date | null;
  items: StaffRequestItem[];
  counts: ItemCounts;
  nextKind: WhatsappKind;
  canOpenFiles: boolean;
};

const blockedScan = (status: string | null) => status === "infected" || status === "pending" || status === "error";

async function subjectPhone(subject: Subject, tx: DbOrTx = db): Promise<{ phone: string | null; userId: string | null }> {
  if (subject.kind === "cv") {
    const [row] = await tx.select({ phone: cvSubmissions.phone }).from(cvSubmissions).where(eq(cvSubmissions.id, subject.id)).limit(1);
    return { phone: row?.phone ?? null, userId: null };
  }
  const [row] = await tx.select({ phone: users.phone, userId: users.id }).from(candidateProfiles).innerJoin(users, eq(users.id, candidateProfiles.userId)).where(eq(candidateProfiles.id, subject.id)).limit(1);
  return { phone: row?.phone ?? null, userId: row?.userId ?? null };
}

/** The person and requirement of a request (for revalidating their pages), or null. */
export async function requestSubject(id: string): Promise<{ subject: Subject; requirementId: string | null } | null> {
  const [row] = await db
    .select({ cvSubmissionId: documentRequests.cvSubmissionId, candidateId: documentRequests.candidateId, requirementId: documentRequests.requirementId })
    .from(documentRequests)
    .where(eq(documentRequests.id, id))
    .limit(1);
  if (!row) return null;
  return { subject: row.cvSubmissionId ? { kind: "cv", id: row.cvSubmissionId } : { kind: "candidate", id: row.candidateId! }, requirementId: row.requirementId };
}

export function personHref(subject: Subject): string {
  return subject.kind === "cv" ? `/admin/cv-submissions/${subject.id}` : `/admin/candidates/${subject.id}`;
}

async function loadItems(ctx: StaffContext, requestIds: readonly string[], canOpen: boolean): Promise<Map<string, StaffRequestItem[]>> {
  const map = new Map<string, StaffRequestItem[]>();
  if (!requestIds.length) return map;
  const rows = await db
    .select({ i: documentRequestItems, file: files, reviewedByName: users.displayName })
    .from(documentRequestItems)
    .leftJoin(files, eq(files.id, documentRequestItems.fileId))
    .leftJoin(users, eq(users.id, documentRequestItems.reviewedByUserId))
    .where(inArray(documentRequestItems.requestId, [...requestIds]))
    .orderBy(asc(documentRequestItems.position));
  for (const { i, file, reviewedByName } of rows) {
    const blocked = file ? blockedScan(file.scanStatus) : false;
    const usable = file && !file.deletedAt;
    map.set(i.requestId, [
      ...(map.get(i.requestId) ?? []),
      {
        id: i.id,
        position: i.position,
        kind: i.kind,
        title: i.title,
        status: i.status,
        uploadedAt: i.uploadedAt,
        uploadCount: i.uploadCount,
        askAgainReason: i.askAgainReason,
        reviewedAt: i.reviewedAt,
        reviewedByName,
        file: usable ? { name: file.originalName, mimeType: file.mimeType, url: canOpen && !blocked ? fileUrl(file) : null, blocked } : null,
      },
    ]);
  }
  return map;
}

export async function getRequestForStaff(ctx: StaffContext, id: string, now: Date = new Date()): Promise<StaffRequestDetail | null> {
  assertView(ctx);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const creator = sql<string | null>`(select u.display_name from users u where u.id = ${documentRequests.createdByUserId})`;
  const [row] = await db
    .select({ r: documentRequests, personName, cvCode: cvSubmissions.code, reqCode: requirementRequests.code, reqTitle: requirementRequests.title, creator })
    .from(documentRequests)
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, documentRequests.cvSubmissionId))
    .leftJoin(candidateProfiles, eq(candidateProfiles.id, documentRequests.candidateId))
    .leftJoin(users, eq(users.id, candidateProfiles.userId))
    .leftJoin(requirementRequests, eq(requirementRequests.id, documentRequests.requirementId))
    .where(eq(documentRequests.id, id))
    .limit(1);
  if (!row) return null;
  const r = row.r;
  const subject: Subject = r.cvSubmissionId ? { kind: "cv", id: r.cvSubmissionId } : { kind: "candidate", id: r.candidateId! };
  const canOpen = canOpenFiles(ctx, subject.kind);
  const [items, contact] = await Promise.all([loadItems(ctx, [r.id], canOpen), subjectPhone(subject)]);
  const list = items.get(r.id) ?? [];
  const showPhone = staffCan(ctx, "candidates.view_contact");
  return {
    id: r.id,
    code: r.code,
    status: r.status,
    state: requestState(r, now),
    subject,
    person: {
      name: row.personName ?? "Name not known",
      ref: row.cvCode,
      href: personHref(subject),
      phoneMasked: contact.phone && showPhone ? maskPhone(contact.phone) : null,
      optedOut: contact.phone ? await whatsappOptedOut(contact.phone, "update") : false,
    },
    language: r.language,
    noteToPerson: r.noteToPerson,
    requirement: r.requirementId && row.reqCode ? { id: r.requirementId, code: row.reqCode, title: row.reqTitle ?? "" } : null,
    linkVersion: r.linkVersion,
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
    createdByName: row.creator,
    firstSentAt: r.firstSentAt,
    lastSentAt: r.lastSentAt,
    sentCount: r.sentCount,
    reminderCount: r.reminderCount,
    lastReminderAt: r.lastReminderAt,
    lastOpenedAt: r.lastOpenedAt,
    lastUploadAt: r.lastUploadAt,
    closedAt: r.closedAt,
    items: list,
    counts: itemCounts(list),
    nextKind: nextWhatsappKind(r, list),
    canOpenFiles: canOpen,
  };
}

export type PersonRequestsCard = {
  open: StaffRequestDetail | null;
  closed: { id: string; code: string; state: DocumentRequestStatus; closedAt: Date | null; counts: ItemCounts }[];
  hasPhone: boolean;
  optedOut: boolean;
};

/** The "Document requests" card of a CV or a profile: the open request in full, the last closed ones in short. */
export async function getPersonRequestsCard(ctx: StaffContext, subject: Subject, now: Date = new Date()): Promise<PersonRequestsCard> {
  assertView(ctx);
  const column = subject.kind === "cv" ? documentRequests.cvSubmissionId : documentRequests.candidateId;
  const rows = await db
    .select({ id: documentRequests.id, code: documentRequests.code, status: documentRequests.status, expiresAt: documentRequests.expiresAt, closedAt: documentRequests.closedAt })
    .from(documentRequests)
    .where(eq(column, subject.id))
    .orderBy(desc(documentRequests.createdAt))
    .limit(11);
  const openRow = rows.find((r) => r.status === "open");
  const closedRows = rows.filter((r) => r.status !== "open").slice(0, 10);
  const [open, closedItems, contact] = await Promise.all([
    openRow ? getRequestForStaff(ctx, openRow.id, now) : Promise.resolve(null),
    loadItems(
      ctx,
      closedRows.map((r) => r.id),
      false,
    ),
    subjectPhone(subject),
  ]);
  return {
    open,
    closed: closedRows.map((r) => ({ id: r.id, code: r.code, state: requestState(r, now), closedAt: r.closedAt, counts: itemCounts(closedItems.get(r.id) ?? []) })),
    hasPhone: Boolean(contact.phone),
    optedOut: open ? open.person.optedOut : contact.phone ? await whatsappOptedOut(contact.phone, "update") : false,
  };
}

export type PersonToAsk = {
  subject: Subject;
  name: string;
  /** The CV reference; null for a profile. */
  ref: string | null;
  href: string;
  /** Why the person cannot be asked (CONVENTIONS 15.6), or null. */
  blocked: "minor" | "closed" | null;
  /** The person's open request, which new documents join. */
  openCode: string | null;
};

/** The person on the page /admin/document-requests/new?cv=… or ?candidate=…, or null when unknown. */
export async function getPersonToAsk(ctx: StaffContext, subject: Subject, now: Date = new Date()): Promise<PersonToAsk | null> {
  assertView(ctx);
  let person: Pick<PersonToAsk, "name" | "ref" | "blocked">;
  if (subject.kind === "cv") {
    const [cv] = await db.select({ name: cvSubmissions.name, code: cvSubmissions.code }).from(cvSubmissions).where(eq(cvSubmissions.id, subject.id)).limit(1);
    if (!cv) return null;
    person = { name: cv.name, ref: cv.code, blocked: null };
  } else {
    const [p] = await db
      .select({ name: users.displayName, deletedAt: candidateProfiles.deletedAt, minor: sql<boolean>`${candidateIsMinorSql}` })
      .from(candidateProfiles)
      .innerJoin(users, eq(users.id, candidateProfiles.userId))
      .where(eq(candidateProfiles.id, subject.id))
      .limit(1);
    if (!p) return null;
    person = { name: p.name, ref: null, blocked: p.deletedAt ? "closed" : p.minor ? "minor" : null };
  }
  const column = subject.kind === "cv" ? documentRequests.cvSubmissionId : documentRequests.candidateId;
  const [open] = await db
    .select({ code: documentRequests.code, expiresAt: documentRequests.expiresAt, status: documentRequests.status })
    .from(documentRequests)
    .where(and(eq(column, subject.id), eq(documentRequests.status, "open")))
    .limit(1);
  // A request past its end is closed when the next one is made, so the new documents do not join it.
  return { ...person, subject, href: personHref(subject), openCode: open && requestState(open, now) === "open" ? open.code : null };
}

/** Counts of the requests made for a requirement (its card). */
export async function requirementRequestSummary(ctx: StaffContext, requirementId: string): Promise<{ total: number; open: number; waitingReview: number; toSendFirst: number; completed: number }> {
  assertView(ctx);
  const [row] = await db
    .select({
      total: count(),
      open: sql<number>`count(*) filter (where ${documentRequests.status} = 'open')::int`,
      completed: sql<number>`count(*) filter (where ${documentRequests.status} = 'completed')::int`,
      toSendFirst: sql<number>`count(*) filter (where ${documentRequests.status} = 'open' and ${documentRequests.sentCount} = 0)::int`,
      waitingReview: sql<number>`count(*) filter (where ${waitingSql} > 0)::int`,
    })
    .from(documentRequests)
    .where(eq(documentRequests.requirementId, requirementId));
  return { total: row?.total ?? 0, open: row?.open ?? 0, waitingReview: row?.waitingReview ?? 0, toSendFirst: row?.toSendFirst ?? 0, completed: row?.completed ?? 0 };
}

// ---------------------------------------------------------------------------
// The person's view (link page and People Portal)
// ---------------------------------------------------------------------------

export type PersonRequestView = {
  requestId: string;
  code: string;
  firstName: string;
  cvCode: string | null;
  language: DocumentRequestLanguage;
  note: string | null;
  status: DocumentRequestStatus;
  expiresAt: Date;
  lastOpenedAt: Date | null;
  items: { id: string; kind: DocumentRequestItemKind; title: string | null; status: DocumentRequestItemStatus; reason: string | null }[];
};

async function personViews(where: SQL, now: Date): Promise<PersonRequestView[]> {
  const rows = await db
    .select({ r: documentRequests, personName, cvCode: cvSubmissions.code })
    .from(documentRequests)
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, documentRequests.cvSubmissionId))
    .leftJoin(candidateProfiles, eq(candidateProfiles.id, documentRequests.candidateId))
    .leftJoin(users, eq(users.id, candidateProfiles.userId))
    .where(where)
    .orderBy(desc(documentRequests.createdAt))
    .limit(10);
  if (!rows.length) return [];
  const items = await db
    .select({ requestId: documentRequestItems.requestId, id: documentRequestItems.id, kind: documentRequestItems.kind, title: documentRequestItems.title, status: documentRequestItems.status, reason: documentRequestItems.askAgainReason })
    .from(documentRequestItems)
    .where(
      inArray(
        documentRequestItems.requestId,
        rows.map((r) => r.r.id),
      ),
    )
    .orderBy(asc(documentRequestItems.position));
  return rows.map(({ r, personName: name, cvCode }) => ({
    requestId: r.id,
    code: r.code,
    firstName: firstNameOf(name),
    cvCode,
    language: r.language,
    note: r.noteToPerson,
    status: requestState(r, now),
    expiresAt: r.expiresAt,
    lastOpenedAt: r.lastOpenedAt,
    items: items.filter((i) => i.requestId === r.id).map((i) => ({ id: i.id, kind: i.kind, title: i.title, status: i.status, reason: i.reason })),
  }));
}

/**
 * The request behind a link, or null for a forged, expired, stopped or replaced (old version) link, and for a profile
 * that was closed or turned out to be under 18. The row's expiresAt is the link's end (adding documents moves it later
 * for links already sent). A completed request still shows until that end (every item accepted or not needed), so the
 * person sees that nothing more is needed.
 */
export async function getRequestByToken(token: string | null | undefined, now: Date = new Date()): Promise<PersonRequestView | null> {
  const claims = readDocumentRequestToken(token, now);
  if (!claims) return null;
  const [view] = await personViews(and(eq(documentRequests.id, claims.requestId), eq(documentRequests.linkVersion, claims.version), askablePersonSql)!, now);
  if (!view) return null;
  if (view.status === "open" || (view.status === "completed" && view.expiresAt.getTime() > now.getTime())) return view;
  return null;
}

/** The verified phone of the account, or null (an unverified number links nothing). */
function verifiedPhone(user: CandidateSession["user"]): string | null {
  return user.phone && user.phoneVerifiedAt ? user.phone : null;
}

async function isMinorProfile(candidateId: string): Promise<boolean> {
  const [row] = await db.select({ minor: sql<boolean>`${candidateIsMinorSql}` }).from(candidateProfiles).where(eq(candidateProfiles.id, candidateId)).limit(1);
  return Boolean(row?.minor);
}

/** SQL of the requests a People Portal account may see: its profile, and CVs with its verified phone. */
export function portalScope(session: CandidateSession): SQL {
  const phone = verifiedPhone(session.user);
  const own = eq(documentRequests.candidateId, session.candidate.id);
  return phone ? or(own, sql`${documentRequests.cvSubmissionId} in (select cs.id from cv_submissions cs where cs.phone = ${phone})`)! : own;
}

/** Open requests of the signed-in adult (minors get none). */
export async function listRequestsForPortal(session: CandidateSession, now: Date = new Date()): Promise<PersonRequestView[]> {
  if (await isMinorProfile(session.candidate.id)) return [];
  return personViews(and(portalScope(session), eq(documentRequests.status, "open"), sql`${documentRequests.expiresAt} > ${now}`)!, now);
}

/** People Portal home card: items still to send and items being checked, over open requests. Null when none. */
export async function getPortalHomeSummary(session: CandidateSession, now: Date = new Date()): Promise<{ toSend: number; checking: number } | null> {
  const views = await listRequestsForPortal(session, now);
  if (!views.length) return null;
  const counts = itemCounts(views.flatMap((v) => v.items));
  return { toSend: counts.toSend, checking: counts.waitingReview };
}

/** Whether the People Portal account may upload to this request (re-checked against the session). */
export async function portalRequestAllowed(session: CandidateSession, requestId: string): Promise<boolean> {
  if (await isMinorProfile(session.candidate.id)) return false;
  const [row] = await db
    .select({ id: documentRequests.id })
    .from(documentRequests)
    .where(and(eq(documentRequests.id, requestId), portalScope(session)))
    .limit(1);
  return Boolean(row);
}

// ---------------------------------------------------------------------------
// Owner weekly report (counts only)
// ---------------------------------------------------------------------------

/** Counts for the owner weekly report: no names, numbers or files. */
export async function weeklyDocumentRequestStats({ from, to }: { from: Date; to: Date }): Promise<{
  created: number;
  completed: number;
  itemsAccepted: number;
  waitingReview: number;
  medianDaysToComplete: number | null;
}> {
  const [[created], [completed], [accepted], [waiting]] = await Promise.all([
    db.select({ value: count() }).from(documentRequests).where(and(gte(documentRequests.createdAt, from), lt(documentRequests.createdAt, to))),
    db
      .select({
        value: count(),
        median: sql<string | null>`percentile_cont(0.5) within group (order by extract(epoch from (${documentRequests.closedAt} - ${documentRequests.createdAt})) / 86400)`,
      })
      .from(documentRequests)
      .where(and(eq(documentRequests.status, "completed"), gte(documentRequests.closedAt, from), lt(documentRequests.closedAt, to))),
    db
      .select({ value: count() })
      .from(documentRequestItems)
      .where(and(eq(documentRequestItems.status, "accepted"), gte(documentRequestItems.reviewedAt, from), lt(documentRequestItems.reviewedAt, to))),
    db.select({ value: count() }).from(documentRequestItems).where(eq(documentRequestItems.status, "uploaded")),
  ]);
  const median = completed?.median === null || completed?.median === undefined ? null : Math.round(Number(completed.median) * 10) / 10;
  return { created: created?.value ?? 0, completed: completed?.value ?? 0, itemsAccepted: accepted?.value ?? 0, waitingReview: waiting?.value ?? 0, medianDaysToComplete: median };
}

// ---------------------------------------------------------------------------
// Bulk from a requirement
// ---------------------------------------------------------------------------

export type BulkSource = {
  requirement: { id: string; code: string; title: string };
  shortlists: { id: string; code: string; title: string; people: number; interview: number }[];
};

/** The requirement and its employer shortlists with people counts (the bulk page), or null when unknown. */
export async function getBulkSource(ctx: StaffContext, requirementId: string): Promise<BulkSource | null> {
  assertView(ctx);
  if (!staffCan(ctx, "requirements.view")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const [requirement] = await db
    .select({ id: requirementRequests.id, code: requirementRequests.code, title: requirementRequests.title })
    .from(requirementRequests)
    .where(eq(requirementRequests.id, requirementId))
    .limit(1);
  if (!requirement) return null;
  const shortlists = await db
    .select({
      id: employerShortlists.id,
      code: employerShortlists.code,
      title: employerShortlists.title,
      people: sql<number>`count(${employerShortlistItems.id})::int`,
      interview: sql<number>`count(${employerShortlistItems.id}) filter (where ${employerShortlistItems.decision} = 'interview')::int`,
    })
    .from(employerShortlists)
    .leftJoin(employerShortlistItems, eq(employerShortlistItems.shortlistId, employerShortlists.id))
    .where(eq(employerShortlists.requirementId, requirement.id))
    .groupBy(employerShortlists.id)
    .orderBy(asc(employerShortlists.createdAt));
  return { requirement: { ...requirement, title: requirement.title ?? "" }, shortlists };
}

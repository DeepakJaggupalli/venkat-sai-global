import "server-only";

import { aliasedTable, and, count, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { cvDuplicateDismissals, cvMerges, cvSubmissions, duplicateFlags, users } from "@/db/schema";
import type { CvMergeMatchField, CvMergeMovedRows, CvMergeStatus } from "@/db/schema/cv-merges";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import { ActionError } from "@/lib/actions";
import { maskEmail, maskPhone } from "@/lib/format";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { getCandidateView } from "@/modules/candidates/viewer";
import type { CandidateView } from "@/modules/candidates/types";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getCvSubmission, type CvSubmissionDetail } from "@/modules/operations/cv-submissions";

import { CV_LINKS, cvLinkLabel } from "./links";
import { matchFields, orderedPair } from "./rules";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertManage(ctx: StaffContext): void {
  if (!staffCan(ctx, "candidates.manage")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/** A CV as the finder lists it: masked contact details only (nothing to log). */
export type DuplicateCvSummary = {
  id: string;
  code: string;
  name: string;
  tradeLabel: string;
  status: CvSubmissionStatus;
  phoneMasked: string;
  emailMasked: string | null;
  hasCv: boolean;
  createdAt: Date;
};

export type DuplicatePair = { a: DuplicateCvSummary; b: DuplicateCvSummary; matched: CvMergeMatchField[] };

async function summaries(ids: string[]): Promise<Map<string, DuplicateCvSummary>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select({
      id: cvSubmissions.id,
      code: cvSubmissions.code,
      name: cvSubmissions.name,
      tradeLabel: cvSubmissions.tradeLabel,
      status: cvSubmissions.status,
      phone: cvSubmissions.phone,
      email: cvSubmissions.email,
      cvFileId: cvSubmissions.cvFileId,
      createdAt: cvSubmissions.createdAt,
    })
    .from(cvSubmissions)
    .where(inArray(cvSubmissions.id, ids));
  return new Map(
    rows.map((r) => [
      r.id,
      { id: r.id, code: r.code, name: r.name, tradeLabel: r.tradeLabel, status: r.status, phoneMasked: maskPhone(r.phone), emailMasked: r.email ? maskEmail(r.email) : null, hasCv: r.cvFileId !== null, createdAt: r.createdAt },
    ]),
  );
}

/**
 * Pairs of CVs that share a phone number, an email or a passport (blind index), newest first. Neither CV is merged,
 * and the pair was not marked "not the same person". Phone numbers are stored in one format (E.164), so the indexed
 * columns are compared directly.
 */
export async function listDuplicateGroups(ctx: StaffContext, page: PageQuery): Promise<Paginated<DuplicatePair>> {
  assertManage(ctx);
  const result = await db.execute<{ a_id: string; b_id: string; fields: string[]; total: number }>(sql`
    with pairs as (
      select a.id as a_id, b.id as b_id, 'phone' as field, greatest(a.created_at, b.created_at) as latest
        from cv_submissions a join cv_submissions b on b.phone = a.phone and a.id < b.id
        where a.merged_into_id is null and b.merged_into_id is null
      union all
      select a.id, b.id, 'email', greatest(a.created_at, b.created_at)
        from cv_submissions a join cv_submissions b on b.email = a.email and a.id < b.id
        where a.email is not null and a.merged_into_id is null and b.merged_into_id is null
      union all
      select a.id, b.id, 'passport', greatest(a.created_at, b.created_at)
        from cv_submissions a join cv_submissions b on b.passport_number_hash = a.passport_number_hash and a.id < b.id
        where a.passport_number_hash is not null and a.merged_into_id is null and b.merged_into_id is null
    ), grouped as (
      select a_id, b_id, array_agg(distinct field) as fields, max(latest) as latest from pairs group by a_id, b_id
    )
    select g.a_id, g.b_id, g.fields, (count(*) over ())::int as total
      from grouped g
      where not exists (
        select 1 from cv_duplicate_dismissals d
          where least(d.cv_submission_id, d.other_cv_submission_id) = g.a_id and greatest(d.cv_submission_id, d.other_cv_submission_id) = g.b_id
      )
      order by g.latest desc, g.a_id, g.b_id
      limit ${page.pageSize} offset ${page.offset}
  `);
  const rows = result.rows;
  const byId = await summaries([...new Set(rows.flatMap((r) => [r.a_id, r.b_id]))]);
  const items: DuplicatePair[] = [];
  for (const r of rows) {
    const a = byId.get(r.a_id);
    const b = byId.get(r.b_id);
    if (a && b) items.push({ a, b, matched: r.fields.filter((f): f is CvMergeMatchField => f === "phone" || f === "email" || f === "passport") });
  }
  return paginated(items, rows[0]?.total ?? 0, page);
}

export type LinkedCount = { key: string; label: string; count: number };

/** How many linked records each CV has, per kind (only kinds with at least one). */
async function linkedCounts(cvId: string): Promise<LinkedCount[]> {
  const counts = await Promise.all(
    CV_LINKS.map(async (link) => {
      const [row] = await db
        .select({ value: count() })
        .from(link.table)
        .where(and(eq(link.cv, cvId), link.where));
      return { key: link.key, label: link.label, count: row?.value ?? 0 };
    }),
  );
  return counts.filter((c) => c.count > 0);
}

export type ComparePair = {
  a: CvSubmissionDetail;
  b: CvSubmissionDetail;
  matched: CvMergeMatchField[];
  /** Staff marked the pair "not the same person". */
  dismissed: boolean;
  /** The CV each one is merged into (code), when merged. */
  mergedInto: { a: { id: string; code: string } | null; b: { id: string; code: string } | null };
  linked: { a: LinkedCount[]; b: LinkedCount[] };
  /** Passport last 4 may be shown (candidates.view_documents). */
  showPassport: boolean;
  /** A passport number was given (shown as a fact even when the number itself is hidden). */
  hasPassportNumber: { a: boolean; b: boolean };
};

async function mergedTarget(id: string | null): Promise<{ id: string; code: string } | null> {
  if (!id) return null;
  const [row] = await db.select({ id: cvSubmissions.id, code: cvSubmissions.code }).from(cvSubmissions).where(eq(cvSubmissions.id, id)).limit(1);
  return row ?? null;
}

/**
 * Two CVs side by side (candidates.manage). Details come from getCvSubmission, which shows full phone and email only
 * with candidates.view_contact and logs that view; the passport shows as XXXX1234 only with candidates.view_documents.
 */
export async function getPair(ctx: StaffContext, aId: string, bId: string): Promise<ComparePair | null> {
  assertManage(ctx);
  if (!UUID.test(aId) || !UUID.test(bId) || aId === bId) return null;
  const keys = await db
    .select({ id: cvSubmissions.id, phone: cvSubmissions.phone, email: cvSubmissions.email, passportHash: cvSubmissions.passportNumberHash, mergedIntoId: cvSubmissions.mergedIntoId })
    .from(cvSubmissions)
    .where(inArray(cvSubmissions.id, [aId, bId]));
  const ka = keys.find((k) => k.id === aId);
  const kb = keys.find((k) => k.id === bId);
  if (!ka || !kb) return null;
  const [a, b] = await Promise.all([getCvSubmission(ctx, aId), getCvSubmission(ctx, bId)]);
  if (!a || !b) return null;
  const showPassport = staffCan(ctx, "candidates.view_documents");
  const hide = (d: CvSubmissionDetail): CvSubmissionDetail => (showPassport ? d : { ...d, passportDisplay: null, passportFull: false, passportLast4: null });
  const [low, high] = orderedPair(aId, bId);
  const [dismissal, intoA, intoB, linkedA, linkedB] = await Promise.all([
    db
      .select({ id: cvDuplicateDismissals.id })
      .from(cvDuplicateDismissals)
      .where(
        or(
          and(eq(cvDuplicateDismissals.cvSubmissionId, low), eq(cvDuplicateDismissals.otherCvSubmissionId, high)),
          and(eq(cvDuplicateDismissals.cvSubmissionId, high), eq(cvDuplicateDismissals.otherCvSubmissionId, low)),
        ),
      )
      .limit(1),
    mergedTarget(ka.mergedIntoId),
    mergedTarget(kb.mergedIntoId),
    linkedCounts(aId),
    linkedCounts(bId),
  ]);
  return {
    a: hide(a),
    b: hide(b),
    matched: matchFields({ phone: ka.phone, email: ka.email, passportHash: ka.passportHash }, { phone: kb.phone, email: kb.email, passportHash: kb.passportHash }),
    dismissed: dismissal.length > 0,
    mergedInto: { a: intoA, b: intoB },
    linked: { a: linkedA, b: linkedB },
    showPassport,
    hasPassportNumber: { a: ka.passportHash !== null, b: kb.passportHash !== null },
  };
}

export type MergeListItem = {
  id: string;
  keptId: string;
  keptCode: string;
  keptName: string;
  mergedId: string;
  mergedCode: string;
  matchedOn: CvMergeMatchField[];
  status: CvMergeStatus;
  undoUntil: Date;
  /** Linked records moved to the kept CV, by kind. */
  moved: { label: string; count: number }[];
  notes: string | null;
  mergedByName: string | null;
  undoneByName: string | null;
  createdAt: Date;
  undoneAt: Date | null;
};

/** Merge history, newest first (candidates.manage). */
export async function listMerges(ctx: StaffContext, page: PageQuery): Promise<Paginated<MergeListItem>> {
  assertManage(ctx);
  const mergedBy = aliasedTable(users, "merged_by");
  const undoneBy = aliasedTable(users, "undone_by");
  const [rows, totals] = await Promise.all([
    db
      .select({ m: cvMerges, keptCode: cvSubmissions.code, keptName: cvSubmissions.name, mergedByName: mergedBy.displayName, undoneByName: undoneBy.displayName })
      .from(cvMerges)
      .innerJoin(cvSubmissions, eq(cvSubmissions.id, cvMerges.keptCvSubmissionId))
      .leftJoin(mergedBy, eq(mergedBy.id, cvMerges.mergedByUserId))
      .leftJoin(undoneBy, eq(undoneBy.id, cvMerges.undoneByUserId))
      .orderBy(desc(cvMerges.createdAt), desc(cvMerges.id))
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ value: count() }).from(cvMerges),
  ]);
  const items = rows.map(({ m, keptCode, keptName, mergedByName, undoneByName }): MergeListItem => ({
    id: m.id,
    keptId: m.keptCvSubmissionId,
    keptCode,
    keptName,
    mergedId: m.mergedCvSubmissionId,
    mergedCode: m.mergedCode,
    matchedOn: m.matchedOn,
    status: m.status,
    undoUntil: m.undoUntil,
    moved: describeMovedRows(m.movedRows),
    notes: m.notes,
    mergedByName: mergedByName ?? null,
    undoneByName: undoneByName ?? null,
    createdAt: m.createdAt,
    undoneAt: m.undoneAt,
  }));
  return paginated(items, totals[0]?.value ?? 0, page);
}

/** Linked records a merge moved, by kind (for the history). */
export function describeMovedRows(rows: CvMergeMovedRows): { label: string; count: number }[] {
  return Object.entries(rows)
    .filter(([, ids]) => ids.length > 0)
    .map(([key, ids]) => ({ label: cvLinkLabel(key), count: ids.length }));
}

export type CvDuplicates = {
  /** This CV was merged into another one. */
  mergedInto: { id: string; code: string; status: CvMergeStatus | null; undoUntil: Date | null } | null;
  /** Merged CV: linked records that stayed with it (their move would have broken a unique rule). */
  keptHere: LinkedCount[];
  /** Other live CVs sharing a phone, email or passport (not dismissed with this one). */
  others: { id: string; code: string; name: string; matched: CvMergeMatchField[] }[];
};

/** For the CV page card (candidates.manage): the merge target, or possible duplicates of this CV. */
export async function duplicatesForCv(ctx: StaffContext, id: string): Promise<CvDuplicates | null> {
  assertManage(ctx);
  if (!UUID.test(id)) return null;
  const [cv] = await db
    .select({ id: cvSubmissions.id, phone: cvSubmissions.phone, email: cvSubmissions.email, passportHash: cvSubmissions.passportNumberHash, mergedIntoId: cvSubmissions.mergedIntoId })
    .from(cvSubmissions)
    .where(eq(cvSubmissions.id, id))
    .limit(1);
  if (!cv) return null;
  if (cv.mergedIntoId) {
    const [target, live, keptHere] = await Promise.all([
      mergedTarget(cv.mergedIntoId),
      db.select({ status: cvMerges.status, undoUntil: cvMerges.undoUntil }).from(cvMerges).where(and(eq(cvMerges.mergedCvSubmissionId, id), sql`${cvMerges.status} <> 'undone'`)).limit(1),
      linkedCounts(id),
    ]);
    return { mergedInto: target ? { ...target, status: live[0]?.status ?? null, undoUntil: live[0]?.undoUntil ?? null } : null, keptHere, others: [] };
  }
  const match = [eq(cvSubmissions.phone, cv.phone)];
  if (cv.email) match.push(eq(cvSubmissions.email, cv.email));
  if (cv.passportHash) match.push(eq(cvSubmissions.passportNumberHash, cv.passportHash));
  const rows = await db
    .select({ id: cvSubmissions.id, code: cvSubmissions.code, name: cvSubmissions.name, phone: cvSubmissions.phone, email: cvSubmissions.email, passportHash: cvSubmissions.passportNumberHash })
    .from(cvSubmissions)
    .where(
      and(
        isNull(cvSubmissions.mergedIntoId),
        sql`${cvSubmissions.id} <> ${id}`,
        or(...match),
        sql`not exists (select 1 from ${cvDuplicateDismissals} d where (d.cv_submission_id = ${id} and d.other_cv_submission_id = ${cvSubmissions.id}) or (d.other_cv_submission_id = ${id} and d.cv_submission_id = ${cvSubmissions.id}))`,
      ),
    )
    .orderBy(desc(cvSubmissions.createdAt))
    .limit(10);
  const own = { phone: cv.phone, email: cv.email, passportHash: cv.passportHash };
  return { mergedInto: null, keptHere: [], others: rows.map((r) => ({ id: r.id, code: r.code, name: r.name, matched: matchFields(own, { phone: r.phone, email: r.email, passportHash: r.passportHash }) })) };
}

export type ProfileFlagPair = {
  flag: { id: string; matchedOn: string[]; score: number | null; status: string; source: string; resolutionNotes: string | null; createdAt: Date };
  a: CandidateView;
  b: CandidateView;
};

/**
 * A People Portal duplicate flag with both profiles side by side (candidates.manage). Accounts are never merged here
 * (each has its own sign-in, sessions and consents): staff resolve the flag on the candidate's page. The profiles
 * come through getCandidateView for staff (contact masked unless revealed there, identity not revealed).
 */
export async function getProfileFlagPair(ctx: StaffContext, flagId: string): Promise<ProfileFlagPair | null> {
  assertManage(ctx);
  if (!UUID.test(flagId)) return null;
  const [flag] = await db
    .select({
      id: duplicateFlags.id,
      candidateId: duplicateFlags.candidateId,
      otherId: duplicateFlags.possibleDuplicateCandidateId,
      matchedOn: duplicateFlags.matchedOn,
      score: duplicateFlags.score,
      status: duplicateFlags.status,
      source: duplicateFlags.source,
      resolutionNotes: duplicateFlags.resolutionNotes,
      createdAt: duplicateFlags.createdAt,
    })
    .from(duplicateFlags)
    .where(eq(duplicateFlags.id, flagId))
    .limit(1);
  if (!flag) return null;
  const [a, b] = await Promise.all([getCandidateView(flag.candidateId, { kind: "staff", ctx }), getCandidateView(flag.otherId, { kind: "staff", ctx })]);
  if (!a || !b) return null;
  return {
    flag: { id: flag.id, matchedOn: flag.matchedOn as string[], score: flag.score, status: flag.status, source: flag.source, resolutionNotes: flag.resolutionNotes, createdAt: flag.createdAt },
    a,
    b,
  };
}

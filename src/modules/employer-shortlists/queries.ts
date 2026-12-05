import "server-only";

import { and, asc, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { candidateProfiles, cvSubmissions, employerShortlistEvents, employerShortlistItems, employerShortlists, files, resumeRequests, users } from "@/db/schema";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { EmployerShortlistDecision, EmployerShortlistEventKind, EmployerShortlistStatus, ShortlistConsentMethod } from "@/db/schema/employer-shortlists";
import type { RequirementStatus } from "@/db/schema/operations";
import { candidateIsMinorSql } from "@/modules/candidates/minor-sql";
import { fileUrl } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { findMatches, getRequirementCriteria } from "@/modules/operations/cv-matching";
import { listCvSubmissions } from "@/modules/operations/cv-submissions";
import { forbiddenError } from "@/modules/organizations/errors";
import { getSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";

import { ACTIVITY_LIMIT, LINK_DAYS, UNUSED_RESUME_STATUSES, VIEW_PERMISSIONS, type LinkState } from "./constants";
import { clampLinkDays, linkState, shareProblems, summariseAnswers, type AnswerSummary, type EmployerTrust } from "./rules";
import { personKey, type PersonKind } from "./schemas";
import { loadShortlistRequirement, requirementTrust } from "./view";

/**
 * Staff reads: the Shortlists card on /admin/requirements/[id] (requirements.view; names only with candidates.view),
 * the builder page (requirements.view + candidates.view) and its candidate picker (CV matches and a CV search, both
 * through the operations module, read-only).
 */

export type ShortlistCardRow = {
  id: string;
  code: string;
  title: string;
  status: EmployerShortlistStatus;
  state: LinkState;
  expiresAt: Date | null;
  lastOpenedAt: Date | null;
  lastAnsweredAt: Date | null;
  summary: AnswerSummary;
  /** Names only for staff with candidates.view; else null ("Candidate N" alone). */
  people: { number: number; name: string | null; decision: EmployerShortlistDecision | null; consented: boolean }[];
};

export type ShortlistItemDetail = {
  id: string;
  number: number;
  kind: PersonKind;
  personId: string;
  name: string;
  /** VSG-CV-… for CV submissions (staff only; never shown to the employer). */
  code: string | null;
  cvStatus: CvSubmissionStatus | null;
  /** Erased, closed or under 18: hidden from the employer. */
  hidden: boolean;
  trade: string;
  experienceSummary: string | null;
  assessmentNote: string | null;
  includeDocuments: boolean;
  cvCopy: { id: string; name: string; scan: "ok" | "pending" | "failed"; url: string | null } | null;
  /**
   * Without a CV copy, what the full-detail CV pack holds instead: the Venkat Sai resume of this CV (resume service,
   * without contact details) or a "CV on request" note (candidate profiles and CVs without a resume). As pack.ts.
   */
  cvFallback: "resume" | "note";
  consent: { method: ShortlistConsentMethod; at: Date; byName: string | null } | null;
  decision: EmployerShortlistDecision | null;
  employerNote: string | null;
  decidedAt: Date | null;
};

export type ShortlistActivity = { id: string; kind: EmployerShortlistEventKind; number: number | null; at: Date };

export type ShortlistDetail = {
  shortlist: typeof employerShortlists.$inferSelect;
  requirement: Awaited<ReturnType<typeof loadShortlistRequirement>>;
  state: LinkState;
  trust: EmployerTrust;
  items: ShortlistItemDetail[];
  summary: AnswerSummary;
  problems: string[];
  activity: ShortlistActivity[];
  createdByName: string | null;
  sharedByName: string | null;
  defaultDays: number;
};

export type PickerPerson = { key: string; kind: PersonKind; id: string; code: string | null; name: string; trade: string; experienceYears: number | null; detail: string | null; status: CvSubmissionStatus | null };

/** The builder and its picker show workers' names: requirements.view + candidates.view. */
function assertView(ctx: StaffContext): void {
  if (!staffCan(ctx, [...VIEW_PERMISSIONS])) throw forbiddenError();
}

/** Settings, Recruitment: the default lifetime of a new link (1 to 90 days; 14 by default). */
export async function linkDays(): Promise<number> {
  return clampLinkDays(await getSetting("employer_shortlists.link_days").catch(() => LINK_DAYS.default));
}

const personName = sql<string>`coalesce(${cvSubmissions.name}, nullif(btrim(${candidateProfiles.legalName}), ''), ${users.displayName}, '')`;

/** The Shortlists card: every shortlist of the requirement, newest first, with the answers per person. */
export async function listShortlistsForRequirement(ctx: StaffContext, requirement: { id: string; status: RequirementStatus }, now: Date = new Date()): Promise<ShortlistCardRow[]> {
  if (!staffCan(ctx, "requirements.view")) throw forbiddenError();
  const withNames = staffCan(ctx, "candidates.view");
  const shortlists = await db.select().from(employerShortlists).where(eq(employerShortlists.requirementId, requirement.id)).orderBy(desc(employerShortlists.createdAt)).limit(50);
  if (!shortlists.length) return [];
  const items = await db
    .select({ shortlistId: employerShortlistItems.shortlistId, number: employerShortlistItems.number, decision: employerShortlistItems.decision, consentAt: employerShortlistItems.consentAt, name: personName })
    .from(employerShortlistItems)
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, employerShortlistItems.cvSubmissionId))
    .leftJoin(candidateProfiles, eq(candidateProfiles.id, employerShortlistItems.candidateId))
    .leftJoin(users, eq(users.id, candidateProfiles.userId))
    .where(inArray(employerShortlistItems.shortlistId, shortlists.map((s) => s.id)))
    .orderBy(asc(employerShortlistItems.number));
  return shortlists.map((s) => {
    const own = items.filter((i) => i.shortlistId === s.id);
    return {
      id: s.id,
      code: s.code,
      title: s.title,
      status: s.status,
      state: linkState(s, requirement.status, now),
      expiresAt: s.expiresAt,
      lastOpenedAt: s.lastOpenedAt,
      lastAnsweredAt: s.lastAnsweredAt,
      summary: summariseAnswers(own),
      people: own.map((i) => ({ number: i.number, name: withNames ? i.name || null : null, decision: i.decision, consented: i.consentAt !== null })),
    };
  });
}

/** The builder page: the shortlist (it must belong to the requirement), its people, answers, trust and activity. */
export async function getShortlistDetail(ctx: StaffContext, requirementId: string, shortlistId: string, now: Date = new Date()): Promise<ShortlistDetail | null> {
  assertView(ctx);
  const [s] = await db
    .select()
    .from(employerShortlists)
    .where(and(eq(employerShortlists.id, shortlistId), eq(employerShortlists.requirementId, requirementId)))
    .limit(1);
  if (!s) return null;
  const consentBy = alias(users, "consent_by");
  const createdBy = alias(users, "created_by");
  const sharedBy = alias(users, "shared_by");
  const canOpenCopies = staffCan(ctx, ["recruitment.manage", "candidates.view_documents"], "any");

  const [requirement, rows, activity, names, defaultDays] = await Promise.all([
    loadShortlistRequirement(s.requirementId),
    db
      .select({
        i: employerShortlistItems,
        name: personName,
        cvCode: cvSubmissions.code,
        cvStatus: cvSubmissions.status,
        hidden: sql<boolean>`coalesce(${candidateProfiles.deletedAt} is not null or ${users.status} <> 'active' or ${candidateIsMinorSql}, false)`,
        copy: files,
        consentByName: consentBy.displayName,
        hasResume: sql<boolean>`exists (select 1 from ${resumeRequests} where ${and(eq(resumeRequests.cvSubmissionId, employerShortlistItems.cvSubmissionId), notInArray(resumeRequests.status, [...UNUSED_RESUME_STATUSES]))})`,
      })
      .from(employerShortlistItems)
      .leftJoin(cvSubmissions, eq(cvSubmissions.id, employerShortlistItems.cvSubmissionId))
      .leftJoin(candidateProfiles, eq(candidateProfiles.id, employerShortlistItems.candidateId))
      .leftJoin(users, eq(users.id, candidateProfiles.userId))
      .leftJoin(files, and(eq(files.id, employerShortlistItems.cvCopyFileId), sql`${files.deletedAt} is null`))
      .leftJoin(consentBy, eq(consentBy.id, employerShortlistItems.consentByUserId))
      .where(eq(employerShortlistItems.shortlistId, s.id))
      .orderBy(asc(employerShortlistItems.number)),
    db
      .select({ id: employerShortlistEvents.id, kind: employerShortlistEvents.kind, number: employerShortlistItems.number, at: employerShortlistEvents.createdAt })
      .from(employerShortlistEvents)
      .leftJoin(employerShortlistItems, eq(employerShortlistItems.id, employerShortlistEvents.itemId))
      .where(eq(employerShortlistEvents.shortlistId, s.id))
      .orderBy(desc(employerShortlistEvents.createdAt))
      .limit(ACTIVITY_LIMIT),
    db
      .select({ createdBy: createdBy.displayName, sharedBy: sharedBy.displayName })
      .from(employerShortlists)
      .leftJoin(createdBy, eq(createdBy.id, employerShortlists.createdByUserId))
      .leftJoin(sharedBy, eq(sharedBy.id, employerShortlists.sharedByUserId))
      .where(eq(employerShortlists.id, s.id))
      .limit(1),
    linkDays(),
  ]);
  const trust = await requirementTrust(requirement);

  const items = rows.map(({ i, name, cvCode, cvStatus, hidden, copy, consentByName, hasResume }): ShortlistItemDetail => {
    const scan = copy ? (copy.scanStatus === "infected" ? "failed" : copy.scanStatus === "pending" || copy.scanStatus === "error" ? "pending" : "ok") : null;
    return {
      id: i.id,
      number: i.number,
      kind: i.candidateId ? "profile" : "cv",
      personId: (i.candidateId ?? i.cvSubmissionId)!,
      name: name || "Name not given",
      code: i.cvSubmissionId ? cvCode : null,
      cvStatus: i.cvSubmissionId ? cvStatus : null,
      hidden: Boolean(i.candidateId && hidden),
      trade: i.trade,
      experienceSummary: i.experienceSummary,
      assessmentNote: i.assessmentNote,
      includeDocuments: i.includeDocuments,
      cvCopy: copy && scan ? { id: copy.id, name: copy.originalName, scan, url: scan === "ok" && canOpenCopies ? fileUrl(copy) : null } : null,
      cvFallback: i.cvSubmissionId && hasResume ? "resume" : "note",
      consent: i.consentMethod && i.consentAt ? { method: i.consentMethod, at: i.consentAt, byName: consentByName } : null,
      decision: i.decision,
      employerNote: i.employerNote,
      decidedAt: i.decidedAt,
    };
  });

  return {
    shortlist: s,
    requirement,
    state: linkState(s, requirement.status, now),
    trust,
    items,
    summary: summariseAnswers(items),
    problems: shareProblems({
      people: items.map((i) => ({ number: i.number, consented: i.consent !== null, texts: [i.trade, i.experienceSummary, i.assessmentNote] })),
      requirementStatus: requirement.status,
      shortlistTexts: [s.title, s.messageToEmployer],
    }),
    activity: activity.map((a) => ({ id: a.id, kind: a.kind, number: a.number, at: a.at })),
    createdByName: names[0]?.createdBy ?? null,
    sharedByName: names[0]?.sharedBy ?? null,
    defaultDays,
  };
}

/** People already on the shortlist ("cv:<id>" / "profile:<id>"), to leave out of the picker. */
export async function shortlistPersonKeys(shortlistId: string): Promise<Set<string>> {
  const rows = await db
    .select({ cv: employerShortlistItems.cvSubmissionId, profile: employerShortlistItems.candidateId })
    .from(employerShortlistItems)
    .where(eq(employerShortlistItems.shortlistId, shortlistId));
  return new Set(rows.map((r) => (r.profile ? personKey({ kind: "profile", id: r.profile }) : personKey({ kind: "cv", id: r.cv! }))));
}

/**
 * CV matches for the requirement (best first), without the people already added. Null while ops.cv_matching is off
 * (the CV search still works). Needs candidates.view (findMatches checks it).
 */
export async function listPickerMatches(ctx: StaffContext, requirementId: string, exclude: ReadonlySet<string>): Promise<PickerPerson[] | null> {
  if (!(await featureOn("ops.cv_matching"))) return null;
  const criteria = await getRequirementCriteria(ctx, requirementId);
  if (!criteria) return [];
  const { items } = await findMatches(ctx, criteria, { limit: 60 });
  return items
    .map((m): PickerPerson => ({
      key: personKey({ kind: m.kind, id: m.id }),
      kind: m.kind,
      id: m.id,
      code: m.code,
      name: m.name,
      trade: m.trade,
      experienceYears: m.experienceYears,
      detail: m.reason,
      status: m.status,
    }))
    .filter((p) => !exclude.has(p.key));
}

/** CV search by name, reference or trade (the CV list's own search; candidates.view). */
export async function searchPickerCvs(ctx: StaffContext, q: string | undefined, exclude: ReadonlySet<string>): Promise<PickerPerson[]> {
  if (!q?.trim()) return [];
  const { items } = await listCvSubmissions(ctx, { q: q.trim() }, { page: 1, pageSize: 20, offset: 0 });
  return items
    .map((c): PickerPerson => ({
      key: personKey({ kind: "cv", id: c.id }),
      kind: "cv",
      id: c.id,
      code: c.code,
      name: c.name,
      trade: c.tradeLabel,
      experienceYears: c.experienceYears,
      detail: c.countryName ? `Prefers ${c.countryName}` : null,
      status: c.status,
    }))
    .filter((p) => !exclude.has(p.key));
}

import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { candidateProfiles, cvSubmissions, employerPapers, employerShortlistItems, employerShortlists, organizations, requirementRequests, skillVideos, users } from "@/db/schema";
import type { EmployerShortlistDecision, EmployerShortlistDetailLevel, EmployerShortlistStatus } from "@/db/schema/employer-shortlists";
import type { RequirementStatus } from "@/db/schema/operations";
import { candidateIsMinorSql } from "@/modules/candidates/minor-sql";
import { businessToday } from "@/modules/employer-papers/queries";
import { featureOn } from "@/modules/settings/feature-gate";

import type { LinkState } from "./constants";
import { cardTitle, effectiveDetailLevel, employerTrust, linkState, shownName, TRUST_PAPER_KINDS, type EmployerTrust } from "./rules";

/**
 * The page model shared by the employer's page (/shortlist/<token>), the staff preview and the PDFs: the shortlist, the
 * requirement, the trust rule and effective detail level (checked again on every call), and one card per person whose
 * agreement is confirmed. Profiles that were erased, closed or belong to someone under 18 are never shown. Approved
 * skill videos only, and only while ops.skill_videos is on.
 */

export type ShortlistSubject = { type: "cv_submission"; id: string; userId: null } | { type: "candidate"; id: string; userId: string };

export type ShortlistViewItem = {
  id: string;
  number: number;
  /** "Candidate 3 · R. K. N." at the effective detail level. */
  title: string;
  trade: string;
  experienceSummary: string | null;
  assessmentNote: string | null;
  includeDocuments: boolean;
  cvCopyFileId: string | null;
  consented: boolean;
  videos: { id: string; url: string; title: string }[];
  decision: EmployerShortlistDecision | null;
  employerNote: string | null;
  subject: ShortlistSubject;
};

export type ShortlistRequirementRef = { id: string; code: string; title: string; status: RequirementStatus; organizationId: string | null; employerName: string };

export type ShortlistView = {
  shortlist: {
    id: string;
    code: string;
    title: string;
    messageToEmployer: string | null;
    status: EmployerShortlistStatus;
    storedLevel: EmployerShortlistDetailLevel;
    linkVersion: number;
    linkIssuedAt: Date | null;
    expiresAt: Date | null;
    respondentName: string | null;
    respondentRole: string | null;
    lastAnsweredAt: Date | null;
  };
  requirement: ShortlistRequirementRef;
  trust: EmployerTrust;
  /** What the employer gets now (full only while trusted). */
  level: EmployerShortlistDetailLevel;
  state: LinkState;
  items: ShortlistViewItem[];
};

/** The requirement's trust: a verified organisation, or a current demand letter / power of attorney (papers switch on). */
export async function requirementTrust(requirement: { id: string; organizationId: string | null }, tx: DbOrTx = db): Promise<EmployerTrust> {
  const papersOn = await featureOn("ops.employer_papers");
  const [org, papers] = await Promise.all([
    requirement.organizationId
      ? tx
          .select({ status: organizations.status })
          .from(organizations)
          .where(and(eq(organizations.id, requirement.organizationId), isNull(organizations.deletedAt)))
          .limit(1)
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
    papersOn
      ? tx
          .select({ kind: employerPapers.kind, expiresOn: employerPapers.expiresOn })
          .from(employerPapers)
          .where(and(eq(employerPapers.requirementId, requirement.id), inArray(employerPapers.kind, [...TRUST_PAPER_KINDS])))
      : Promise.resolve([]),
  ]);
  return employerTrust({ organizationStatus: org?.status ?? null, papers, papersOn, today: businessToday() });
}

/** The requirement with the employer's name for the page and the watermark. */
export async function loadShortlistRequirement(id: string, tx: DbOrTx = db): Promise<ShortlistRequirementRef & { contactName: string; contactEmail: string | null; contactPhone: string | null; assignedToUserId: string | null }> {
  const [row] = await tx
    .select({ r: requirementRequests, orgName: organizations.name })
    .from(requirementRequests)
    .leftJoin(organizations, eq(organizations.id, requirementRequests.organizationId))
    .where(eq(requirementRequests.id, id))
    .limit(1);
  if (!row) throw new Error("Shortlist requirement missing");
  const { r } = row;
  return {
    id: r.id,
    code: r.code,
    title: r.title,
    status: r.status,
    organizationId: r.organizationId,
    employerName: row.orgName?.trim() || r.organizationName?.trim() || "the employer",
    contactName: r.contactName,
    contactEmail: r.contactEmail,
    contactPhone: r.contactPhone,
    assignedToUserId: r.assignedToUserId,
  };
}

/**
 * The view of one shortlist. `includeUnconsented` (staff PDF check only) keeps people whose agreement is not confirmed
 * yet; `level` asks for a detail level (staff checks before sharing), still never above what the trust rule allows.
 */
export async function loadShortlistView(
  shortlistId: string,
  opts: { now?: Date; includeUnconsented?: boolean; level?: EmployerShortlistDetailLevel; tx?: DbOrTx } = {},
): Promise<ShortlistView | null> {
  const tx = opts.tx ?? db;
  const now = opts.now ?? new Date();
  const [s] = await tx.select().from(employerShortlists).where(eq(employerShortlists.id, shortlistId)).limit(1);
  if (!s) return null;
  const requirement = await loadShortlistRequirement(s.requirementId, tx);
  const trust = await requirementTrust(requirement, tx);
  const level = effectiveDetailLevel(opts.level ?? s.detailLevel, trust.trusted);

  const rows = await tx
    .select({
      i: employerShortlistItems,
      cvName: cvSubmissions.name,
      profileName: sql<string | null>`coalesce(nullif(btrim(${candidateProfiles.legalName}), ''), ${users.displayName})`,
      profileUserId: candidateProfiles.userId,
      profileHidden: sql<boolean>`coalesce(${candidateProfiles.deletedAt} is not null or ${users.status} <> 'active' or ${candidateIsMinorSql}, false)`,
    })
    .from(employerShortlistItems)
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, employerShortlistItems.cvSubmissionId))
    .leftJoin(candidateProfiles, eq(candidateProfiles.id, employerShortlistItems.candidateId))
    .leftJoin(users, eq(users.id, candidateProfiles.userId))
    .where(and(eq(employerShortlistItems.shortlistId, s.id), opts.includeUnconsented ? undefined : isNotNull(employerShortlistItems.consentAt)))
    .orderBy(asc(employerShortlistItems.number));
  const visible = rows.filter((r) => (r.i.candidateId ? !r.profileHidden && r.profileUserId : r.cvName !== null));

  const videosOn = visible.length > 0 && (await featureOn("ops.skill_videos"));
  const cvIds = visible.flatMap((r) => (r.i.cvSubmissionId ? [r.i.cvSubmissionId] : []));
  const profileIds = visible.flatMap((r) => (r.i.candidateId ? [r.i.candidateId] : []));
  const videos = videosOn
    ? await tx
        .select({ id: skillVideos.id, url: skillVideos.url, title: skillVideos.title, cvSubmissionId: skillVideos.cvSubmissionId, candidateId: skillVideos.candidateId })
        .from(skillVideos)
        .where(
          and(
            eq(skillVideos.status, "approved"),
            or(cvIds.length ? inArray(skillVideos.cvSubmissionId, cvIds) : sql`false`, profileIds.length ? inArray(skillVideos.candidateId, profileIds) : sql`false`),
          ),
        )
        .orderBy(desc(skillVideos.createdAt))
    : [];

  const items = visible.map(({ i, cvName, profileName, profileUserId }): ShortlistViewItem => {
    const fullName = i.candidateId ? profileName : cvName;
    const subject: ShortlistSubject = i.candidateId ? { type: "candidate", id: i.candidateId, userId: profileUserId! } : { type: "cv_submission", id: i.cvSubmissionId!, userId: null };
    return {
      id: i.id,
      number: i.number,
      title: cardTitle(i.number, shownName(level, fullName)),
      trade: i.trade,
      experienceSummary: i.experienceSummary,
      assessmentNote: i.assessmentNote,
      includeDocuments: i.includeDocuments,
      cvCopyFileId: i.cvCopyFileId,
      consented: i.consentAt !== null,
      videos: videos.filter((v) => (i.candidateId ? v.candidateId === i.candidateId : v.cvSubmissionId === i.cvSubmissionId)).map((v) => ({ id: v.id, url: v.url, title: v.title })),
      decision: i.decision,
      employerNote: i.employerNote,
      subject,
    };
  });

  return {
    shortlist: {
      id: s.id,
      code: s.code,
      title: s.title,
      messageToEmployer: s.messageToEmployer,
      status: s.status,
      storedLevel: s.detailLevel,
      linkVersion: s.linkVersion,
      linkIssuedAt: s.linkIssuedAt,
      expiresAt: s.expiresAt,
      respondentName: s.respondentName,
      respondentRole: s.respondentRole,
      lastAnsweredAt: s.lastAnsweredAt,
    },
    requirement: { id: requirement.id, code: requirement.code, title: requirement.title, status: requirement.status, organizationId: requirement.organizationId, employerName: requirement.employerName },
    trust,
    level,
    state: linkState(s, requirement.status, now),
    items,
  };
}

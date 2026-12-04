import "server-only";

import { and, asc, count, desc, eq, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { SelectOption } from "@/components/shared/types";
import type { PlatformPermission } from "@/config/permissions";
import { db } from "@/db";
import { applications, candidateProfiles, cvSubmissions, employerWatchAllowances, employerWatchFlags, jobs, organizations, requirementRequests, users } from "@/db/schema";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { EmployerWatchLevel, EmployerWatchReason, EmployerWatchSource } from "@/db/schema/employer-watch";
import { ActionError } from "@/lib/actions";
import { humanize } from "@/lib/format";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { CV_SUBMISSION_STATUS_LABELS } from "@/modules/operations/cv-submission-schemas";
import { EMPLOYER_KIND_LABELS } from "@/modules/organizations/employer-kind";
import { listPlacementsForStaff } from "@/modules/recruitment/queries";
import { featureOn } from "@/modules/settings/feature-gate";

import { WATCH_LEVEL_RANK, type WatchSubjectKind, type WatchTab } from "./constants";
import { allowanceSubjectColumn } from "./guard";
import { effectiveLevel, unallowedFlags, type WatchSubjectRef } from "./rules";

/**
 * Employer watch list reads (staff only). Banners read through watchForTarget, list badges through watchLevelsFor,
 * the employer card through getEmployerWatch and the list page through listWatchFlags / watchTabCounts.
 */

const flaggedBy = alias(users, "watch_flagged_by");
const clearedBy = alias(users, "watch_cleared_by");
const allowedBy = alias(users, "watch_allowed_by");

function assertStaff(ctx: StaffContext, permissions: PlatformPermission[]): void {
  if (!staffCan(ctx, permissions, "any")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

// ---------------------------------------------------------------------------
// Banners and badges
// ---------------------------------------------------------------------------

/** Where a banner is shown. Subjects: requirement (requirement), candidate (application), CV (cv). */
export type WatchTarget =
  | { organizationId: string | null | undefined }
  | { requirementId: string }
  | { applicationId: string }
  | { cvSubmissionId: string }
  | { employerName: string | null | undefined };

export type ActiveFlagSummary = { id: string; level: EmployerWatchLevel; reason: EmployerWatchReason; createdAt: Date; flaggedByName: string | null };
export type WatchAllowanceSummary = { allowedByName: string | null; createdAt: Date; reason: string };
export type WatchNameMatch = { id: string; name: string; level: EmployerWatchLevel };

export type WatchBannerData =
  | {
      kind: "flagged";
      organization: { id: string; name: string };
      level: EmployerWatchLevel;
      flags: ActiveFlagSummary[];
      subject: WatchSubjectRef | null;
      /** True when a Do not send flag blocks the subject (no live allowance for every such flag). */
      blocked: boolean;
      /** The latest live allowance when the subject is allowed for every Do not send flag. */
      allowance: WatchAllowanceSummary | null;
    }
  | { kind: "possible_match"; typedName: string; matches: WatchNameMatch[] };

async function levelsByOrg(orgIds: string[]): Promise<Map<string, EmployerWatchLevel>> {
  const ids = [...new Set(orgIds)];
  if (!ids.length) return new Map();
  const rows = await db
    .select({ organizationId: employerWatchFlags.organizationId, level: employerWatchFlags.level })
    .from(employerWatchFlags)
    .where(and(inArray(employerWatchFlags.organizationId, ids), isNull(employerWatchFlags.clearedAt)));
  const out = new Map<string, EmployerWatchLevel>();
  for (const r of rows) {
    const current = out.get(r.organizationId);
    if (!current || WATCH_LEVEL_RANK[r.level] > WATCH_LEVEL_RANK[current]) out.set(r.organizationId, r.level);
  }
  return out;
}

/** Effective level per employer for list badges; empty while the switch is off. */
export async function watchLevelsFor(ctx: StaffContext, orgIds: string[]): Promise<Map<string, EmployerWatchLevel>> {
  if (!ctx.user.isStaff || !(await featureOn("ops.employer_watch"))) return new Map();
  return levelsByOrg(orgIds);
}

/**
 * Employers with active flags whose name (or legal name) is the typed name or close to it (pg_trgm similarity 0.5),
 * best match first, at most three. Only ever used for a "possible match" warning, never to block.
 */
export async function findWatchedByName(name: string | null | undefined): Promise<WatchNameMatch[]> {
  const typed = (name ?? "").trim();
  if (typed.length < 3) return [];
  const score = sql<number>`greatest(similarity(${organizations.name}, ${typed}), similarity(coalesce(${organizations.legalName}, ''), ${typed}))`;
  const rows = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(
      and(
        eq(organizations.type, "employer"),
        isNull(organizations.deletedAt),
        sql`exists (select 1 from employer_watch_flags f where f.organization_id = ${organizations.id} and f.cleared_at is null)`,
        or(sql`lower(${organizations.name}) = lower(${typed})`, sql`${score} >= 0.5`),
      ),
    )
    .orderBy(desc(score), asc(organizations.name))
    .limit(3);
  const levels = await levelsByOrg(rows.map((r) => r.id));
  return rows.flatMap((r) => {
    const level = levels.get(r.id);
    return level ? [{ id: r.id, name: r.name, level }] : [];
  });
}

async function flaggedBanner(organizationId: string, subject: WatchSubjectRef | null): Promise<WatchBannerData | null> {
  const flags = await db
    .select({ id: employerWatchFlags.id, level: employerWatchFlags.level, reason: employerWatchFlags.reason, createdAt: employerWatchFlags.createdAt, flaggedByName: flaggedBy.displayName })
    .from(employerWatchFlags)
    .leftJoin(flaggedBy, eq(flaggedBy.id, employerWatchFlags.flaggedByUserId))
    .where(and(eq(employerWatchFlags.organizationId, organizationId), isNull(employerWatchFlags.clearedAt)))
    .orderBy(desc(employerWatchFlags.createdAt));
  if (!flags.length) return null;
  flags.sort((a, b) => WATCH_LEVEL_RANK[b.level] - WATCH_LEVEL_RANK[a.level]);
  const [org] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  const doNotSend = flags.filter((f) => f.level === "do_not_send");
  let blocked = false;
  let allowance: WatchAllowanceSummary | null = null;
  if (subject && doNotSend.length) {
    const live = await db
      .select({ flagId: employerWatchAllowances.flagId, reason: employerWatchAllowances.reason, createdAt: employerWatchAllowances.createdAt, allowedByName: allowedBy.displayName })
      .from(employerWatchAllowances)
      .leftJoin(allowedBy, eq(allowedBy.id, employerWatchAllowances.allowedByUserId))
      .where(
        and(
          inArray(employerWatchAllowances.flagId, doNotSend.map((f) => f.id)),
          eq(allowanceSubjectColumn(subject.kind), subject.id),
          isNull(employerWatchAllowances.revokedAt),
        ),
      )
      .orderBy(desc(employerWatchAllowances.createdAt));
    blocked = unallowedFlags(doNotSend, new Set(live.map((a) => a.flagId))).length > 0;
    const latest = live[0];
    allowance = !blocked && latest ? { allowedByName: latest.allowedByName, createdAt: latest.createdAt, reason: latest.reason } : null;
  }
  return {
    kind: "flagged",
    organization: { id: organizationId, name: org?.name ?? "This employer" },
    level: effectiveLevel(flags.map((f) => f.level))!,
    flags,
    subject,
    blocked,
    allowance,
  };
}

async function possibleMatch(name: string | null | undefined): Promise<WatchBannerData | null> {
  const matches = await findWatchedByName(name);
  return matches.length ? { kind: "possible_match", typedName: (name ?? "").trim(), matches } : null;
}

/**
 * What a banner shows for a page (staff only; the caller checks the switch). An organisation link gives the flags
 * and, with a subject, whether the step is blocked or allowed; a typed employer name only gives possible matches.
 */
export async function watchForTarget(ctx: StaffContext, target: WatchTarget): Promise<WatchBannerData | null> {
  if (!ctx.user.isStaff) return null;
  if ("organizationId" in target) return target.organizationId ? flaggedBanner(target.organizationId, null) : null;
  if ("requirementId" in target) {
    const [r] = await db
      .select({ organizationId: requirementRequests.organizationId, organizationName: requirementRequests.organizationName })
      .from(requirementRequests)
      .where(eq(requirementRequests.id, target.requirementId))
      .limit(1);
    if (!r) return null;
    return r.organizationId ? flaggedBanner(r.organizationId, { kind: "requirement", id: target.requirementId }) : possibleMatch(r.organizationName);
  }
  if ("applicationId" in target) {
    const [a] = await db
      .select({ candidateId: applications.candidateId, organizationId: jobs.organizationId })
      .from(applications)
      .innerJoin(jobs, eq(jobs.id, applications.jobId))
      .where(eq(applications.id, target.applicationId))
      .limit(1);
    return a?.organizationId ? flaggedBanner(a.organizationId, { kind: "candidate", id: a.candidateId }) : null;
  }
  if ("cvSubmissionId" in target) {
    const [c] = await db.select({ organizationId: cvSubmissions.placedOrganizationId }).from(cvSubmissions).where(eq(cvSubmissions.id, target.cvSubmissionId)).limit(1);
    return c?.organizationId ? flaggedBanner(c.organizationId, { kind: "cv_submission", id: target.cvSubmissionId }) : null;
  }
  return possibleMatch(target.employerName);
}

// ---------------------------------------------------------------------------
// The employer card
// ---------------------------------------------------------------------------

export type WatchFlagRow = {
  id: string;
  organizationId: string;
  level: EmployerWatchLevel;
  reason: EmployerWatchReason;
  details: string;
  source: EmployerWatchSource;
  /** The reporting worker's CV: name only with candidates.view. */
  cv: { id: string; code: string; name: string | null } | null;
  flaggedByName: string | null;
  createdAt: Date;
  clearedAt: Date | null;
  clearedByName: string | null;
  clearReason: string | null;
};

export type WatchAllowanceView = {
  id: string;
  flagId: string;
  subject: WatchSubjectKind;
  subjectId: string;
  label: string;
  href: string | null;
  reason: string;
  allowedByName: string | null;
  createdAt: Date;
};

export type WatchWorker = { key: string; label: string; detail: string; href: string };

export type EmployerWatchView = {
  organization: { id: string; name: string };
  level: EmployerWatchLevel | null;
  active: (WatchFlagRow & { allowances: WatchAllowanceView[] })[];
  cleared: WatchFlagRow[];
  /** CVs supplied to the employer (Selected to Departed) and placements still running; empty without the permissions. */
  workers: WatchWorker[];
};

const SUPPLIED_STATUSES: CvSubmissionStatus[] = ["selected", "medical", "visa", "ticket", "departed"];
const RUNNING_PLACEMENTS = new Set(["pending_joining", "mobilising", "joined", "replacement_required"]);

function selectFlags(where: SQL, order: SQL[], limit: number) {
  return db
    .select({
      flag: employerWatchFlags,
      organizationName: organizations.name,
      cvCode: cvSubmissions.code,
      cvName: cvSubmissions.name,
      flaggedByName: flaggedBy.displayName,
      clearedByName: clearedBy.displayName,
      allowanceCount: sql<number>`(select count(*)::int from employer_watch_allowances a where a.flag_id = ${employerWatchFlags.id} and a.revoked_at is null)`,
    })
    .from(employerWatchFlags)
    .innerJoin(organizations, eq(organizations.id, employerWatchFlags.organizationId))
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, employerWatchFlags.cvSubmissionId))
    .leftJoin(flaggedBy, eq(flaggedBy.id, employerWatchFlags.flaggedByUserId))
    .leftJoin(clearedBy, eq(clearedBy.id, employerWatchFlags.clearedByUserId))
    .where(where)
    .orderBy(...order)
    .limit(limit);
}

type FlagSelectRow = Awaited<ReturnType<typeof selectFlags>>[number];

function toFlagRow(r: FlagSelectRow, canNames: boolean): WatchFlagRow {
  const f = r.flag;
  return {
    id: f.id,
    organizationId: f.organizationId,
    level: f.level,
    reason: f.reason,
    details: f.details,
    source: f.source,
    cv: f.cvSubmissionId && r.cvCode ? { id: f.cvSubmissionId, code: r.cvCode, name: canNames ? r.cvName : null } : null,
    flaggedByName: r.flaggedByName,
    createdAt: f.createdAt,
    clearedAt: f.clearedAt,
    clearedByName: r.clearedByName,
    clearReason: f.clearReason,
  };
}

function uniqueIds(values: (string | null)[]): string[] {
  return [...new Set(values.filter((v): v is string => Boolean(v)))];
}

/** Live allowances of the given flags, with what each one covers (names need candidates.view). */
async function liveAllowances(ctx: StaffContext, flagIds: string[]): Promise<WatchAllowanceView[]> {
  if (!flagIds.length) return [];
  const rows = await db
    .select({ a: employerWatchAllowances, allowedByName: allowedBy.displayName })
    .from(employerWatchAllowances)
    .leftJoin(allowedBy, eq(allowedBy.id, employerWatchAllowances.allowedByUserId))
    .where(and(inArray(employerWatchAllowances.flagId, flagIds), isNull(employerWatchAllowances.revokedAt)))
    .orderBy(desc(employerWatchAllowances.createdAt));
  const canNames = staffCan(ctx, "candidates.view");
  const requirementIds = uniqueIds(rows.map((r) => r.a.requirementId));
  const candidateIds = canNames ? uniqueIds(rows.map((r) => r.a.candidateId)) : [];
  const cvIds = uniqueIds(rows.map((r) => r.a.cvSubmissionId));
  const [requirements, candidates, cvs] = await Promise.all([
    requirementIds.length
      ? db.select({ id: requirementRequests.id, code: requirementRequests.code, title: requirementRequests.title }).from(requirementRequests).where(inArray(requirementRequests.id, requirementIds))
      : Promise.resolve([]),
    candidateIds.length
      ? db.select({ id: candidateProfiles.id, name: users.displayName }).from(candidateProfiles).innerJoin(users, eq(users.id, candidateProfiles.userId)).where(inArray(candidateProfiles.id, candidateIds))
      : Promise.resolve([]),
    cvIds.length ? db.select({ id: cvSubmissions.id, code: cvSubmissions.code, name: cvSubmissions.name }).from(cvSubmissions).where(inArray(cvSubmissions.id, cvIds)) : Promise.resolve([]),
  ]);
  const requirementById = new Map(requirements.map((r) => [r.id, r]));
  const candidateById = new Map(candidates.map((c) => [c.id, c]));
  const cvById = new Map(cvs.map((c) => [c.id, c]));
  return rows.map(({ a, allowedByName }): WatchAllowanceView => {
    const base = { id: a.id, flagId: a.flagId, reason: a.reason, allowedByName, createdAt: a.createdAt };
    if (a.requirementId) {
      const r = requirementById.get(a.requirementId);
      return { ...base, subject: "requirement", subjectId: a.requirementId, label: r ? `Requirement ${r.code}: ${r.title}` : "A requirement", href: `/admin/requirements/${a.requirementId}` };
    }
    if (a.candidateId) {
      const c = candidateById.get(a.candidateId);
      return { ...base, subject: "candidate", subjectId: a.candidateId, label: c ? `Worker ${c.name}` : "A worker in the hiring pipeline", href: canNames ? `/admin/candidates/${a.candidateId}` : null };
    }
    const cvId = a.cvSubmissionId ?? "";
    const cv = cvById.get(cvId);
    return { ...base, subject: "cv_submission", subjectId: cvId, label: cv ? `CV ${cv.code}${canNames ? `: ${cv.name}` : ""}` : "A CV", href: canNames ? `/admin/cv-submissions/${cvId}` : null };
  });
}

async function workersWith(ctx: StaffContext, organizationId: string): Promise<WatchWorker[]> {
  const [cvs, placements] = await Promise.all([
    staffCan(ctx, "candidates.view")
      ? db
          .select({ id: cvSubmissions.id, code: cvSubmissions.code, name: cvSubmissions.name, trade: cvSubmissions.tradeLabel, status: cvSubmissions.status })
          .from(cvSubmissions)
          .where(and(eq(cvSubmissions.placedOrganizationId, organizationId), inArray(cvSubmissions.status, SUPPLIED_STATUSES)))
          .orderBy(desc(cvSubmissions.updatedAt))
          .limit(100)
      : Promise.resolve([]),
    staffCan(ctx, ["recruitment.view", "recruitment.mobilisation"], "any")
      ? listPlacementsForStaff(ctx, { organizationId }, { page: 1, pageSize: 100, offset: 0 }).then((p) => p.items.filter((i) => RUNNING_PLACEMENTS.has(i.status)))
      : Promise.resolve([]),
  ]);
  return [
    ...cvs.map((c) => ({ key: `cv:${c.id}`, label: `${c.name} (${c.code})`, detail: `${c.trade} · CV stage: ${CV_SUBMISSION_STATUS_LABELS[c.status]}`, href: `/admin/cv-submissions/${c.id}` })),
    ...placements.map((p) => ({ key: `placement:${p.id}`, label: `${p.candidateName} (${p.applicationCode})`, detail: `${p.jobTitle} · placement ${humanize(p.status).toLowerCase()}`, href: `/admin/pipeline/${p.applicationId}` })),
  ];
}

/** The Watch list card of an employer page (orgs.view): active flags with allowances, history and workers. Null for non-employers. */
export async function getEmployerWatch(ctx: StaffContext, organizationId: string): Promise<EmployerWatchView | null> {
  assertStaff(ctx, ["orgs.view"]);
  const [org] = await db.select({ id: organizations.id, name: organizations.name, type: organizations.type }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  if (!org || org.type !== "employer") return null;
  const canNames = staffCan(ctx, "candidates.view");
  const rows = await selectFlags(eq(employerWatchFlags.organizationId, org.id), [desc(employerWatchFlags.createdAt)], 200);
  const flags = rows.map((r) => toFlagRow(r, canNames));
  const active = flags.filter((f) => !f.clearedAt).sort((a, b) => WATCH_LEVEL_RANK[b.level] - WATCH_LEVEL_RANK[a.level] || b.createdAt.getTime() - a.createdAt.getTime());
  const cleared = flags.filter((f) => f.clearedAt).sort((a, b) => (b.clearedAt?.getTime() ?? 0) - (a.clearedAt?.getTime() ?? 0));
  const [allowances, workers] = await Promise.all([liveAllowances(ctx, active.filter((f) => f.level === "do_not_send").map((f) => f.id)), workersWith(ctx, org.id)]);
  return {
    organization: { id: org.id, name: org.name },
    level: effectiveLevel(active.map((f) => f.level)),
    active: active.map((f) => ({ ...f, allowances: allowances.filter((a) => a.flagId === f.id) })),
    cleared,
    workers,
  };
}

// ---------------------------------------------------------------------------
// The list page and the "Add an employer" page
// ---------------------------------------------------------------------------

export type WatchListItem = WatchFlagRow & { organizationName: string; allowanceCount: number };

const LIST_PERMISSIONS: PlatformPermission[] = ["orgs.view", "candidates.manage"];
const ADD_PERMISSIONS: PlatformPermission[] = ["orgs.manage", "candidates.manage"];

function tabWhere(tab: WatchTab): SQL {
  if (tab === "cleared") return isNotNull(employerWatchFlags.clearedAt);
  return sql`${employerWatchFlags.level} = ${tab} and ${employerWatchFlags.clearedAt} is null`;
}

/** One tab of the list (orgs.view or candidates.manage), newest first, at most 300 rows. */
export async function listWatchFlags(ctx: StaffContext, tab: WatchTab): Promise<WatchListItem[]> {
  assertStaff(ctx, LIST_PERMISSIONS);
  const order = tab === "cleared" ? [desc(employerWatchFlags.clearedAt), desc(employerWatchFlags.createdAt)] : [desc(employerWatchFlags.createdAt)];
  const canNames = staffCan(ctx, "candidates.view");
  const rows = await selectFlags(tabWhere(tab), order, 300);
  return rows.map((r) => ({ ...toFlagRow(r, canNames), organizationName: r.organizationName, allowanceCount: r.allowanceCount }));
}

export async function watchTabCounts(ctx: StaffContext): Promise<Record<WatchTab, number>> {
  assertStaff(ctx, LIST_PERMISSIONS);
  const cleared = sql<boolean>`${employerWatchFlags.clearedAt} is not null`;
  const rows = await db.select({ level: employerWatchFlags.level, cleared, n: count() }).from(employerWatchFlags).groupBy(employerWatchFlags.level, cleared);
  const out: Record<WatchTab, number> = { do_not_send: 0, watch: 0, cleared: 0 };
  for (const r of rows) out[r.cleared ? "cleared" : r.level] += r.n;
  return out;
}

/** Employers (companies and travel agencies) for the employer picker. */
export async function employerOptions(ctx: StaffContext): Promise<SelectOption[]> {
  assertStaff(ctx, ADD_PERMISSIONS);
  const rows = await db
    .select({ id: organizations.id, name: organizations.name, employerKind: organizations.employerKind, city: organizations.city, countryCode: organizations.countryCode })
    .from(organizations)
    .where(and(eq(organizations.type, "employer"), isNull(organizations.deletedAt)))
    .orderBy(asc(organizations.name))
    .limit(2000);
  return rows.map((o) => ({
    value: o.id,
    label: o.name,
    description: [o.employerKind ? EMPLOYER_KIND_LABELS[o.employerKind] : "Employer", o.city, o.countryCode].filter(Boolean).join(" · "),
  }));
}

export type NewFlagCv = { id: string; code: string; trade: string; name: string | null; placedOrganizationId: string | null };

/** The worker a flag starts from (a check-in or help request link): name only with candidates.view. */
export async function cvForNewFlag(ctx: StaffContext, cvSubmissionId: string): Promise<NewFlagCv | null> {
  assertStaff(ctx, ADD_PERMISSIONS);
  const [row] = await db
    .select({ id: cvSubmissions.id, code: cvSubmissions.code, trade: cvSubmissions.tradeLabel, name: cvSubmissions.name, placedOrganizationId: cvSubmissions.placedOrganizationId })
    .from(cvSubmissions)
    .where(eq(cvSubmissions.id, cvSubmissionId))
    .limit(1);
  if (!row) return null;
  return { ...row, name: staffCan(ctx, "candidates.view") ? row.name : null };
}

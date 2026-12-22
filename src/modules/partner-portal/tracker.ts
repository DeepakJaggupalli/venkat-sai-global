import "server-only";

import { and, desc, eq, gte, inArray, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { candidateProfiles, jobs, partnerAssignments, partnerSubmissions, requirementRequests, users } from "@/db/schema";
import type { ApplicationStatus, PartnerSubmissionStatus } from "@/db/schema/recruitment";
import { ActionError } from "@/lib/actions";
import type { OrgContext } from "@/modules/identity/authz";
import { deriveReferralOutcome } from "@/modules/partner-trust/rules";

import { TRACKER_STAGES, type TrackerStage } from "./stages";

/**
 * Submission tracker of the Partner Portal: each candidate the member's own agency submitted, with the stage derived
 * by partner trust's deriveReferralOutcome (the same facts as the Command Centre partner trust page, scoped to
 * ctx.organization). Only what the Submissions page already shows the partner: the candidate's name, the code, the
 * job, the dates and Venkat Sai's partner feedback. Never review notes, employer feedback, money or other partners.
 */

type PartnerCtx = OrgContext<"recruitment_partner">;

/** Safety cap on one agency's rows in the window (the page pages through them). */
const MAX_ROWS = 2000;

export type TrackerStageFacts = {
  stage: TrackerStage;
  interviewed: boolean;
  /** When the candidate reached the stage, where it is known. */
  stageAt: Date | null;
};

export type TrackerRow = TrackerStageFacts & {
  submissionId: string;
  code: string;
  candidateName: string;
  assignmentId: string;
  requirementTitle: string | null;
  jobTitle: string | null;
  submittedAt: Date;
  partnerFeedback: string | null;
};

export type TrackerResult = {
  rows: TrackerRow[];
  /** Per stage, over the window and the requirement filter (the stage filter does not change them). */
  counts: Record<TrackerStage, number>;
  /** Requirements with a submission in the window, for the filter. */
  requirements: { value: string; label: string }[];
  months: number;
  since: Date;
};

function assertCanView(ctx: PartnerCtx): void {
  if (!ctx.permissions.has("partner.submissions.view")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/** An instant as an ISO string from SQL (raw expressions are not mapped by Drizzle). */
const iso = (expr: SQL) => sql<string | null>`to_char((${expr}) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;

const APP = sql`${partnerSubmissions.applicationId}`;

/** Same definitions as partner trust's referrals: interview category or later, or a completed interview. */
const INTERVIEWED_AT = iso(sql`greatest(
  (select max(h.created_at) from application_stage_history h join workflow_stages w on w.id = h.to_stage_id
    where h.application_id = ${APP} and w.category in ('interview', 'decision', 'offer', 'pre_joining', 'joined')),
  (select max(i.scheduled_start) from interviews i where i.application_id = ${APP} and i.status = 'completed')
)`);
const PLACED_ON = sql<string | null>`(select min(p.placed_on)::text from placements p where p.application_id = ${APP} and p.status <> 'cancelled')`;
const DEPARTED = sql<boolean>`exists (
  select 1 from placements p join mobilisation_records m on m.placement_id = p.id
  where p.application_id = ${APP} and p.status <> 'cancelled'
    and (m.departed_at is not null or m.status in ('departed', 'arrived', 'completed'))
)`;
const DEPARTED_AT = iso(sql`(
  select max(m.departed_at) from placements p join mobilisation_records m on m.placement_id = p.id
  where p.application_id = ${APP} and p.status <> 'cancelled'
)`);
const APPLIED_AT = iso(sql`(select a.created_at from applications a where a.id = ${APP})`);
const APPLICATION_STATUS = sql<ApplicationStatus | null>`(select a.status from applications a where a.id = ${APP})`;

function factColumns() {
  return {
    submissionId: partnerSubmissions.id,
    submissionStatus: partnerSubmissions.status,
    createdAt: partnerSubmissions.createdAt,
    reviewedAt: partnerSubmissions.reviewedAt,
    withdrawnAt: partnerSubmissions.withdrawnAt,
    applicationStatus: APPLICATION_STATUS,
    appliedAt: APPLIED_AT,
    interviewedAt: INTERVIEWED_AT,
    placedOn: PLACED_ON,
    departed: DEPARTED,
    departedAt: DEPARTED_AT,
  };
}

type FactRow = {
  submissionStatus: PartnerSubmissionStatus;
  createdAt: Date;
  reviewedAt: Date | null;
  withdrawnAt: Date | null;
  applicationStatus: ApplicationStatus | null;
  appliedAt: string | null;
  interviewedAt: string | null;
  placedOn: string | null;
  departed: boolean;
  departedAt: string | null;
};

const toDate = (value: string | null): Date | null => {
  if (!value) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
  return Number.isNaN(d.getTime()) ? null : d;
};

function stageOf(f: FactRow): TrackerStageFacts {
  const interviewed = Boolean(f.interviewedAt);
  const stage = deriveReferralOutcome({
    submissionStatus: f.submissionStatus,
    applicationStatus: f.applicationStatus,
    interviewed,
    placed: Boolean(f.placedOn),
    departed: Boolean(f.departed),
  });
  const at: Record<TrackerStage, Date | null> = {
    departed: toDate(f.departedAt),
    selected: toDate(f.placedOn),
    interviewed: toDate(f.interviewedAt),
    applied: toDate(f.appliedAt),
    // The application's closing time is not recorded on its own.
    not_selected: null,
    not_accepted: f.reviewedAt,
    withdrawn: f.withdrawnAt,
    submitted: f.createdAt,
  };
  return { stage, interviewed, stageAt: at[stage] };
}

/**
 * The agency's submissions from the last `months` months (newest first), each with its stage, optionally of one
 * stage and one requirement (assignment id). partner.submissions.view; scoped to ctx.organization.
 */
export async function listTrackerRows(ctx: PartnerCtx, filter: { months: number; stage?: TrackerStage; requirement?: string }, now: Date = new Date()): Promise<TrackerResult> {
  assertCanView(ctx);
  const months = Math.min(36, Math.max(1, Math.round(filter.months) || 12));
  const since = new Date(now);
  since.setMonth(since.getMonth() - months);

  const subJob = alias(jobs, "tracker_submission_job");
  const assignJob = alias(jobs, "tracker_assignment_job");
  const rows = await db
    .select({
      ...factColumns(),
      code: partnerSubmissions.code,
      assignmentId: partnerSubmissions.assignmentId,
      partnerFeedback: partnerSubmissions.partnerFeedback,
      candidateName: users.displayName,
      jobTitle: sql<string | null>`coalesce(${subJob.title}, ${assignJob.title})`,
      requirementTitle: sql<string | null>`coalesce(${assignJob.title}, ${requirementRequests.title})`,
    })
    .from(partnerSubmissions)
    .innerJoin(candidateProfiles, eq(candidateProfiles.id, partnerSubmissions.candidateId))
    .innerJoin(users, eq(users.id, candidateProfiles.userId))
    // The composite key keeps the assignment to the same partner as the submission.
    .innerJoin(partnerAssignments, and(eq(partnerAssignments.id, partnerSubmissions.assignmentId), eq(partnerAssignments.partnerOrganizationId, partnerSubmissions.partnerOrganizationId)))
    .leftJoin(subJob, eq(subJob.id, partnerSubmissions.jobId))
    .leftJoin(assignJob, eq(assignJob.id, partnerAssignments.jobId))
    .leftJoin(requirementRequests, eq(requirementRequests.id, partnerAssignments.requirementId))
    .where(and(eq(partnerSubmissions.partnerOrganizationId, ctx.organization.id), gte(partnerSubmissions.createdAt, since)))
    .orderBy(desc(partnerSubmissions.createdAt), desc(partnerSubmissions.id))
    .limit(MAX_ROWS);

  const all: TrackerRow[] = rows.map((r) => ({
    ...stageOf(r),
    submissionId: r.submissionId,
    code: r.code,
    candidateName: r.candidateName,
    assignmentId: r.assignmentId,
    requirementTitle: r.requirementTitle,
    jobTitle: r.jobTitle,
    submittedAt: r.createdAt,
    partnerFeedback: r.partnerFeedback,
  }));

  const requirementNames = new Map<string, string>();
  for (const r of all) if (!requirementNames.has(r.assignmentId)) requirementNames.set(r.assignmentId, r.requirementTitle || "Requirement");
  const requirements = [...requirementNames].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));

  const inRequirement = filter.requirement ? all.filter((r) => r.assignmentId === filter.requirement) : all;
  const counts = Object.fromEntries(TRACKER_STAGES.map((s) => [s, 0])) as Record<TrackerStage, number>;
  for (const r of inRequirement) counts[r.stage] += 1;
  return { rows: filter.stage ? inRequirement.filter((r) => r.stage === filter.stage) : inRequirement, counts, requirements, months, since };
}

/** The stage of some of the agency's own submissions (ids from listSubmissionsForPartner), keyed by submission id. */
export async function stagesForSubmissions(ctx: PartnerCtx, submissionIds: readonly string[]): Promise<Map<string, TrackerStageFacts>> {
  assertCanView(ctx);
  if (!submissionIds.length) return new Map();
  const rows = await db
    .select(factColumns())
    .from(partnerSubmissions)
    .where(and(eq(partnerSubmissions.partnerOrganizationId, ctx.organization.id), inArray(partnerSubmissions.id, [...submissionIds])));
  return new Map(rows.map((r) => [r.submissionId, stageOf(r)]));
}

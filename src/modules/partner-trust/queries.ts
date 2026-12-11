import "server-only";

import { and, asc, desc, eq, gte, inArray, isNull, or, sql, type SQL } from "drizzle-orm";

import { userNames } from "@/components/admin/queries";
import { db } from "@/db";
import {
  applications,
  candidateProfiles,
  jobs,
  organizations,
  partnerAssignments,
  partnerCheckEntries,
  partnerCheckIdentifiers,
  partnerConductAcceptances,
  partnerSubmissions,
  supportTickets,
  users,
} from "@/db/schema";
import { PARTNER_IDENTIFIER_KINDS } from "@/db/schema/partner-trust";
import { ActionError } from "@/lib/actions";
import type { PageQuery } from "@/lib/http";
import { staffCan, type OrgContext, type StaffContext } from "@/modules/identity/authz";
import { OPEN_TICKET_STATUSES } from "@/modules/operations/constants";
import { isFeatureEnabled } from "@/modules/settings";
import type { StaffCheckCandidate } from "@/modules/staff-check/rules";

import { PARTNER_CONDUCT } from "./conduct";
import {
  deriveReferralOutcome,
  PARTNER_REFERRAL_OUTCOMES,
  partnerCheckState,
  referralFunnel,
  REPORTER_PARTNER_MONTHS,
  toPartnerCandidates,
  type PartnerCheckCandidate,
  type PartnerCheckState,
  type PartnerReferralOutcome,
} from "./rules";
import type {
  ConductStatus,
  PartnerCheckMatch,
  PartnerComplaintRow,
  PartnerConductAcceptanceRow,
  PartnerIdentifierOwner,
  PartnerIdentifiers,
  PartnerReferrals,
  PartnerTrustDetail,
  PartnerTrustListRow,
  ReporterPartnerOption,
} from "./types";

/**
 * Reads of "Sourcing partner trust". The public matcher returns only what the page may show; the reporter's partner
 * list is scoped to the signed-in user's own candidate profile; the Command Centre reads need partners.view (or
 * partners.manage) and never return requester details or report text; the Partner Portal read is scoped to the
 * member's own organisation.
 */

const COMPLAINT_RELATED_TYPES = ["organization", "partner", "recruitment_partner"] as const;
/** Linking a money report to a partner always uses relatedType "organization" (never support_tickets.organizationId). */
export const MONEY_REPORT_RELATED_TYPE = "organization";

function assertCanView(ctx: StaffContext): void {
  if (!staffCan(ctx, ["partners.view", "partners.manage"], "any")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

function exactMatch(candidates: readonly PartnerCheckCandidate[]): SQL | undefined {
  return or(...candidates.map((c) => and(eq(partnerCheckIdentifiers.kind, c.kind), eq(partnerCheckIdentifiers.value, c.value))));
}

/** A live, verified recruitment partner (the public check confirms only these). */
const LIVE_PARTNER = and(
  eq(organizations.type, "recruitment_partner"),
  eq(organizations.status, "verified"),
  isNull(organizations.deletedAt),
  sql`(${organizations.verificationExpiresAt} is null or ${organizations.verificationExpiresAt} > now())`,
);

/**
 * The listed, verified partner an exact candidate (parseStaffCheckQuery) confirms; null in every other case, and
 * always while ops.partner_trust is off.
 */
export async function findConfirmingPartner(candidates: readonly StaffCheckCandidate[]): Promise<PartnerCheckMatch | null> {
  if (!candidates.length || !(await isFeatureEnabled("ops.partner_trust"))) return null;
  const [row] = await db
    .select({ publicName: partnerCheckEntries.publicName, publicArea: partnerCheckEntries.publicArea, kind: partnerCheckIdentifiers.kind })
    .from(partnerCheckIdentifiers)
    .innerJoin(partnerCheckEntries, eq(partnerCheckEntries.id, partnerCheckIdentifiers.entryId))
    .innerJoin(organizations, eq(organizations.id, partnerCheckEntries.organizationId))
    .where(and(exactMatch(toPartnerCandidates(candidates)), eq(partnerCheckEntries.isListed, true), LIVE_PARTNER))
    .limit(1);
  return row ?? null;
}

/**
 * The partner one of the candidates belongs to, whether or not the public check confirms it (hidden entries and
 * suspended partners included): for linking a money report and the staff-only note.
 */
export async function findPartnerIdentifierOwner(candidates: readonly StaffCheckCandidate[]): Promise<PartnerIdentifierOwner | null> {
  if (!candidates.length) return null;
  const [row] = await db
    .select({
      organizationId: organizations.id,
      organizationName: organizations.name,
      kind: partnerCheckIdentifiers.kind,
      isListed: partnerCheckEntries.isListed,
      orgType: organizations.type,
      orgStatus: organizations.status,
      orgDeletedAt: organizations.deletedAt,
      orgVerificationExpiresAt: organizations.verificationExpiresAt,
    })
    .from(partnerCheckIdentifiers)
    .innerJoin(partnerCheckEntries, eq(partnerCheckEntries.id, partnerCheckIdentifiers.entryId))
    .innerJoin(organizations, eq(organizations.id, partnerCheckEntries.organizationId))
    .where(exactMatch(toPartnerCandidates(candidates)))
    .limit(1);
  if (!row) return null;
  return { organizationId: row.organizationId, organizationName: row.organizationName, kind: row.kind, checkState: partnerCheckState(row) };
}

/**
 * Sourcing partners that submitted the signed-in user's own candidate profile in the last 24 months (name only, most
 * recent first). The candidate was told about each submission (candidate.partner_submission_notice), so naming the
 * partner here discloses nothing new.
 */
export async function listReporterPartners(user: { id: string }, now: Date = new Date()): Promise<ReporterPartnerOption[]> {
  const since = new Date(now);
  since.setMonth(since.getMonth() - REPORTER_PARTNER_MONTHS);
  return db
    .select({ organizationId: organizations.id, name: organizations.name })
    .from(partnerSubmissions)
    .innerJoin(candidateProfiles, eq(candidateProfiles.id, partnerSubmissions.candidateId))
    .innerJoin(organizations, eq(organizations.id, partnerSubmissions.partnerOrganizationId))
    .where(
      and(
        eq(candidateProfiles.userId, user.id),
        isNull(candidateProfiles.deletedAt),
        eq(organizations.type, "recruitment_partner"),
        isNull(organizations.deletedAt),
        gte(partnerSubmissions.createdAt, since),
      ),
    )
    .groupBy(organizations.id, organizations.name)
    .orderBy(desc(sql`max(${partnerSubmissions.createdAt})`), asc(organizations.name))
    .limit(10);
}

/** Money reports linked to a partner, and how many are still open (for the staff note on a new report). */
export async function countPartnerMoneyReports(organizationId: string): Promise<{ total: number; open: number }> {
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      open: sql<number>`(count(*) filter (where ${inArray(supportTickets.status, [...OPEN_TICKET_STATUSES])}))::int`,
    })
    .from(supportTickets)
    .where(and(eq(supportTickets.category, "fraud_report"), eq(supportTickets.relatedType, MONEY_REPORT_RELATED_TYPE), eq(supportTickets.relatedId, organizationId)));
  return { total: Number(row?.total ?? 0), open: Number(row?.open ?? 0) };
}

// ---------------------------------------------------------------------------
// Command Centre (partners.view)
// ---------------------------------------------------------------------------

const openStatuses = sql.join(
  OPEN_TICKET_STATUSES.map((s) => sql`${s}`),
  sql`, `,
);
const complaintTypes = sql.join(
  COMPLAINT_RELATED_TYPES.map((t) => sql`${t}`),
  sql`, `,
);

/** Placement of the submission's application that is not cancelled, with a departure on its mobilisation. */
const DEPARTED_SQL = (submission: SQL) => sql`exists (
  select 1 from placements p join mobilisation_records m on m.placement_id = p.id
  where p.application_id = ${submission} and p.status <> 'cancelled'
    and (m.departed_at is not null or m.status in ('departed', 'arrived', 'completed'))
)`;

/** Only members with this permission can accept the code of conduct (and must, before they submit). */
const SUBMIT_PERMISSION = "partner.candidates.submit";

type TrustRow = { row: PartnerTrustListRow; deletedAt: Date | null; entryId: string | null };

async function trustRows(where: SQL | undefined): Promise<TrustRow[]> {
  const rows = await db
    .select({
      organizationId: organizations.id,
      name: organizations.name,
      orgType: organizations.type,
      orgStatus: organizations.status,
      orgDeletedAt: organizations.deletedAt,
      orgVerificationExpiresAt: organizations.verificationExpiresAt,
      entryId: partnerCheckEntries.id,
      isListed: partnerCheckEntries.isListed,
      identifierCount: sql<number>`(select count(*)::int from partner_check_identifiers i where i.entry_id = ${partnerCheckEntries.id})`,
      conductAccepted: sql<number>`(
        select count(distinct a.user_id)::int from partner_conduct_acceptances a
        join organization_members m on m.user_id = a.user_id and m.organization_id = a.organization_id and m.status = 'active'
        join roles r on r.id = m.role_id and ${SUBMIT_PERMISSION} = any(r.permissions)
        where a.organization_id = ${organizations.id} and a.version = ${PARTNER_CONDUCT.version}
      )`,
      submittingMembers: sql<number>`(
        select count(*)::int from organization_members m
        join roles r on r.id = m.role_id and ${SUBMIT_PERMISSION} = any(r.permissions)
        where m.organization_id = ${organizations.id} and m.status = 'active'
      )`,
      referred: sql<number>`(select count(*)::int from partner_submissions s where s.partner_organization_id = ${organizations.id} and s.status <> 'withdrawn')`,
      departed: sql<number>`(
        select count(*)::int from partner_submissions s
        where s.partner_organization_id = ${organizations.id} and s.status <> 'withdrawn' and ${DEPARTED_SQL(sql`s.application_id`)}
      )`,
      moneyReports: sql<number>`(
        select count(*)::int from support_tickets t
        where t.category = 'fraud_report' and t.related_type = ${MONEY_REPORT_RELATED_TYPE} and t.related_id = ${organizations.id}
      )`,
      openMoneyReports: sql<number>`(
        select count(*)::int from support_tickets t
        where t.category = 'fraud_report' and t.related_type = ${MONEY_REPORT_RELATED_TYPE} and t.related_id = ${organizations.id} and t.status in (${openStatuses})
      )`,
      complaints: sql<number>`(
        select count(*)::int from support_tickets t
        where t.category <> 'fraud_report' and (t.category in ('complaint', 'grievance') or t.is_grievance)
          and t.related_type in (${complaintTypes}) and t.related_id = ${organizations.id}
      )`,
    })
    .from(organizations)
    .leftJoin(partnerCheckEntries, eq(partnerCheckEntries.organizationId, organizations.id))
    .where(and(eq(organizations.type, "recruitment_partner"), where))
    .orderBy(asc(organizations.name));
  const now = new Date();
  return rows.map((r) => ({
    deletedAt: r.orgDeletedAt,
    entryId: r.entryId,
    row: {
      organizationId: r.organizationId,
      name: r.name,
      orgStatus: r.orgStatus,
      checkState: r.entryId ? partnerCheckState({ ...r, isListed: Boolean(r.isListed) }, now) : null,
      identifierCount: Number(r.identifierCount),
      conductAccepted: Number(r.conductAccepted),
      submittingMembers: Number(r.submittingMembers),
      referred: Number(r.referred),
      departed: Number(r.departed),
      openMoneyReports: Number(r.openMoneyReports),
      moneyReports: Number(r.moneyReports),
      complaints: Number(r.complaints),
    },
  }));
}

export type PartnerTrustFilter = { state?: PartnerCheckState | "none"; openReports?: boolean };

/** Every current recruitment partner with its trust facts (partners.view), by name. */
export async function listPartnerTrustRows(ctx: StaffContext, filter: PartnerTrustFilter = {}): Promise<PartnerTrustListRow[]> {
  assertCanView(ctx);
  const rows = (await trustRows(isNull(organizations.deletedAt))).map((r) => r.row);
  return rows.filter((r) => (!filter.state || (r.checkState ?? "none") === filter.state) && (!filter.openReports || r.openMoneyReports > 0));
}

/** One recruitment partner (removed ones included, for the record) with its public check entry; null when unknown. */
export async function getPartnerTrust(ctx: StaffContext, organizationId: string): Promise<PartnerTrustDetail | null> {
  assertCanView(ctx);
  const [found] = await trustRows(eq(organizations.id, organizationId));
  if (!found) return null;
  const { entryId } = found;
  const rest = { ...found.row, deletedAt: found.deletedAt };
  if (!entryId) return { ...rest, entry: null };
  const [[entry], values] = await Promise.all([
    db.select().from(partnerCheckEntries).where(eq(partnerCheckEntries.id, entryId)).limit(1),
    db
      .select({ kind: partnerCheckIdentifiers.kind, value: partnerCheckIdentifiers.value })
      .from(partnerCheckIdentifiers)
      .where(eq(partnerCheckIdentifiers.entryId, entryId))
      .orderBy(asc(partnerCheckIdentifiers.createdAt), asc(partnerCheckIdentifiers.value)),
  ]);
  if (!entry) return { ...rest, entry: null };
  const names = await userNames([entry.createdByUserId, entry.updatedByUserId]);
  return {
    ...rest,
    entry: {
      id: entry.id,
      publicName: entry.publicName,
      publicArea: entry.publicArea,
      isListed: entry.isListed,
      identifiers: groupIdentifiers(values),
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
      createdByName: entry.createdByUserId ? (names.get(entry.createdByUserId) ?? null) : null,
      updatedByName: entry.updatedByUserId ? (names.get(entry.updatedByUserId) ?? null) : null,
    },
  };
}

function groupIdentifiers(values: { kind: (typeof PARTNER_IDENTIFIER_KINDS)[number]; value: string }[]): PartnerIdentifiers {
  const identifiers = Object.fromEntries(PARTNER_IDENTIFIER_KINDS.map((k) => [k, [] as string[]])) as PartnerIdentifiers;
  for (const v of values) identifiers[v.kind].push(v.value);
  return identifiers;
}

/**
 * Every candidate a partner referred (one row per submission, newest first) with the outcome, the funnel counts and
 * a page of rows, optionally of one outcome. Candidate names only for staff with candidates.view; the submission code
 * identifies the row otherwise. Never contact details or documents.
 */
export async function listPartnerReferrals(ctx: StaffContext, organizationId: string, filter: { outcome?: PartnerReferralOutcome }, page: PageQuery): Promise<PartnerReferrals> {
  assertCanView(ctx);
  const facts = await db
    .select({
      submissionId: partnerSubmissions.id,
      submissionStatus: partnerSubmissions.status,
      applicationStatus: applications.status,
      interviewed: sql<boolean>`(
        exists (
          select 1 from application_stage_history h join workflow_stages w on w.id = h.to_stage_id
          where h.application_id = ${partnerSubmissions.applicationId} and w.category in ('interview', 'decision', 'offer', 'pre_joining', 'joined')
        )
        or exists (select 1 from interviews i where i.application_id = ${partnerSubmissions.applicationId} and i.status = 'completed')
      )`,
      placed: sql<boolean>`exists (select 1 from placements p where p.application_id = ${partnerSubmissions.applicationId} and p.status <> 'cancelled')`,
      departed: sql<boolean>`${DEPARTED_SQL(sql`${partnerSubmissions.applicationId}`)}`,
    })
    .from(partnerSubmissions)
    .leftJoin(applications, eq(applications.id, partnerSubmissions.applicationId))
    .where(eq(partnerSubmissions.partnerOrganizationId, organizationId))
    .orderBy(desc(partnerSubmissions.createdAt), desc(partnerSubmissions.id));

  const withOutcome = facts.map((f) => {
    const normalized = { ...f, interviewed: Boolean(f.interviewed), placed: Boolean(f.placed), departed: Boolean(f.departed) };
    return { submissionId: f.submissionId, facts: normalized, outcome: deriveReferralOutcome(normalized) };
  });
  const counts = Object.fromEntries(PARTNER_REFERRAL_OUTCOMES.map((o) => [o, 0])) as Record<PartnerReferralOutcome, number>;
  for (const r of withOutcome) counts[r.outcome] += 1;
  const matching = filter.outcome ? withOutcome.filter((r) => r.outcome === filter.outcome) : withOutcome;
  const pageItems = matching.slice(page.offset, page.offset + page.pageSize);
  const outcomeById = new Map(pageItems.map((r) => [r.submissionId, r.outcome]));

  const showNames = staffCan(ctx, "candidates.view");
  const details = pageItems.length
    ? await db
        .select({
          submissionId: partnerSubmissions.id,
          code: partnerSubmissions.code,
          createdAt: partnerSubmissions.createdAt,
          candidateId: partnerSubmissions.candidateId,
          candidateName: users.displayName,
          jobTitle: jobs.title,
        })
        .from(partnerSubmissions)
        .innerJoin(candidateProfiles, eq(candidateProfiles.id, partnerSubmissions.candidateId))
        .innerJoin(users, eq(users.id, candidateProfiles.userId))
        .innerJoin(partnerAssignments, eq(partnerAssignments.id, partnerSubmissions.assignmentId))
        .leftJoin(jobs, eq(jobs.id, sql`coalesce(${partnerSubmissions.jobId}, ${partnerAssignments.jobId})`))
        .where(
          inArray(
            partnerSubmissions.id,
            pageItems.map((r) => r.submissionId),
          ),
        )
    : [];
  const byId = new Map(details.map((d) => [d.submissionId, d]));
  const rows = pageItems.flatMap((item) => {
    const d = byId.get(item.submissionId);
    if (!d) return [];
    return [
      {
        submissionId: d.submissionId,
        code: d.code,
        candidateId: showNames ? d.candidateId : null,
        candidateName: showNames ? d.candidateName : null,
        jobTitle: d.jobTitle,
        submittedAt: d.createdAt,
        outcome: outcomeById.get(d.submissionId)!,
      },
    ];
  });
  const total = matching.length;
  return {
    funnel: referralFunnel(withOutcome.map((r) => r.facts)),
    counts,
    rows,
    total,
    page: page.page,
    pageSize: page.pageSize,
    pageCount: Math.max(1, Math.ceil(total / page.pageSize)),
  };
}

/**
 * Complaints, grievances and money reports linked to a partner (relatedType organization / partner /
 * recruitment_partner), newest first. Codes, category, priority and status only: open the ticket (support.view) for
 * the rest.
 */
export async function listPartnerComplaints(ctx: StaffContext, organizationId: string): Promise<PartnerComplaintRow[]> {
  assertCanView(ctx);
  const rows = await db
    .select({
      ticketId: supportTickets.id,
      code: supportTickets.code,
      category: supportTickets.category,
      priority: supportTickets.priority,
      status: supportTickets.status,
      isGrievance: supportTickets.isGrievance,
      createdAt: supportTickets.createdAt,
    })
    .from(supportTickets)
    .where(
      and(
        inArray(supportTickets.relatedType, [...COMPLAINT_RELATED_TYPES]),
        eq(supportTickets.relatedId, organizationId),
        or(inArray(supportTickets.category, ["complaint", "grievance", "fraud_report"]), eq(supportTickets.isGrievance, true)),
      ),
    )
    .orderBy(desc(supportTickets.createdAt))
    .limit(100);
  return rows.map((r) => ({ ...r, moneyReport: r.category === "fraud_report" }));
}

/** Code of conduct acceptances of one partner's members (partners.view), newest first. */
export async function listConductAcceptances(ctx: StaffContext, organizationId: string): Promise<PartnerConductAcceptanceRow[]> {
  assertCanView(ctx);
  const rows = await db
    .select({
      id: partnerConductAcceptances.id,
      memberName: users.displayName,
      acceptedByName: partnerConductAcceptances.acceptedByName,
      version: partnerConductAcceptances.version,
      acceptedAt: partnerConductAcceptances.acceptedAt,
    })
    .from(partnerConductAcceptances)
    .leftJoin(users, eq(users.id, partnerConductAcceptances.userId))
    .where(eq(partnerConductAcceptances.organizationId, organizationId))
    .orderBy(desc(partnerConductAcceptances.acceptedAt))
    .limit(200);
  return rows.map((r) => ({ ...r, current: r.version === PARTNER_CONDUCT.version }));
}

// ---------------------------------------------------------------------------
// Partner Portal (the member's own organisation)
// ---------------------------------------------------------------------------

/**
 * The signed-in member's acceptance of the current code of conduct, and the agency's own contacts the public check
 * confirms (only while it does). Scoped to ctx.organization and ctx.user.
 */
export async function getConductStatus(ctx: OrgContext<"recruitment_partner">): Promise<ConductStatus> {
  const [[accepted], [entry]] = await Promise.all([
    db
      .select({ acceptedAt: partnerConductAcceptances.acceptedAt, acceptedByName: partnerConductAcceptances.acceptedByName })
      .from(partnerConductAcceptances)
      .where(
        and(
          eq(partnerConductAcceptances.organizationId, ctx.organization.id),
          eq(partnerConductAcceptances.userId, ctx.user.id),
          eq(partnerConductAcceptances.version, PARTNER_CONDUCT.version),
        ),
      )
      .limit(1),
    db
      .select({ id: partnerCheckEntries.id, publicName: partnerCheckEntries.publicName, publicArea: partnerCheckEntries.publicArea })
      .from(partnerCheckEntries)
      .innerJoin(organizations, eq(organizations.id, partnerCheckEntries.organizationId))
      .where(and(eq(partnerCheckEntries.organizationId, ctx.organization.id), eq(partnerCheckEntries.isListed, true), LIVE_PARTNER))
      .limit(1),
  ]);
  const values = entry
    ? await db.select({ kind: partnerCheckIdentifiers.kind, value: partnerCheckIdentifiers.value }).from(partnerCheckIdentifiers).where(eq(partnerCheckIdentifiers.entryId, entry.id)).orderBy(asc(partnerCheckIdentifiers.value))
    : [];
  return {
    version: PARTNER_CONDUCT.version,
    accepted: accepted ?? null,
    publicCheck: entry ? { publicName: entry.publicName, publicArea: entry.publicArea, identifiers: groupIdentifiers(values) } : null,
  };
}

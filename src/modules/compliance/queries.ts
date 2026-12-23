import "server-only";

import { and, asc, count, desc, eq, gte, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import {
  complianceItems,
  cvSubmissions,
  cvTravelSteps,
  emigratePermissions,
  employerPapers,
  employerShortlistItems,
  employerShortlists,
  jobs,
  mobilisationRecords,
  placements,
  requirementRequests,
  users,
} from "@/db/schema";
import type { ComplianceItemKind, ComplianceItemStatus, ComplianceRepeat, EmigratePermissionStatus } from "@/db/schema/compliance";
import { ActionError } from "@/lib/actions";
import { env } from "@/lib/env";
import { getFiles, toFileSummary, type FileSummary } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { todayInZone } from "@/modules/training/rules";

import { COMPLIANCE_VIEW, EMIGRATE_VIEW, EMIGRATE_WARNING_DAYS, LIST_LIMIT, REMIND_DAYS } from "./labels";
import { clearedSummary, dueState, permissionValidity, remindDaysFor, type ClearedSummary, type DueInfo, type PermissionValidity } from "./rules";
import type { ComplianceTab, PermissionFilter } from "./schemas";

/**
 * Reads of the compliance tracker. Company dates need settings.view; eMigrate permissions need requirements.view.
 * Workers cleared are counted from the emigration steps already recorded (never stored): CVs on the requirement's
 * employer shortlists whose medical and visa tracker says emigration granted, plus placements on the requirement's
 * jobs whose mobilisation says emigration clearance granted. Files open through the access-checked files route.
 */

function need(ctx: StaffContext, permission: typeof COMPLIANCE_VIEW): void {
  if (!staffCan(ctx, permission)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/** Today in the business time zone (env DEFAULT_TIMEZONE, India time by default). */
export function businessToday(now: Date = new Date()): string {
  return todayInZone(env().DEFAULT_TIMEZONE, now);
}

function bounded(value: unknown, range: { default: number; min: number; max: number }): number {
  const v = Number(value);
  return Number.isInteger(v) && v >= range.min && v <= range.max ? v : range.default;
}

/** Settings, Compliance: start reminding this many days before a date (unless the item sets its own). */
export async function complianceRemindDays(): Promise<number> {
  return bounded(await getSetting("compliance.remind_days").catch(() => REMIND_DAYS.default), REMIND_DAYS);
}

/** Settings, Compliance: a permission whose validity ends within this many days is "ending soon". */
export async function emigrateWarningDays(): Promise<number> {
  return bounded(await getSetting("emigrate.warning_days").catch(() => EMIGRATE_WARNING_DAYS.default), EMIGRATE_WARNING_DAYS);
}

async function fileSummaries(ids: readonly (string | null)[]): Promise<Map<string, FileSummary>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!wanted.length) return new Map();
  return new Map((await getFiles(wanted)).map((file) => [file.id, toFileSummary(file)]));
}

// ---------------------------------------------------------------------------------------------------------------------
// Company compliance calendar
// ---------------------------------------------------------------------------------------------------------------------

export type ComplianceItemView = {
  id: string;
  kind: ComplianceItemKind;
  title: string;
  reference: string | null;
  authority: string | null;
  dueOn: string;
  remindDaysBefore: number | null;
  /** The reminder window in use (the item's own days or the setting). */
  remindDays: number;
  repeat: ComplianceRepeat;
  status: ComplianceItemStatus;
  doneOn: string | null;
  doneByName: string | null;
  amountMinor: number | null;
  currency: string | null;
  officialUrl: string | null;
  ownerUserId: string | null;
  ownerName: string | null;
  notes: string | null;
  file: FileSummary | null;
  /** Open items only. */
  due: DueInfo | null;
};

export type ComplianceList = { items: ComplianceItemView[]; counts: Record<ComplianceTab, number>; remindDays: number; today: string; truncated: boolean };

const owner = alias(users, "compliance_owner");
const doneBy = alias(users, "compliance_done_by");

function tabWhere(tab: ComplianceTab, today: string) {
  const live = isNull(complianceItems.deletedAt);
  if (tab === "done") return and(live, ne(complianceItems.status, "open"));
  return and(live, eq(complianceItems.status, "open"), tab === "overdue" ? lt(complianceItems.dueOn, today) : gte(complianceItems.dueOn, today));
}

/** One tab of /admin/compliance: upcoming (soonest first), overdue (oldest first) or done and not needed (latest first). */
export async function listComplianceItems(ctx: StaffContext, tab: ComplianceTab): Promise<ComplianceList> {
  need(ctx, COMPLIANCE_VIEW);
  const today = businessToday();
  const order = tab === "done" ? [desc(sql`coalesce(${complianceItems.doneOn}, ${complianceItems.dueOn})`), desc(complianceItems.updatedAt)] : [asc(complianceItems.dueOn), asc(complianceItems.createdAt)];
  const [rows, countRows, remindDays] = await Promise.all([
    db
      .select({ item: complianceItems, ownerName: owner.displayName, doneByName: doneBy.displayName })
      .from(complianceItems)
      .leftJoin(owner, eq(owner.id, complianceItems.ownerUserId))
      .leftJoin(doneBy, eq(doneBy.id, complianceItems.doneByUserId))
      .where(tabWhere(tab, today))
      .orderBy(...order, asc(complianceItems.id))
      .limit(LIST_LIMIT + 1),
    db
      .select({
        upcoming: sql<number>`count(*) filter (where ${complianceItems.status} = 'open' and ${complianceItems.dueOn} >= ${today})`.mapWith(Number),
        overdue: sql<number>`count(*) filter (where ${complianceItems.status} = 'open' and ${complianceItems.dueOn} < ${today})`.mapWith(Number),
        done: sql<number>`count(*) filter (where ${complianceItems.status} <> 'open')`.mapWith(Number),
      })
      .from(complianceItems)
      .where(isNull(complianceItems.deletedAt)),
    complianceRemindDays(),
  ]);
  const shown = rows.slice(0, LIST_LIMIT);
  const files = await fileSummaries(shown.map((r) => r.item.fileId));
  const items = shown.map(({ item, ownerName, doneByName }): ComplianceItemView => {
    const days = remindDaysFor(item, remindDays);
    return {
      id: item.id,
      kind: item.kind,
      title: item.title,
      reference: item.reference,
      authority: item.authority,
      dueOn: item.dueOn,
      remindDaysBefore: item.remindDaysBefore,
      remindDays: days,
      repeat: item.repeat,
      status: item.status,
      doneOn: item.doneOn,
      doneByName,
      amountMinor: item.amountMinor,
      currency: item.currency,
      officialUrl: item.officialUrl,
      ownerUserId: item.ownerUserId,
      ownerName,
      notes: item.notes,
      file: item.fileId ? (files.get(item.fileId) ?? null) : null,
      due: item.status === "open" ? dueState(item.dueOn, today, days) : null,
    };
  });
  const c = countRows[0] ?? { upcoming: 0, overdue: 0, done: 0 };
  return { items, counts: { upcoming: c.upcoming, overdue: c.overdue, done: c.done }, remindDays, today, truncated: rows.length > LIST_LIMIT };
}

// ---------------------------------------------------------------------------------------------------------------------
// eMigrate permissions
// ---------------------------------------------------------------------------------------------------------------------

/** Workers cleared per requirement (both sources added; a person is counted once per source record). */
export async function clearedCounts(requirementIds: readonly string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!requirementIds.length) return out;
  const ids = [...requirementIds];
  const [cvRows, placementRows] = await Promise.all([
    db
      .select({ requirementId: employerShortlists.requirementId, n: sql<number>`count(distinct ${cvSubmissions.id})`.mapWith(Number) })
      .from(employerShortlistItems)
      .innerJoin(employerShortlists, eq(employerShortlists.id, employerShortlistItems.shortlistId))
      .innerJoin(cvSubmissions, and(eq(cvSubmissions.id, employerShortlistItems.cvSubmissionId), isNull(cvSubmissions.mergedIntoId)))
      .innerJoin(cvTravelSteps, and(eq(cvTravelSteps.cvSubmissionId, cvSubmissions.id), eq(cvTravelSteps.emigrationStatus, "granted")))
      .where(inArray(employerShortlists.requirementId, ids))
      .groupBy(employerShortlists.requirementId),
    db
      .select({ requirementId: jobs.requirementId, n: count(placements.id) })
      .from(placements)
      .innerJoin(jobs, eq(jobs.id, placements.jobId))
      .innerJoin(mobilisationRecords, and(eq(mobilisationRecords.placementId, placements.id), eq(mobilisationRecords.emigrationClearanceStatus, "granted")))
      .where(and(inArray(jobs.requirementId, ids), ne(placements.status, "cancelled")))
      .groupBy(jobs.requirementId),
  ]);
  for (const r of [...cvRows, ...placementRows]) if (r.requirementId) out.set(r.requirementId, (out.get(r.requirementId) ?? 0) + Number(r.n));
  return out;
}

export type EmigratePermissionView = {
  id: string;
  requirementId: string;
  demandReference: string;
  permissionNumber: string | null;
  status: EmigratePermissionStatus;
  appliedOn: string | null;
  approvedOn: string | null;
  validUntil: string | null;
  approvedWorkers: number | null;
  employerPaperId: string | null;
  /** The linked demand letter's own name ("Demand letter" plus its reference), when it is still there. */
  paperLabel: string | null;
  notes: string | null;
  file: FileSummary | null;
  validity: { state: PermissionValidity; daysLeft: number | null };
};

export type RequirementEmigratePanel = {
  permissions: EmigratePermissionView[];
  cleared: ClearedSummary;
  /** Demand letters of this requirement in Employer papers (for the link picker). */
  paperOptions: { value: string; label: string }[];
  warningDays: number;
};

const paperLabel = (title: string | null, ref: string | null) => ["Demand letter", title, ref ? `ref ${ref}` : null].filter(Boolean).join(", ");

async function loadPermissions(where: ReturnType<typeof and>, limit: number) {
  return db
    .select({
      p: emigratePermissions,
      paperTitle: employerPapers.title,
      paperRef: employerPapers.referenceNumber,
      requirementCode: requirementRequests.code,
      requirementTitle: requirementRequests.title,
    })
    .from(emigratePermissions)
    .innerJoin(requirementRequests, eq(requirementRequests.id, emigratePermissions.requirementId))
    .leftJoin(employerPapers, eq(employerPapers.id, emigratePermissions.employerPaperId))
    .where(where)
    .orderBy(sql`${emigratePermissions.validUntil} asc nulls last`, desc(emigratePermissions.createdAt), asc(emigratePermissions.id))
    .limit(limit);
}

type PermissionRow = Awaited<ReturnType<typeof loadPermissions>>[number];

function toView(row: PermissionRow, files: Map<string, FileSummary>, today: string, warningDays: number): EmigratePermissionView {
  const { p } = row;
  return {
    id: p.id,
    requirementId: p.requirementId,
    demandReference: p.demandReference,
    permissionNumber: p.permissionNumber,
    status: p.status,
    appliedOn: p.appliedOn,
    approvedOn: p.approvedOn,
    validUntil: p.validUntil,
    approvedWorkers: p.approvedWorkers,
    employerPaperId: p.employerPaperId,
    paperLabel: p.employerPaperId ? paperLabel(row.paperTitle, row.paperRef) : null,
    notes: p.notes,
    file: p.fileId ? (files.get(p.fileId) ?? null) : null,
    validity: permissionValidity(p, today, warningDays),
  };
}

/** The card on /admin/requirements/[id]. */
export async function getRequirementEmigratePanel(ctx: StaffContext, requirementId: string): Promise<RequirementEmigratePanel> {
  need(ctx, EMIGRATE_VIEW);
  const today = businessToday();
  const [rows, cleared, papers, warningDays] = await Promise.all([
    loadPermissions(and(eq(emigratePermissions.requirementId, requirementId), isNull(emigratePermissions.deletedAt)), LIST_LIMIT),
    clearedCounts([requirementId]),
    db
      .select({ id: employerPapers.id, title: employerPapers.title, ref: employerPapers.referenceNumber })
      .from(employerPapers)
      .where(and(eq(employerPapers.requirementId, requirementId), eq(employerPapers.kind, "demand_letter")))
      .orderBy(asc(employerPapers.createdAt)),
    emigrateWarningDays(),
  ]);
  const files = await fileSummaries(rows.map((r) => r.p.fileId));
  const permissions = rows.map((r) => toView(r, files, today, warningDays));
  return {
    permissions,
    cleared: clearedSummary(cleared.get(requirementId) ?? 0, permissions),
    paperOptions: papers.map((p) => ({ value: p.id, label: paperLabel(p.title, p.ref) })),
    warningDays,
  };
}

export type EmigrateListRow = EmigratePermissionView & { requirementCode: string; requirementTitle: string; cleared: ClearedSummary };

export type EmigrateList = { rows: EmigrateListRow[]; counts: Record<PermissionFilter, number>; warningDays: number; truncated: boolean };

const FILTER_STATES: Record<Exclude<PermissionFilter, "all">, readonly PermissionValidity[]> = {
  active: ["waiting", "valid", "ending_soon", "no_date"],
  ending_soon: ["ending_soon"],
  expired: ["expired"],
  closed: ["closed"],
};

const MAX_SCANNED = 2000;

/** /admin/emigrate-permissions: every recorded permission with its validity and the requirement's cleared count. */
export async function listEmigratePermissions(ctx: StaffContext, filter: PermissionFilter): Promise<EmigrateList> {
  need(ctx, EMIGRATE_VIEW);
  const today = businessToday();
  const [rows, warningDays] = await Promise.all([loadPermissions(isNull(emigratePermissions.deletedAt), MAX_SCANNED + 1), emigrateWarningDays()]);
  const scanned = rows.slice(0, MAX_SCANNED);
  const views = scanned.map((r) => ({ row: r, view: toView(r, new Map(), today, warningDays) }));
  const counts = { active: 0, ending_soon: 0, expired: 0, closed: 0, all: views.length } satisfies Record<PermissionFilter, number>;
  for (const { view } of views) for (const key of Object.keys(FILTER_STATES) as (keyof typeof FILTER_STATES)[]) if (FILTER_STATES[key].includes(view.validity.state)) counts[key] += 1;
  const picked = views.filter(({ view }) => filter === "all" || FILTER_STATES[filter].includes(view.validity.state));
  const shown = picked.slice(0, LIST_LIMIT);
  const requirementIds = [...new Set(shown.map(({ view }) => view.requirementId))];
  const [cleared, files] = await Promise.all([clearedCounts(requirementIds), fileSummaries(shown.map(({ row }) => row.p.fileId))]);
  const byRequirement = new Map<string, EmigratePermissionView[]>();
  for (const { view } of views) byRequirement.set(view.requirementId, [...(byRequirement.get(view.requirementId) ?? []), view]);
  return {
    rows: shown.map(({ row, view }) => ({
      ...view,
      file: row.p.fileId ? (files.get(row.p.fileId) ?? null) : null,
      requirementCode: row.requirementCode,
      requirementTitle: row.requirementTitle,
      cleared: clearedSummary(cleared.get(view.requirementId) ?? 0, byRequirement.get(view.requirementId) ?? [view]),
    })),
    counts,
    warningDays,
    truncated: rows.length > MAX_SCANNED || picked.length > LIST_LIMIT,
  };
}

import "server-only";

import { and, asc, count, desc, eq, inArray, ne, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { campusDriveLinks, campusDriveRequests, campusDrives, campusDriveSignups, organizations, users, type CampusDriveRequestStatus, type CampusDriveSignupStatus } from "@/db/schema";
import { maskPhone } from "@/lib/format";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { staffCan, type OrgContext, type StaffContext } from "@/modules/identity/authz";
import { forbiddenError } from "@/modules/organizations/errors";
import { isFeatureEnabled } from "@/modules/settings";
import { listCampusDrives, type CampusDriveRow } from "@/modules/training/campus";
import { todayInZone } from "@/modules/training/rules";

import { readSignupToken, signupLinkEnds } from "./link";
import { signupClosedReason, takenPlaces } from "./service";

/** Reads of the campus drive manager. Every reader checks the caller; institutions never get phone numbers. */

function assertStaffView(staff: StaffContext): void {
  if (!staffCan(staff, ["training.view", "training.manage"], "any")) throw forbiddenError();
}

export type RequestListItem = typeof campusDriveRequests.$inferSelect & { institutionName: string; driveTitle: string | null };

export async function listRequestsForStaff(staff: StaffContext, filters: { status?: CampusDriveRequestStatus }, page: PageQuery): Promise<Paginated<RequestListItem>> {
  assertStaffView(staff);
  const where: SQL | undefined = filters.status ? eq(campusDriveRequests.status, filters.status) : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({ r: campusDriveRequests, institutionName: organizations.name, driveTitle: campusDrives.title })
      .from(campusDriveRequests)
      .innerJoin(organizations, eq(organizations.id, campusDriveRequests.organizationId))
      .leftJoin(campusDrives, eq(campusDrives.id, campusDriveRequests.driveId))
      .where(where)
      .orderBy(desc(campusDriveRequests.createdAt))
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ value: count() }).from(campusDriveRequests).where(where),
  ]);
  return paginated(
    rows.map((r) => ({ ...r.r, institutionName: r.institutionName, driveTitle: r.driveTitle })),
    total[0]?.value ?? 0,
    page,
  );
}

export async function countWaitingRequests(staff: StaffContext): Promise<number> {
  assertStaffView(staff);
  const [row] = await db.select({ value: count() }).from(campusDriveRequests).where(eq(campusDriveRequests.status, "requested"));
  return Number(row?.value ?? 0);
}

export type RequestDetail = RequestListItem & { requestedByName: string | null; decidedByName: string | null; institutionDeleted: boolean };

export async function getRequestForStaff(staff: StaffContext, id: string): Promise<RequestDetail | null> {
  assertStaffView(staff);
  const [row] = await db
    .select({ r: campusDriveRequests, institutionName: organizations.name, institutionDeletedAt: organizations.deletedAt, driveTitle: campusDrives.title })
    .from(campusDriveRequests)
    .innerJoin(organizations, eq(organizations.id, campusDriveRequests.organizationId))
    .leftJoin(campusDrives, eq(campusDrives.id, campusDriveRequests.driveId))
    .where(eq(campusDriveRequests.id, id))
    .limit(1);
  if (!row) return null;
  const ids = [row.r.requestedByUserId, row.r.decidedByUserId].filter((v): v is string => Boolean(v));
  const names = ids.length ? await db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, ids)) : [];
  const nameOf = (userId: string | null) => names.find((n) => n.id === userId)?.name ?? null;
  return {
    ...row.r,
    institutionName: row.institutionName,
    driveTitle: row.driveTitle,
    institutionDeleted: Boolean(row.institutionDeletedAt),
    requestedByName: nameOf(row.r.requestedByUserId),
    decidedByName: nameOf(row.r.decidedByUserId),
  };
}

/** Sign-ups per drive that still hold a place (not withdrawn). */
async function signupCounts(driveIds: string[]): Promise<Map<string, number>> {
  if (!driveIds.length) return new Map();
  const rows = await db
    .select({ driveId: campusDriveSignups.driveId, value: count() })
    .from(campusDriveSignups)
    .where(and(inArray(campusDriveSignups.driveId, driveIds), ne(campusDriveSignups.status, "withdrawn")))
    .groupBy(campusDriveSignups.driveId);
  return new Map(rows.map((r) => [r.driveId, Number(r.value)]));
}

export type DriveListItem = CampusDriveRow & { registrationCount: number; signupCount: number; institutionName: string | null };

/** Every campus drive (the training module's list) with the link sign-up count and the institution name. */
export async function listDrivesForStaff(staff: StaffContext, page: PageQuery): Promise<Paginated<DriveListItem>> {
  const result = await listCampusDrives(staff, {}, page);
  const ids = result.items.map((d) => d.id);
  const orgIds = [...new Set(result.items.map((d) => d.organizationId).filter((v): v is string => Boolean(v)))];
  const [counts, orgs] = await Promise.all([
    signupCounts(ids),
    orgIds.length ? db.select({ id: organizations.id, name: organizations.name }).from(organizations).where(inArray(organizations.id, orgIds)) : Promise.resolve([]),
  ]);
  return {
    ...result,
    items: result.items.map((d) => ({ ...d, signupCount: counts.get(d.id) ?? 0, institutionName: orgs.find((o) => o.id === d.organizationId)?.name ?? null })),
  };
}

export type SignupItem = Pick<
  typeof campusDriveSignups.$inferSelect,
  "id" | "fullName" | "tradeLabel" | "course" | "status" | "resultNote" | "shareResultWithInstitution" | "cvSubmissionId" | "createdAt" | "locale"
> & { phoneMasked: string };

export type DriveAdminDetail = {
  drive: CampusDriveRow;
  institutionName: string | null;
  link: typeof campusDriveLinks.$inferSelect | null;
  /** The link works now (made, not stopped, not past its end). */
  linkLive: boolean;
  linkEndsAt: Date | null;
  signups: SignupItem[];
  placesTaken: number;
  requestId: string | null;
};

export async function getDriveForStaff(staff: StaffContext, driveId: string, now: Date = new Date()): Promise<DriveAdminDetail | null> {
  assertStaffView(staff);
  const [row] = await db
    .select({ drive: campusDrives, institutionName: organizations.name, link: campusDriveLinks })
    .from(campusDrives)
    .leftJoin(organizations, eq(organizations.id, campusDrives.organizationId))
    .leftJoin(campusDriveLinks, eq(campusDriveLinks.driveId, campusDrives.id))
    .where(eq(campusDrives.id, driveId))
    .limit(1);
  if (!row) return null;
  const [signups, placesTaken, request] = await Promise.all([
    db.select().from(campusDriveSignups).where(eq(campusDriveSignups.driveId, driveId)).orderBy(asc(campusDriveSignups.fullName)),
    takenPlaces(db, driveId),
    db.select({ id: campusDriveRequests.id }).from(campusDriveRequests).where(eq(campusDriveRequests.driveId, driveId)).limit(1),
  ]);
  const linkEndsAt = row.link?.linkIssuedAt ? signupLinkEnds(row.link.linkIssuedAt) : null;
  return {
    drive: row.drive,
    institutionName: row.institutionName,
    link: row.link,
    linkLive: Boolean(linkEndsAt && linkEndsAt.getTime() > now.getTime()),
    linkEndsAt,
    placesTaken,
    requestId: request[0]?.id ?? null,
    signups: signups.map((s) => ({
      id: s.id,
      fullName: s.fullName,
      tradeLabel: s.tradeLabel,
      course: s.course,
      status: s.status,
      resultNote: s.resultNote,
      shareResultWithInstitution: s.shareResultWithInstitution,
      cvSubmissionId: s.cvSubmissionId,
      createdAt: s.createdAt,
      locale: s.locale,
      phoneMasked: maskPhone(s.phone),
    })),
  };
}

/** Printable sign-in sheet: names, trade and course of the students still signed up (no phone numbers). */
export async function getSignInSheet(staff: StaffContext, driveId: string): Promise<{ drive: CampusDriveRow; institutionName: string | null; rows: { id: string; fullName: string; tradeLabel: string; course: string | null }[] } | null> {
  assertStaffView(staff);
  const [row] = await db.select({ drive: campusDrives, institutionName: organizations.name }).from(campusDrives).leftJoin(organizations, eq(organizations.id, campusDrives.organizationId)).where(eq(campusDrives.id, driveId)).limit(1);
  if (!row) return null;
  const rows = await db
    .select({ id: campusDriveSignups.id, fullName: campusDriveSignups.fullName, tradeLabel: campusDriveSignups.tradeLabel, course: campusDriveSignups.course })
    .from(campusDriveSignups)
    .where(and(eq(campusDriveSignups.driveId, driveId), ne(campusDriveSignups.status, "withdrawn")))
    .orderBy(asc(campusDriveSignups.fullName));
  return { drive: row.drive, institutionName: row.institutionName, rows };
}

// ---------------------------------------------------------------------------
// Institution
// ---------------------------------------------------------------------------

function assertInstitution(ctx: OrgContext): void {
  if (ctx.orgType !== "institution" || !ctx.permissions.has("institution.placements.manage")) throw forbiddenError();
}

export type InstitutionRequestItem = typeof campusDriveRequests.$inferSelect & { driveTitle: string | null; driveDate: string | null };

export async function listInstitutionRequests(ctx: OrgContext, page: PageQuery): Promise<Paginated<InstitutionRequestItem>> {
  assertInstitution(ctx);
  const where = eq(campusDriveRequests.organizationId, ctx.organization.id);
  const [rows, total] = await Promise.all([
    db
      .select({ r: campusDriveRequests, driveTitle: campusDrives.title, driveDate: campusDrives.driveDate })
      .from(campusDriveRequests)
      .leftJoin(campusDrives, and(eq(campusDrives.id, campusDriveRequests.driveId), eq(campusDrives.organizationId, ctx.organization.id)))
      .where(where)
      .orderBy(desc(campusDriveRequests.createdAt))
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ value: count() }).from(campusDriveRequests).where(where),
  ]);
  return paginated(
    rows.map((r) => ({ ...r.r, driveTitle: r.driveTitle, driveDate: r.driveDate })),
    total[0]?.value ?? 0,
    page,
  );
}

export type InstitutionResultRow = { id: string; fullName: string; tradeLabel: string; course: string | null; status: CampusDriveSignupStatus; resultNote: string | null };

/**
 * What the institution sees of the link sign-ups of its own drive: the count always; names, trade, course and result
 * only of students who agreed, while staff share the results and ops.campus_drive_results is on. Never phone numbers.
 */
export async function getInstitutionDriveSignups(ctx: OrgContext, driveId: string): Promise<{ count: number; sharedAt: Date | null; results: InstitutionResultRow[] | null } | null> {
  assertInstitution(ctx);
  const [row] = await db
    .select({ id: campusDrives.id, link: campusDriveLinks })
    .from(campusDrives)
    .leftJoin(campusDriveLinks, eq(campusDriveLinks.driveId, campusDrives.id))
    .where(and(eq(campusDrives.id, driveId), eq(campusDrives.organizationId, ctx.organization.id)))
    .limit(1);
  if (!row) return null;
  const counted = await db
    .select({ value: count() })
    .from(campusDriveSignups)
    .where(and(eq(campusDriveSignups.driveId, driveId), ne(campusDriveSignups.status, "withdrawn")));
  const sharedAt = row.link?.resultsSharedAt ?? null;
  const showResults = Boolean(sharedAt) && (await isFeatureEnabled("ops.campus_drive_results"));
  const results = showResults
    ? await db
        .select({
          id: campusDriveSignups.id,
          fullName: campusDriveSignups.fullName,
          tradeLabel: campusDriveSignups.tradeLabel,
          course: campusDriveSignups.course,
          status: campusDriveSignups.status,
          resultNote: campusDriveSignups.resultNote,
        })
        .from(campusDriveSignups)
        .where(and(eq(campusDriveSignups.driveId, driveId), eq(campusDriveSignups.shareResultWithInstitution, true), ne(campusDriveSignups.status, "withdrawn")))
        .orderBy(asc(campusDriveSignups.fullName))
    : null;
  return { count: Number(counted[0]?.value ?? 0), sharedAt: showResults ? sharedAt : null, results };
}

// ---------------------------------------------------------------------------
// Public sign-up page
// ---------------------------------------------------------------------------

export type SignupPageDrive = Pick<CampusDriveRow, "id" | "title" | "description" | "driveDate" | "driveEndDate" | "registrationDeadline" | "venue" | "city" | "eligibility" | "employerName" | "mode"> & {
  institutionName: string | null;
};

/** The drive of a sign-up link, or why it cannot take sign-ups ("invalid" for forged, old or stopped links). */
export async function getSignupPage(token: string, now: Date = new Date()): Promise<{ state: "open"; drive: SignupPageDrive } | { state: "invalid" | "closed" | "full" }> {
  const claims = readSignupToken(token, now);
  if (!claims) return { state: "invalid" };
  const [row] = await db
    .select({ drive: campusDrives, link: campusDriveLinks, institutionName: organizations.name, institutionDeletedAt: organizations.deletedAt })
    .from(campusDrives)
    .innerJoin(campusDriveLinks, eq(campusDriveLinks.driveId, campusDrives.id))
    .leftJoin(organizations, eq(organizations.id, campusDrives.organizationId))
    .where(eq(campusDrives.id, claims.driveId))
    .limit(1);
  if (!row || !row.link.linkIssuedAt || row.link.linkVersion !== claims.version || row.institutionDeletedAt) return { state: "invalid" };
  if (signupClosedReason(row.drive, row.link, todayInZone("Asia/Kolkata", now))) return { state: "closed" };
  if (row.drive.capacity !== null && (await takenPlaces(db, row.drive.id)) >= row.drive.capacity) return { state: "full" };
  const d = row.drive;
  return {
    state: "open",
    drive: {
      id: d.id,
      title: d.title,
      description: d.description,
      driveDate: d.driveDate,
      driveEndDate: d.driveEndDate,
      registrationDeadline: d.registrationDeadline,
      venue: d.venue,
      city: d.city,
      eligibility: d.eligibility,
      employerName: d.employerName,
      mode: d.mode,
      institutionName: row.institutionName,
    },
  };
}

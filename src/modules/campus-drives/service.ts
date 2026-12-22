import "server-only";

import { and, count, desc, eq, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import {
  campusDriveLinks,
  campusDriveRegistrations,
  campusDriveRequests,
  campusDrives,
  campusDriveSignups,
  cvSubmissions,
  cvSubmissionStageEvents,
  jobCategories,
  organizations,
} from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { nextCode } from "@/lib/codes";
import { formatDate } from "@/lib/format";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logDataAccess, logSecurityEvent } from "@/modules/audit";
import { staffCan, type OrgContext, type StaffContext } from "@/modules/identity/authz";
import { notifyOrganization, notifyStaff } from "@/modules/notifications";
import { getSetting } from "@/modules/settings";
import { assertFeature } from "@/modules/settings/feature-gate";
import { createCampusDriveForInstitution, type CampusDriveRow } from "@/modules/training/campus";
import { todayInZone } from "@/modules/training/rules";
import type { CampusDriveInput } from "@/modules/training/schemas";

import { campusRequestAdminHref, INSTITUTION_REQUESTS_PATH, institutionDriveHref } from "./labels";
import { readSignupToken, signupLink } from "./link";
import type { DriveRequestInput, DriveSignupInput, SignupStatusInput } from "./schemas";
import type { SignupResult } from "./types";

/**
 * Campus drive manager: institutions ask for a drive, staff schedule it (a campus_drives row of the training module) or
 * decline it, students sign up by a signed link without an account, staff record results and share them with the
 * institution (only for students who agreed). Never names or phone numbers in alerts, audit metadata or logs.
 */

type RequestRow = typeof campusDriveRequests.$inferSelect;
type SignupRow = typeof campusDriveSignups.$inferSelect;
type LinkRow = typeof campusDriveLinks.$inferSelect;

const DAY_MS = 24 * 60 * 60 * 1000;
const INSTITUTION_PERMISSION = "institution.placements.manage";

export function addDays(isoDay: string, days: number): string {
  return new Date(Date.parse(`${isoDay}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function assertStaff(staff: StaffContext, permission: "training.view" | "training.manage" | "candidates.manage" | "candidates.view_contact"): void {
  if (!staffCan(staff, permission)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

function assertInstitution(ctx: OrgContext): void {
  if (ctx.orgType !== "institution" || !ctx.permissions.has(INSTITUTION_PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

async function enforceLimits(limits: { key: string; limit: number; windowSeconds: number }[], message: string): Promise<void> {
  for (const l of limits) {
    const result = await rateLimit(l.key, l.limit, l.windowSeconds);
    if (!result.allowed) throw new ActionError(message, { code: "rate_limited" });
  }
}

// ---------------------------------------------------------------------------
// Institution: requests
// ---------------------------------------------------------------------------

/** The earliest preferred date an institution may ask for (India date + campus_drives.request_lead_days). */
export async function earliestRequestDate(now: Date = new Date()): Promise<string> {
  const lead = Math.min(60, Math.max(0, await getSetting("campus_drives.request_lead_days")));
  return addDays(todayInZone("Asia/Kolkata", now), lead);
}

export async function createDriveRequest(ctx: OrgContext, input: DriveRequestInput, now: Date = new Date()): Promise<RequestRow> {
  assertInstitution(ctx);
  if (ctx.organization.deletedAt || ctx.organization.status === "suspended") throw new ActionError("A suspended institution cannot request drives.", { code: "invalid_state" });
  const earliest = await earliestRequestDate(now);
  if (input.preferredFrom && input.preferredFrom < earliest) {
    throw new ActionError("Choose a later first date.", { code: "validation", fieldErrors: { preferredFrom: [`Choose ${formatDate(earliest, { timeZone: "UTC" })} or later so the office can plan`] } });
  }
  if (input.preferredTo && input.preferredTo < earliest) {
    throw new ActionError("Choose a later last date.", { code: "validation", fieldErrors: { preferredTo: [`Choose ${formatDate(earliest, { timeZone: "UTC" })} or later so the office can plan`] } });
  }
  await enforceLimits([{ key: `campus-request:org:${ctx.organization.id}`, limit: 10, windowSeconds: 24 * 60 * 60 }], "You sent several requests today. Please wait, or contact the office.");
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(campusDriveRequests)
      .values({
        organizationId: ctx.organization.id,
        requestedByUserId: ctx.user.id,
        trades: input.trades,
        studentsExpected: input.studentsExpected,
        preferredFrom: input.preferredFrom ?? null,
        preferredTo: input.preferredTo ?? null,
        venue: input.venue ?? null,
        notes: input.notes ?? null,
      })
      .returning();
    await audit({
      action: "campus_drive_request.created",
      entityType: "campus_drive_request",
      entityId: row!.id,
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      actorType: "user",
      metadata: { studentsExpected: input.studentsExpected },
      tx,
    });
    await notifyStaff(
      {
        event: "campus_drive.requested",
        permission: "training.manage",
        data: { institution: ctx.organization.name, trades: input.trades, students: input.studentsExpected },
        link: campusRequestAdminHref(row!.id),
        channels: ["in_app"],
        dedupeKey: `campus-drive-requested:${row!.id}`,
      },
      { tx },
    );
    return row!;
  });
}

export async function withdrawDriveRequest(ctx: OrgContext, id: string): Promise<void> {
  assertInstitution(ctx);
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(campusDriveRequests)
      .where(and(eq(campusDriveRequests.id, id), eq(campusDriveRequests.organizationId, ctx.organization.id)))
      .limit(1)
      .for("update");
    if (!row) throw new ActionError("Request not found.", { code: "not_found" });
    if (row.status === "withdrawn") return;
    if (row.status !== "requested") throw new ActionError("Only a request still waiting for the office can be withdrawn.", { code: "invalid_state" });
    await tx.update(campusDriveRequests).set({ status: "withdrawn" }).where(eq(campusDriveRequests.id, row.id));
    await audit({ action: "campus_drive_request.withdrawn", entityType: "campus_drive_request", entityId: row.id, organizationId: row.organizationId, actorUserId: ctx.user.id, actorType: "user", tx });
  });
}

// ---------------------------------------------------------------------------
// Staff: decide requests
// ---------------------------------------------------------------------------

async function lockOpenRequest(tx: DbOrTx, id: string): Promise<RequestRow> {
  const [row] = await tx.select().from(campusDriveRequests).where(eq(campusDriveRequests.id, id)).limit(1).for("update");
  if (!row) throw new ActionError("Request not found.", { code: "not_found" });
  if (row.status !== "requested") throw new ActionError("This request was already decided or withdrawn.", { code: "invalid_state" });
  return row;
}

/** Plan the drive for a request (owned by the institution, status planned) and tell the institution. */
export async function scheduleDriveRequest(staff: StaffContext, requestId: string, input: CampusDriveInput): Promise<CampusDriveRow> {
  assertStaff(staff, "training.manage");
  return db.transaction(async (tx) => {
    const request = await lockOpenRequest(tx, requestId);
    const drive = await createCampusDriveForInstitution(staff, request.organizationId, input, { tx, requestId: request.id });
    const now = new Date();
    await tx.update(campusDriveRequests).set({ status: "scheduled", driveId: drive.id, decidedByUserId: staff.user.id, decidedAt: now }).where(eq(campusDriveRequests.id, request.id));
    await tx.insert(campusDriveLinks).values({ driveId: drive.id }).onConflictDoNothing();
    await audit({
      action: "campus_drive_request.scheduled",
      entityType: "campus_drive_request",
      entityId: request.id,
      organizationId: request.organizationId,
      actorUserId: staff.user.id,
      actorType: "staff",
      metadata: { driveId: drive.id, code: drive.code },
      tx,
    });
    await notifyOrganization(
      {
        event: "campus_drive.request_decided",
        organizationId: request.organizationId,
        permission: INSTITUTION_PERMISSION,
        data: { scheduled: true, decision: "scheduled", trades: request.trades, driveTitle: drive.title, driveDate: drive.driveDate ? formatDate(drive.driveDate, { timeZone: "UTC" }) : "" },
        link: institutionDriveHref(drive.id),
        dedupeKey: `campus-drive-decided:${request.id}`,
      },
      { tx },
    );
    return drive;
  });
}

export async function declineDriveRequest(staff: StaffContext, id: string, reason: string): Promise<void> {
  assertStaff(staff, "training.manage");
  await db.transaction(async (tx) => {
    const request = await lockOpenRequest(tx, id);
    await tx.update(campusDriveRequests).set({ status: "declined", declineReason: reason, decidedByUserId: staff.user.id, decidedAt: new Date() }).where(eq(campusDriveRequests.id, request.id));
    await audit({ action: "campus_drive_request.declined", entityType: "campus_drive_request", entityId: request.id, organizationId: request.organizationId, actorUserId: staff.user.id, actorType: "staff", tx });
    await notifyOrganization(
      {
        event: "campus_drive.request_decided",
        organizationId: request.organizationId,
        permission: INSTITUTION_PERMISSION,
        data: { declined: true, decision: "declined", trades: request.trades, reason },
        link: INSTITUTION_REQUESTS_PATH,
        dedupeKey: `campus-drive-decided:${request.id}`,
      },
      { tx },
    );
  });
}

// ---------------------------------------------------------------------------
// Staff: sign-up link
// ---------------------------------------------------------------------------

async function lockDrive(tx: DbOrTx, driveId: string): Promise<CampusDriveRow> {
  const [drive] = await tx.select().from(campusDrives).where(eq(campusDrives.id, driveId)).limit(1).for("update");
  if (!drive) throw new ActionError("Drive not found.", { code: "not_found" });
  return drive;
}

/** The link row of a drive, made (version 0, no link yet) when missing. */
async function lockLink(tx: DbOrTx, driveId: string): Promise<LinkRow> {
  await tx.insert(campusDriveLinks).values({ driveId }).onConflictDoNothing();
  const [link] = await tx.select().from(campusDriveLinks).where(eq(campusDriveLinks.driveId, driveId)).limit(1).for("update");
  return link!;
}

/** Make a new sign-up link (any older link stops working). Only for a planned or open drive. */
export async function makeSignupLink(staff: StaffContext, driveId: string): Promise<{ url: string; expiresAt: string }> {
  assertStaff(staff, "training.manage");
  return db.transaction(async (tx) => {
    const drive = await lockDrive(tx, driveId);
    if (drive.status !== "planned" && drive.status !== "open") throw new ActionError("Only a planned or open drive can have a sign-up link.", { code: "invalid_state" });
    const link = await lockLink(tx, drive.id);
    const issuedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
    const version = link.linkVersion + 1;
    await tx.update(campusDriveLinks).set({ linkVersion: version, linkIssuedAt: issuedAt }).where(eq(campusDriveLinks.driveId, drive.id));
    await audit({ action: "campus_drive.link_made", entityType: "campus_drive", entityId: drive.id, organizationId: drive.organizationId, actorUserId: staff.user.id, actorType: "staff", metadata: { version }, tx });
    const made = signupLink(drive.id, issuedAt, version);
    return { url: made.url, expiresAt: made.endsAt.toISOString() };
  });
}

/** The current link again (Copy link), without changing it. */
export async function currentSignupLink(staff: StaffContext, driveId: string): Promise<{ url: string; expiresAt: string }> {
  assertStaff(staff, "training.manage");
  const [link] = await db.select().from(campusDriveLinks).where(eq(campusDriveLinks.driveId, driveId)).limit(1);
  if (!link?.linkIssuedAt || link.linkVersion < 1) throw new ActionError("Make a link first.", { code: "invalid_state" });
  const made = signupLink(driveId, link.linkIssuedAt, link.linkVersion);
  if (made.endsAt.getTime() <= Date.now()) throw new ActionError("The link has ended. Make a new link.", { code: "invalid_state" });
  return { url: made.url, expiresAt: made.endsAt.toISOString() };
}

/** Stop the link: every copy stops working at once. Sign-ups already made are kept. */
export async function stopSignupLink(staff: StaffContext, driveId: string): Promise<void> {
  assertStaff(staff, "training.manage");
  await db.transaction(async (tx) => {
    const drive = await lockDrive(tx, driveId);
    const link = await lockLink(tx, drive.id);
    if (!link.linkIssuedAt) return;
    await tx.update(campusDriveLinks).set({ linkVersion: link.linkVersion + 1, linkIssuedAt: null }).where(eq(campusDriveLinks.driveId, drive.id));
    await audit({ action: "campus_drive.link_stopped", entityType: "campus_drive", entityId: drive.id, organizationId: drive.organizationId, actorUserId: staff.user.id, actorType: "staff", tx });
  });
}

export async function setSignupsOpen(staff: StaffContext, driveId: string, open: boolean): Promise<void> {
  assertStaff(staff, "training.manage");
  await db.transaction(async (tx) => {
    const drive = await lockDrive(tx, driveId);
    const link = await lockLink(tx, drive.id);
    if (link.signupsOpen === open) return;
    await tx.update(campusDriveLinks).set({ signupsOpen: open }).where(eq(campusDriveLinks.driveId, drive.id));
    await audit({ action: open ? "campus_drive.signups_opened" : "campus_drive.signups_closed", entityType: "campus_drive", entityId: drive.id, organizationId: drive.organizationId, actorUserId: staff.user.id, actorType: "staff", tx });
  });
}

// ---------------------------------------------------------------------------
// Public: student sign-up
// ---------------------------------------------------------------------------

export type SignupClosedReason = "invalid" | "closed" | "full";

/**
 * Why a drive cannot take sign-ups now (null = it can). The link must be the current one; the drive planned or open,
 * not past its registration deadline or its date; sign-ups not closed by staff.
 */
export function signupClosedReason(drive: Pick<CampusDriveRow, "status" | "registrationDeadline" | "driveDate" | "driveEndDate">, link: Pick<LinkRow, "signupsOpen"> | null, today: string): "closed" | null {
  if (!link?.signupsOpen) return "closed";
  if (drive.status !== "planned" && drive.status !== "open") return "closed";
  if (drive.registrationDeadline && drive.registrationDeadline < today) return "closed";
  const lastDay = drive.driveEndDate ?? drive.driveDate;
  if (lastDay && lastDay < today) return "closed";
  return null;
}

/** People Portal registrations plus link sign-ups that still hold a place (not withdrawn). */
export async function takenPlaces(tx: DbOrTx, driveId: string): Promise<number> {
  const [registrations, signups] = await Promise.all([
    tx.select({ value: count() }).from(campusDriveRegistrations).where(and(eq(campusDriveRegistrations.driveId, driveId), ne(campusDriveRegistrations.status, "withdrawn"))),
    tx
      .select({ value: count() })
      .from(campusDriveSignups)
      .where(and(eq(campusDriveSignups.driveId, driveId), ne(campusDriveSignups.status, "withdrawn"))),
  ]);
  return Number(registrations[0]?.value ?? 0) + Number(signups[0]?.value ?? 0);
}

function closed(reason: SignupClosedReason, message: string): ActionError {
  return new ActionError(message, { code: reason });
}

/**
 * A student signs up from the link (no account). Honeypot hits are dropped silently; under 18 nothing is stored. One
 * sign-up per phone number and drive: sending again updates it (a withdrawn one registers again).
 */
export async function submitDriveSignup(input: DriveSignupInput, meta: { ipHash: string | null }, now: Date = new Date()): Promise<SignupResult> {
  await assertFeature("ops.campus_drives", "site.campus_drive_signup");
  if (input.website?.trim()) {
    await logSecurityEvent({ type: "form_honeypot_triggered", severity: "info", metadata: { form: "campus_drive_signup" } });
    return { kind: "done" };
  }
  if (!input.adultConfirmed) return { kind: "minor" };
  if (!input.consentToContact) throw new ActionError("Please agree that we may contact you about this drive.", { fieldErrors: { consentToContact: ["Required"] } });
  const claims = readSignupToken(input.token, now);
  if (!claims) throw closed("invalid", "This link is closed.");
  await enforceLimits(
    [
      ...(meta.ipHash
        ? [
            { key: `campus-signup:ip:${meta.ipHash}`, limit: 8, windowSeconds: 10 * 60 },
            { key: `campus-signup:ip-day:${meta.ipHash}`, limit: 40, windowSeconds: 24 * 60 * 60 },
          ]
        : []),
      { key: `campus-signup:phone:${input.phone}`, limit: 5, windowSeconds: 60 * 60 },
    ],
    "Too many sign-ups in a short time. Please wait a little and try again.",
  );

  let tradeLabel = input.tradeOther ?? "";
  let jobCategoryId: string | null = null;
  if (input.jobCategoryId) {
    const [category] = await db
      .select({ id: jobCategories.id, name: jobCategories.name })
      .from(jobCategories)
      .where(and(eq(jobCategories.id, input.jobCategoryId), eq(jobCategories.isActive, true)))
      .limit(1);
    if (category) {
      jobCategoryId = category.id;
      tradeLabel = category.name;
    }
  }
  if (!tradeLabel.trim()) throw new ActionError("Choose or type your trade.", { fieldErrors: { jobCategoryId: ["Choose or type your trade"] } });
  const policyVersion = await getSetting("privacy.policy_version");
  const today = todayInZone("Asia/Kolkata", now);

  return db.transaction(async (tx): Promise<SignupResult> => {
    const [drive] = await tx.select().from(campusDrives).where(eq(campusDrives.id, claims.driveId)).limit(1).for("update");
    const [link] = await tx.select().from(campusDriveLinks).where(eq(campusDriveLinks.driveId, claims.driveId)).limit(1);
    if (!drive || !link?.linkIssuedAt || link.linkVersion !== claims.version) throw closed("invalid", "This link is closed.");
    // Same rule as the page (getSignupPage): a removed institution's drive takes no sign-ups.
    if (drive.organizationId) {
      const [org] = await tx.select({ deletedAt: organizations.deletedAt }).from(organizations).where(eq(organizations.id, drive.organizationId)).limit(1);
      if (!org || org.deletedAt) throw closed("invalid", "This link is closed.");
    }
    if (signupClosedReason(drive, link, today)) throw closed("closed", "Sign-ups for this drive are closed.");
    const [existing] = await tx
      .select()
      .from(campusDriveSignups)
      .where(and(eq(campusDriveSignups.driveId, drive.id), eq(campusDriveSignups.phone, input.phone)))
      .limit(1)
      .for("update");
    const holdsPlace = existing && existing.status !== "withdrawn";
    if (drive.capacity !== null && !holdsPlace && (await takenPlaces(tx, drive.id)) >= drive.capacity) throw closed("full", "This drive is full.");
    const details = {
      fullName: input.fullName,
      jobCategoryId,
      tradeLabel: tradeLabel.slice(0, 120),
      course: input.course ?? null,
      adultConfirmed: true,
      consentToContact: true,
      shareResultWithInstitution: input.shareResultWithInstitution,
      privacyNoticeVersion: policyVersion,
      locale: input.locale,
      ipHash: meta.ipHash,
    };
    if (existing) {
      await tx
        .update(campusDriveSignups)
        .set({ ...details, ...(existing.status === "withdrawn" ? { status: "registered" as const } : {}) })
        .where(eq(campusDriveSignups.id, existing.id));
    } else {
      await tx.insert(campusDriveSignups).values({ driveId: drive.id, phone: input.phone, ...details });
    }
    await audit({
      action: existing ? "campus_drive.signup_updated_by_student" : "campus_drive.signup",
      entityType: "campus_drive",
      entityId: drive.id,
      organizationId: drive.organizationId,
      actorType: "anonymous",
      actorUserId: null,
      tx,
    });
    return { kind: existing ? "updated" : "done" };
  });
}

// ---------------------------------------------------------------------------
// Staff: sign-ups and results
// ---------------------------------------------------------------------------

async function lockSignup(tx: DbOrTx, id: string): Promise<{ signup: SignupRow; drive: CampusDriveRow }> {
  const [row] = await tx
    .select({ signup: campusDriveSignups, drive: campusDrives })
    .from(campusDriveSignups)
    .innerJoin(campusDrives, eq(campusDrives.id, campusDriveSignups.driveId))
    .where(eq(campusDriveSignups.id, id))
    .limit(1)
    .for("update", { of: campusDriveSignups });
  if (!row) throw new ActionError("This sign-up no longer exists.", { code: "not_found" });
  return row;
}

export async function setSignupStatus(staff: StaffContext, input: SignupStatusInput): Promise<void> {
  assertStaff(staff, "training.manage");
  await db.transaction(async (tx) => {
    const { signup, drive } = await lockSignup(tx, input.id);
    if (drive.status === "cancelled") throw new ActionError("This drive was cancelled.", { code: "invalid_state" });
    await tx.update(campusDriveSignups).set({ status: input.status, resultNote: input.resultNote ?? null, resultByUserId: staff.user.id }).where(eq(campusDriveSignups.id, signup.id));
    await audit({
      action: "campus_drive.signup_result",
      entityType: "campus_drive",
      entityId: drive.id,
      organizationId: drive.organizationId,
      actorUserId: staff.user.id,
      actorType: "staff",
      metadata: { signupId: signup.id, from: signup.status, to: input.status },
      tx,
    });
  });
}

/** The full number (training.view + candidates.view_contact), logged in the data access log. */
export async function revealSignupPhone(staff: StaffContext, id: string): Promise<string> {
  assertStaff(staff, "training.view");
  assertStaff(staff, "candidates.view_contact");
  const [row] = await db.select({ phone: campusDriveSignups.phone }).from(campusDriveSignups).where(eq(campusDriveSignups.id, id)).limit(1);
  if (!row) throw new ActionError("This sign-up no longer exists.", { code: "not_found" });
  await logDataAccess({ actorUserId: staff.user.id, subjectType: "campus_drive_signup", subjectId: id, dataCategory: "contact", accessType: "reveal", reason: "campus drive sign-up: number to call" });
  return row.phone;
}

/**
 * Link the newest CV with the same number, or make an applicant (CV, source "staff") from the sign-up with its first
 * stage. The student agreed to be contacted about the drive and suitable jobs when signing up.
 */
export async function makeApplicantFromSignup(staff: StaffContext, id: string): Promise<{ cvSubmissionId: string; code: string; created: boolean }> {
  assertStaff(staff, "candidates.manage");
  return db.transaction(async (tx) => {
    const { signup, drive } = await lockSignup(tx, id);
    if (signup.cvSubmissionId) throw new ActionError("This sign-up already has an applicant.", { code: "conflict" });
    if (signup.status === "withdrawn") throw new ActionError("The student withdrew this sign-up.", { code: "invalid_state" });
    const [existing] = await tx.select({ id: cvSubmissions.id, code: cvSubmissions.code }).from(cvSubmissions).where(eq(cvSubmissions.phone, signup.phone)).orderBy(desc(cvSubmissions.createdAt)).limit(1);
    let cv: { id: string; code: string; created: boolean };
    if (existing) {
      cv = { ...existing, created: false };
    } else {
      const code = await nextCode("CV", { tx });
      const [created] = await tx
        .insert(cvSubmissions)
        .values({
          code,
          name: signup.fullName,
          phone: signup.phone,
          jobCategoryId: signup.jobCategoryId,
          tradeLabel: signup.tradeLabel,
          tradeOther: signup.jobCategoryId ? null : signup.tradeLabel,
          source: "staff",
          consentToContact: true,
          privacyNoticeVersion: signup.privacyNoticeVersion,
          sourcePage: "/drive",
        })
        .returning({ id: cvSubmissions.id });
      await tx.insert(cvSubmissionStageEvents).values({ submissionId: created!.id, fromStatus: null, toStatus: "received", changedByUserId: staff.user.id });
      await audit({ action: "cv_submission.created", entityType: "cv_submission", entityId: created!.id, actorUserId: staff.user.id, actorType: "staff", metadata: { source: "campus_drive", reference: code }, tx });
      cv = { id: created!.id, code, created: true };
    }
    await tx.update(campusDriveSignups).set({ cvSubmissionId: cv.id }).where(eq(campusDriveSignups.id, signup.id));
    await audit({ action: "campus_drive.applicant_linked", entityType: "campus_drive", entityId: drive.id, actorUserId: staff.user.id, actorType: "staff", metadata: { signupId: signup.id, cvSubmissionId: cv.id, created: cv.created }, tx });
    return { cvSubmissionId: cv.id, code: cv.code, created: cv.created };
  });
}

/** Share the results with the institution (students who agreed only) and tell its placement team. */
export async function shareDriveResults(staff: StaffContext, driveId: string): Promise<void> {
  assertStaff(staff, "training.manage");
  await db.transaction(async (tx) => {
    const drive = await lockDrive(tx, driveId);
    if (!drive.organizationId) throw new ActionError("This drive has no institution to share results with.", { code: "invalid_state" });
    const link = await lockLink(tx, drive.id);
    if (link.resultsSharedAt) return;
    const counts = await tx
      .select({ status: campusDriveSignups.status, value: count() })
      .from(campusDriveSignups)
      .where(and(eq(campusDriveSignups.driveId, drive.id), eq(campusDriveSignups.shareResultWithInstitution, true), ne(campusDriveSignups.status, "withdrawn")))
      .groupBy(campusDriveSignups.status);
    const by = Object.fromEntries(counts.map((c) => [c.status, Number(c.value)]));
    const total = counts.reduce((sum, c) => sum + Number(c.value), 0);
    await tx.update(campusDriveLinks).set({ resultsSharedAt: new Date(), resultsSharedByUserId: staff.user.id }).where(eq(campusDriveLinks.driveId, drive.id));
    await audit({ action: "campus_drive.results_shared", entityType: "campus_drive", entityId: drive.id, organizationId: drive.organizationId, actorUserId: staff.user.id, actorType: "staff", metadata: { students: total }, tx });
    await notifyOrganization(
      {
        event: "campus_drive.results_shared",
        organizationId: drive.organizationId,
        permission: INSTITUTION_PERMISSION,
        data: { driveTitle: drive.title, students: total, selected: by.selected ?? 0, attended: (by.attended ?? 0) + (by.selected ?? 0) + (by.not_selected ?? 0) },
        link: institutionDriveHref(drive.id),
        dedupeKey: `campus-drive-results:${drive.id}:${Date.now()}`,
      },
      { tx },
    );
  });
}

export async function unshareDriveResults(staff: StaffContext, driveId: string): Promise<void> {
  assertStaff(staff, "training.manage");
  await db.transaction(async (tx) => {
    const drive = await lockDrive(tx, driveId);
    const link = await lockLink(tx, drive.id);
    if (!link.resultsSharedAt) return;
    await tx.update(campusDriveLinks).set({ resultsSharedAt: null, resultsSharedByUserId: null }).where(eq(campusDriveLinks.driveId, drive.id));
    await audit({ action: "campus_drive.results_unshared", entityType: "campus_drive", entityId: drive.id, organizationId: drive.organizationId, actorUserId: staff.user.id, actorType: "staff", tx });
  });
}

// ---------------------------------------------------------------------------
// Daily purge (privacy task: runs while the switches are off too)
// ---------------------------------------------------------------------------

const PURGE_BATCH = 500;
const PURGE_MAX_BATCHES = 40;

/**
 * campus_drives.purge: link sign-ups (names and phone numbers) of drives that ended more than campus_drives.keep_days
 * ago are deleted. A drive ended on its last day; a drive without a date once completed or cancelled (its last
 * change). Applicants made from a sign-up stay with Applicants and CVs. Counts only.
 */
export async function purgeCampusSignups(now: Date = new Date()): Promise<{ deleted: number }> {
  const keepDays = Math.min(1095, Math.max(90, await getSetting("campus_drives.keep_days")));
  const cutoffDay = addDays(todayInZone("Asia/Kolkata", now), -keepDays);
  const cutoff = new Date(now.getTime() - keepDays * DAY_MS);
  const lastDay = sql`coalesce(${campusDrives.driveEndDate}, ${campusDrives.driveDate})`;
  const endedDrives = db
    .select({ id: campusDrives.id })
    .from(campusDrives)
    .where(
      or(
        and(isNotNull(campusDrives.driveDate), lt(lastDay, cutoffDay)),
        and(isNull(campusDrives.driveDate), inArray(campusDrives.status, ["completed", "cancelled"]), lt(campusDrives.updatedAt, cutoff)),
      ),
    );
  let deleted = 0;
  for (let i = 0; i < PURGE_MAX_BATCHES; i++) {
    const batch = await db.select({ id: campusDriveSignups.id }).from(campusDriveSignups).where(inArray(campusDriveSignups.driveId, endedDrives)).limit(PURGE_BATCH);
    if (!batch.length) break;
    const ids = batch.map((b) => b.id);
    const removed = await db.delete(campusDriveSignups).where(inArray(campusDriveSignups.id, ids)).returning({ id: campusDriveSignups.id });
    deleted += removed.length;
    if (batch.length < PURGE_BATCH) break;
  }
  if (deleted) await audit({ action: "campus_drive.signups_purged", entityType: "campus_drive", actorType: "system", metadata: { deleted, keepDays } });
  return { deleted };
}

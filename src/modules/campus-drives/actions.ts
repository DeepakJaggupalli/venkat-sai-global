"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireOrgMember, requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { CAMPUS_ADMIN_PATH, campusDriveAdminHref, campusRequestAdminHref, INSTITUTION_REQUESTS_PATH, institutionDriveHref } from "./labels";
import { declineRequestSchema, driveIdSchema, driveRequestSchema, requestIdSchema, scheduleRequestSchema, signupIdSchema, signupsOpenSchema, signupStatusSchema } from "./schemas";
import {
  createDriveRequest,
  currentSignupLink,
  declineDriveRequest,
  makeApplicantFromSignup,
  makeSignupLink,
  revealSignupPhone,
  scheduleDriveRequest,
  setSignupsOpen,
  setSignupStatus,
  shareDriveResults,
  stopSignupLink,
  unshareDriveResults,
  withdrawDriveRequest,
} from "./service";

/**
 * Campus drive manager actions: the Institution Portal (/institution/drive-requests) and the Command Centre
 * (/admin/campus-drives). Each checks the caller and the switch, then calls the service, which checks again. The
 * students' sign-up action lives next to the public page (src/app/(public)/drive/[token]/actions.ts).
 */

// ---------------------------------------------------------------------------
// Institution Portal
// ---------------------------------------------------------------------------

async function institution() {
  const ctx = await requireOrgMember("institution", "institution.placements.manage");
  await assertFeature("institution.drive_requests");
  return ctx;
}

export const createDriveRequestAction = createFormAction(driveRequestSchema, async (input) => {
  const ctx = await institution();
  const row = await createDriveRequest(ctx, input);
  revalidatePath(INSTITUTION_REQUESTS_PATH);
  revalidatePath(CAMPUS_ADMIN_PATH);
  return ok({ id: row.id }, "Request sent. Venkat Sai will schedule the drive or reply with a reason.");
});

export const withdrawDriveRequestAction = createAction(requestIdSchema, async ({ id }) => {
  const ctx = await institution();
  await withdrawDriveRequest(ctx, id);
  revalidatePath(INSTITUTION_REQUESTS_PATH);
  revalidatePath(CAMPUS_ADMIN_PATH);
  return ok(undefined, "Request withdrawn.");
});

// ---------------------------------------------------------------------------
// Command Centre
// ---------------------------------------------------------------------------

async function staff(permission: "training.manage" | "candidates.manage" | "training.view" = "training.manage") {
  const ctx = await requireStaff(permission);
  await assertFeature("ops.campus_drives");
  return ctx;
}

function revalidateDrive(driveId: string, organization = false): void {
  revalidatePath(CAMPUS_ADMIN_PATH);
  revalidatePath(campusDriveAdminHref(driveId));
  if (organization) revalidatePath(institutionDriveHref(driveId));
}

export const scheduleDriveRequestAction = createFormAction(scheduleRequestSchema, async ({ requestId, ...input }) => {
  const ctx = await staff();
  const drive = await scheduleDriveRequest(ctx, requestId, input);
  revalidatePath(CAMPUS_ADMIN_PATH);
  revalidatePath(campusRequestAdminHref(requestId));
  revalidatePath(INSTITUTION_REQUESTS_PATH);
  revalidatePath("/institution/placements");
  return ok({ id: drive.id }, `Drive ${drive.code} planned. The institution was told.`);
});

export const declineDriveRequestAction = createFormAction(declineRequestSchema, async ({ id, reason }) => {
  const ctx = await staff();
  await declineDriveRequest(ctx, id, reason);
  revalidatePath(CAMPUS_ADMIN_PATH);
  revalidatePath(campusRequestAdminHref(id));
  revalidatePath(INSTITUTION_REQUESTS_PATH);
  return ok(undefined, "Request declined. The institution sees your reason.");
});

export const makeSignupLinkAction = createAction(driveIdSchema, async ({ driveId }) => {
  const ctx = await staff();
  await assertFeature("site.campus_drive_signup");
  const link = await makeSignupLink(ctx, driveId);
  revalidateDrive(driveId);
  return ok(link, "New sign-up link made. Any older link stopped working.");
});

export const copySignupLinkAction = createAction(driveIdSchema, async ({ driveId }) => {
  const ctx = await staff();
  await assertFeature("site.campus_drive_signup");
  return ok(await currentSignupLink(ctx, driveId));
});

export const stopSignupLinkAction = createAction(driveIdSchema, async ({ driveId }) => {
  const ctx = await staff();
  await stopSignupLink(ctx, driveId);
  revalidateDrive(driveId);
  return ok(undefined, "Link stopped. Sign-ups already made are kept.");
});

export const setSignupsOpenAction = createAction(signupsOpenSchema, async ({ driveId, open }) => {
  const ctx = await staff();
  await setSignupsOpen(ctx, driveId, open);
  revalidateDrive(driveId);
  return ok(undefined, open ? "Sign-ups are open." : "Sign-ups are closed. The link shows that sign-ups are closed.");
});

export const setSignupStatusAction = createFormAction(signupStatusSchema, async (input) => {
  const ctx = await staff();
  await setSignupStatus(ctx, input);
  revalidatePath(CAMPUS_ADMIN_PATH, "layout");
  return ok(undefined, "Result saved.");
});

export const revealSignupPhoneAction = createAction(signupIdSchema, async ({ id }) => {
  const ctx = await staff("training.view");
  return ok({ value: await revealSignupPhone(ctx, id) });
});

export const makeApplicantAction = createAction(signupIdSchema, async ({ id }) => {
  const ctx = await staff("candidates.manage");
  const result = await makeApplicantFromSignup(ctx, id);
  revalidatePath(CAMPUS_ADMIN_PATH, "layout");
  revalidatePath("/admin/cv-submissions");
  return ok(result, result.created ? `Applicant ${result.code} made` : `Linked to applicant ${result.code}, who has the same number`);
});

export const shareDriveResultsAction = createAction(driveIdSchema, async ({ driveId }) => {
  const ctx = await staff();
  await assertFeature("ops.campus_drive_results");
  await shareDriveResults(ctx, driveId);
  revalidateDrive(driveId, true);
  return ok(undefined, "Results shared with the institution (students who agreed only).");
});

export const unshareDriveResultsAction = createAction(driveIdSchema, async ({ driveId }) => {
  const ctx = await staff();
  await unshareDriveResults(ctx, driveId);
  revalidateDrive(driveId, true);
  return ok(undefined, "Results taken back. The institution sees the sign-up count only.");
});

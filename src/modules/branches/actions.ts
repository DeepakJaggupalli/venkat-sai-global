"use server";

import { revalidatePath } from "next/cache";

import type { BranchRecordKind } from "@/db/schema/branches";
import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { BRANCH_RECORDS_FEATURE, BRANCHES_ASSIGN, BRANCHES_EDIT, BRANCHES_FEATURE, BRANCHES_PATH, branchAdminPath } from "./labels";
import { assignStaffSchema, branchFormSchema, branchIdSchema, branchVenueSchema, recordBranchSchema } from "./schemas";
import { applyBranchAddressAsVenue, assignStaff, closeBranch, reopenBranch, saveBranch, setMainBranch, setRecordBranch } from "./service";

/** Server Actions of Branches: switch → staff permission → service (which checks again) → refresh. */

const RECORD_PATHS: Record<BranchRecordKind, string> = {
  booking_slot: "/admin/bookings",
  queue_day: "/admin/queue",
  cv_submission: "/admin/cv-submissions",
};

function revalidateBranch(id: string): void {
  revalidatePath(BRANCHES_PATH);
  revalidatePath(branchAdminPath(id));
  revalidatePath("/contact");
}

function revalidateRecord(kind: BranchRecordKind, id: string): void {
  revalidatePath(RECORD_PATHS[kind]);
  revalidatePath(`${RECORD_PATHS[kind]}/${id}`);
}

async function branchEditor() {
  await assertFeature(BRANCHES_FEATURE);
  return requireStaff(BRANCHES_EDIT);
}

/** New branch, or an edit when `id` is sent. Returns `id` so the new-branch form opens the branch. */
export const saveBranchAction = createFormAction(branchFormSchema, async (input) => {
  const ctx = await branchEditor();
  const saved = await saveBranch(ctx, input);
  revalidateBranch(saved.id);
  return ok(saved, input.id ? "Branch saved." : "Branch added.");
});

export const closeBranchAction = createAction(branchIdSchema, async ({ id }) => {
  const ctx = await branchEditor();
  await closeBranch(ctx, id);
  revalidateBranch(id);
  return ok(undefined, "Branch closed. Old records keep it; it is no longer offered for new ones.");
});

export const reopenBranchAction = createAction(branchIdSchema, async ({ id }) => {
  const ctx = await branchEditor();
  await reopenBranch(ctx, id);
  revalidateBranch(id);
  return ok(undefined, "Branch reopened.");
});

export const setMainBranchAction = createAction(branchIdSchema, async ({ id }) => {
  const ctx = await branchEditor();
  await setMainBranch(ctx, id);
  revalidatePath(BRANCHES_PATH, "layout");
  revalidatePath("/contact");
  return ok(undefined, "This branch is now the main office.");
});

/** Form (staff choice) and buttons ("Remove from branch") of the branch page. */
export const assignStaffAction = createFormAction(assignStaffSchema, async (input) => {
  await assertFeature(BRANCHES_FEATURE);
  const ctx = await requireStaff(BRANCHES_ASSIGN);
  const { name } = await assignStaff(ctx, input);
  revalidatePath(BRANCHES_PATH, "layout");
  return ok(undefined, input.branchId ? `${name} now works at this branch.` : `${name} is no longer in a branch.`);
});

export const removeStaffAction = createAction(assignStaffSchema.pick({ userId: true }), async ({ userId }) => {
  await assertFeature(BRANCHES_FEATURE);
  const ctx = await requireStaff(BRANCHES_ASSIGN);
  const { name } = await assignStaff(ctx, { userId });
  revalidatePath(BRANCHES_PATH, "layout");
  return ok(undefined, `${name} is no longer in a branch.`);
});

/** The branch card of a date, token queue or CV (the service checks the record's own permission). */
export const setRecordBranchAction = createFormAction(recordBranchSchema, async (input) => {
  await assertFeature(BRANCH_RECORDS_FEATURE);
  const ctx = await requireStaff();
  const { changed } = await setRecordBranch(ctx, input.kind, input.id, input.branchId ?? null);
  revalidateRecord(input.kind, input.id);
  return ok(undefined, changed ? (input.branchId ? "Branch saved." : "Branch cleared.") : "No change.");
});

export const branchVenueAction = createAction(branchVenueSchema, async (input) => {
  await assertFeature(BRANCH_RECORDS_FEATURE);
  const ctx = await requireStaff();
  await applyBranchAddressAsVenue(ctx, input.kind, input.id);
  revalidateRecord(input.kind, input.id);
  // The public booking page prints the venue of each date.
  if (input.kind === "booking_slot") revalidatePath("/book", "layout");
  return ok(undefined, "The venue is now the branch address.");
});

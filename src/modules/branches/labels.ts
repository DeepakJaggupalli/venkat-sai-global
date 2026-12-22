/**
 * Branches (client-safe): switches, permissions, paths and the English labels of the Command Centre pages and the
 * contact page (both English only).
 */
import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import type { BranchRecordKind, BranchStatus } from "@/db/schema/branches";
import { BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";

export const BRANCHES_FEATURE = "ops.branches" satisfies FeatureKey;
export const BRANCH_RECORDS_FEATURE = "ops.branch_records" satisfies FeatureKey;
export const BRANCH_FILTERS_FEATURE = "ops.branch_filters" satisfies FeatureKey;
export const BRANCH_CONTACT_FEATURE = "site.branch_contact" satisfies FeatureKey;
export const BRANCH_SUMMARY_FEATURE = "reports.branch_summary" satisfies FeatureKey;

/** See the branches. */
export const BRANCHES_VIEW = "settings.view" satisfies PlatformPermission;
/** Add, edit, close, reopen and choose the main office. */
export const BRANCHES_EDIT = "settings.manage" satisfies PlatformPermission;
/** Put a staff member in a branch. */
export const BRANCHES_ASSIGN = "users.manage" satisfies PlatformPermission;
/** Counts per branch. */
export const BRANCH_SUMMARY_VIEW = "dashboard.view" satisfies PlatformPermission;

/** Who may set the branch of each kind of record: the record's own permission. */
export const BRANCH_RECORD_PERMISSIONS: Record<BranchRecordKind, PlatformPermission> = {
  booking_slot: BOOKINGS_PERMISSION,
  queue_day: BOOKINGS_PERMISSION,
  cv_submission: "candidates.manage",
};

export const BRANCHES_PATH = "/admin/branches";
export const BRANCH_SUMMARY_PATH = `${BRANCHES_PATH}/summary`;
export const BRANCH_SETTING_KEYS = ["branches.contact_heading", "branches.summary_days"] as const;
/** Heading of the contact page list when branches.contact_heading is blank. */
export const DEFAULT_CONTACT_HEADING = "Our branches";
/** Search param of the branch filters (bookings, token queue, Applicants and CVs). */
export const BRANCH_PARAM = "branch";

export function branchAdminPath(id: string): string {
  return `${BRANCHES_PATH}/${id}`;
}

export const BRANCH_STATUS_LABELS: Record<BranchStatus, string> = {
  active: "Active",
  closed: "Closed",
};

export const BRANCH_STATUS_TONES: Record<BranchStatus, "success" | "neutral"> = {
  active: "success",
  closed: "neutral",
};

export const BRANCH_RECORD_LABELS: Record<BranchRecordKind, string> = {
  booking_slot: "test or training date",
  queue_day: "token queue",
  cv_submission: "CV",
};

/** "Gajuwaka office (VSKP)", with "(closed)" for a closed branch kept on old records. */
export function branchLabel(b: { name: string; code: string; status: BranchStatus }): string {
  return `${b.name} (${b.code})${b.status === "closed" ? " (closed)" : ""}`;
}

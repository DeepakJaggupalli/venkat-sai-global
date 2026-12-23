import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import type { StaffLeaveKind, StaffLeavePart, StaffLeaveStatus } from "@/db/schema/staff-attendance";

/**
 * Words, paths, switches and the permission of staff attendance and leave (client-safe). Command Centre pages are
 * English. The kinds are names only: the office's own leave rules are never assumed.
 */

export const ATTENDANCE_FEATURE = "hr.attendance" satisfies FeatureKey;
export const ATTENDANCE_HOME_CARD_FEATURE = "hr.attendance_home_card" satisfies FeatureKey;
export const ATTENDANCE_SHEET_FEATURE = "hr.attendance_sheet" satisfies FeatureKey;
export const LEAVE_FEATURE = "hr.leave" satisfies FeatureKey;
export const LEAVE_ALERTS_FEATURE = "hr.leave_alerts" satisfies FeatureKey;

/** Team view, corrections, leave decisions and the month sheet. A staff member's own days and leave need no permission. */
export const TEAM_PERMISSION = "tasks.team" satisfies PlatformPermission;

export const ATTENDANCE_PATH = "/admin/attendance";
export const ATTENDANCE_SHEET_PATH = "/admin/attendance/sheet";
export const LEAVE_PATH = "/admin/leave";
export const CALENDAR_PATH = "/admin/calendar";
export const SETTINGS_HREF = "/admin/settings#group-staff-attendance-and-leave";

export const STAFF_LEAVE_KIND_LABELS: Record<StaffLeaveKind, string> = {
  casual: "Casual leave",
  sick: "Sick leave",
  earned: "Earned leave",
  unpaid: "Unpaid leave",
  comp_off: "Compensatory off",
  other: "Other",
};

export const STAFF_LEAVE_STATUS_LABELS: Record<StaffLeaveStatus, string> = {
  pending: "Waiting for a decision",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
};

export const STAFF_LEAVE_PART_LABELS: Record<StaffLeavePart, string> = {
  full: "Full day or days",
  first_half: "First half of the day",
  second_half: "Second half of the day",
};

/** Short words after the dates ("25 December 2026 (first half)"). */
export const STAFF_LEAVE_PART_SHORT: Record<StaffLeavePart, string> = { full: "", first_half: "first half", second_half: "second half" };

/** What a manager sees for each team member today. */
export const TEAM_DAY_STATES = ["in", "out", "on_leave", "not_in"] as const;
export type TeamDayState = (typeof TEAM_DAY_STATES)[number];

export const TEAM_DAY_STATE_LABELS: Record<TeamDayState, string> = {
  in: "In",
  out: "Checked out",
  on_leave: "On leave",
  not_in: "Not yet in",
};

export const PRIVACY_LINE =
  "Only the time you press the button is kept: no location, photo or device details. Leave kinds and reasons are seen only by you and managers with the team view; the office calendar shows the name and On leave.";

export const ALLOWANCE_LINE = "Shown for comparison only. The office's own leave rules decide; the system never refuses leave because of this number.";

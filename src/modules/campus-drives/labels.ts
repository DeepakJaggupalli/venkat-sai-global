/**
 * Campus drive manager wording, tones and paths (client-safe, English: Command Centre and Institution Portal). The
 * student sign-up page has its own translations (campus-drive namespace, i18n.ts).
 */
import type { Tone } from "@/components/shared/tones";
import type { CampusDriveRequestStatus, CampusDriveSignupStatus } from "@/db/schema/campus-drive-requests";

export const CAMPUS_ADMIN_PATH = "/admin/campus-drives";
export const INSTITUTION_REQUESTS_PATH = "/institution/drive-requests";
/** Lifetime of a student sign-up link (from when it was made). */
export const SIGNUP_LINK_DAYS = 180;

export const campusRequestAdminHref = (id: string) => `${CAMPUS_ADMIN_PATH}/requests/${id}`;
export const campusDriveAdminHref = (driveId: string) => `${CAMPUS_ADMIN_PATH}/${driveId}`;
export const institutionDriveHref = (driveId: string) => `/institution/placements/drives/${driveId}`;

export const REQUEST_STATUS: Record<CampusDriveRequestStatus, { label: string; tone: Tone }> = {
  requested: { label: "Waiting for the office", tone: "info" },
  scheduled: { label: "Scheduled", tone: "success" },
  declined: { label: "Declined", tone: "danger" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export const SIGNUP_STATUS: Record<CampusDriveSignupStatus, { label: string; tone: Tone }> = {
  registered: { label: "Registered", tone: "info" },
  attended: { label: "Attended", tone: "neutral" },
  absent: { label: "Absent", tone: "warning" },
  selected: { label: "Selected", tone: "success" },
  not_selected: { label: "Not selected", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export const REQUEST_TABS = ["requests", "drives"] as const;
export type CampusAdminTab = (typeof REQUEST_TABS)[number];

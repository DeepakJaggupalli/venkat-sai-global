/**
 * Compliance tracker: labels, option lists, paths, switches and fixed limits (client-safe: the pages, the forms, the
 * schemas and the services share them). Value lists come from the schema enums; `satisfies` keeps the label maps
 * complete. Staff pages only, so English only.
 */
import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import {
  COMPLIANCE_ITEM_KINDS,
  COMPLIANCE_REPEATS,
  EMIGRATE_PERMISSION_STATUSES,
  type ComplianceItemKind,
  type ComplianceItemStatus,
  type ComplianceRepeat,
  type EmigratePermissionStatus,
} from "@/db/schema/compliance";

export type ComplianceTone = "neutral" | "info" | "success" | "warning" | "danger";

export const COMPLIANCE_PATH = "/admin/compliance";
export const EMIGRATE_PERMISSIONS_PATH = "/admin/emigrate-permissions";
export const REQUIREMENTS_PATH = "/admin/requirements";

export const COMPLIANCE_FEATURE: FeatureKey = "ops.compliance";
export const COMPLIANCE_REMINDERS_FEATURE: FeatureKey = "ops.compliance_reminders";
export const EMIGRATE_FEATURE: FeatureKey = "ops.emigrate_permissions";
export const EMIGRATE_REMINDERS_FEATURE: FeatureKey = "ops.emigrate_reminders";

export const COMPLIANCE_VIEW: PlatformPermission = "settings.view";
export const COMPLIANCE_MANAGE: PlatformPermission = "settings.manage";
export const EMIGRATE_VIEW: PlatformPermission = "requirements.view";
export const EMIGRATE_MANAGE: PlatformPermission = "requirements.manage";

export const COMPLIANCE_KIND_LABELS = {
  registration_renewal: "Registration renewal",
  gst: "GST",
  trade_licence: "Trade licence",
  insurance: "Insurance",
  bank_guarantee: "Bank guarantee",
  other: "Other",
} as const satisfies Record<ComplianceItemKind, string>;

export const COMPLIANCE_STATUS_LABELS = { open: "To do", done: "Done", not_needed: "Not needed" } as const satisfies Record<ComplianceItemStatus, string>;

export const COMPLIANCE_REPEAT_LABELS = { none: "Does not repeat", monthly: "Every month", quarterly: "Every 3 months", yearly: "Every year" } as const satisfies Record<ComplianceRepeat, string>;

export const EMIGRATE_STATUS_LABELS = { applied: "Applied, waiting", approved: "Approved", rejected: "Rejected", cancelled: "Cancelled" } as const satisfies Record<EmigratePermissionStatus, string>;

export const COMPLIANCE_KIND_OPTIONS = COMPLIANCE_ITEM_KINDS.map((value) => ({ value, label: COMPLIANCE_KIND_LABELS[value] }));
export const COMPLIANCE_REPEAT_OPTIONS = COMPLIANCE_REPEATS.map((value) => ({ value, label: COMPLIANCE_REPEAT_LABELS[value] }));
export const EMIGRATE_STATUS_OPTIONS = EMIGRATE_PERMISSION_STATUSES.map((value) => ({ value, label: EMIGRATE_STATUS_LABELS[value] }));

/** Settings (group Compliance): defaults and allowed ranges, the same as the settings catalogue. */
export const REMIND_DAYS = { default: 30, min: 1, max: 180 } as const;
export const EMIGRATE_WARNING_DAYS = { default: 30, min: 1, max: 120 } as const;

/** Field limits, the same as the CHECK constraints. */
export const COMPLIANCE_LIMITS = { title: 160, reference: 80, authority: 120, notes: 1000, url: 500, remindDays: 365 } as const;
export const EMIGRATE_LIMITS = { reference: 80, notes: 1000, workers: 10000 } as const;

/** Rows on one tab of the compliance page and on the permissions list (newest first beyond this). */
export const LIST_LIMIT = 300;
/** Lines in one digest; the rest are summarised as "… and N more". */
export const DIGEST_MAX_LINES = 50;
/** Rows one daily run looks at per digest. */
export const ALERT_BATCH = 500;

/** Said on both pages: the system never states a legal rule or due date. */
export const OWNER_DATES_RULE =
  "The dates, references and links here are the ones you enter from your own certificates, returns, policies and letters. The system never works out a legal due date for you: check the official source.";

export const UPLOAD_HINTS = {
  compliance: "PDF, JPG, PNG or WebP, up to 10 MB. Only staff who can open the compliance calendar see it.",
  permission: "PDF, JPG, PNG or WebP, up to 4 MB. Staff only.",
} as const;

/**
 * Shortlist links for employers: labels, value lists and fixed limits (client-safe: the staff pages, the employer page,
 * the schemas and the services share them). Value lists are derived from the label maps; `satisfies` keeps them
 * identical to the schema enums in src/db/schema/employer-shortlists.ts (checked again in rules.test.ts).
 */
import type { PlatformPermission } from "@/config/permissions";
import type {
  EmployerShortlistDecision,
  EmployerShortlistDetailLevel,
  EmployerShortlistEventKind,
  EmployerShortlistStatus,
  ShortlistConsentMethod,
} from "@/db/schema/employer-shortlists";
import type { RequirementStatus } from "@/db/schema/operations";
import type { RESUME_REQUEST_STATUS_VALUES } from "@/db/schema/resume-requests";

const keysOf = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as [T, ...T[]];

export type ShortlistTone = "neutral" | "info" | "success" | "warning" | "danger";

export const SHORTLIST_FEATURE = "ops.employer_shortlists" as const;

/** Manage a shortlist (create, add people, confirm agreement, share, stop…). The recruiter role has both. */
export const MANAGE_PERMISSIONS = ["requirements.view", "recruitment.manage"] as const satisfies readonly PlatformPermission[];
/** See the builder, the preview and people's names (the requirement card shows counts with requirements.view alone). */
export const VIEW_PERMISSIONS = ["requirements.view", "candidates.view"] as const satisfies readonly PlatformPermission[];

export const SHORTLIST_STATUS_LABELS = { draft: "Draft", shared: "Shared", stopped: "Stopped" } as const satisfies Record<EmployerShortlistStatus, string>;

export const DETAIL_LEVEL_LABELS = {
  initials: "Initials and a profile sheet",
  full: "Full names and the CV pack",
} as const satisfies Record<EmployerShortlistDetailLevel, string>;
/** The same, mid-sentence ("Shows initials and a profile sheet"). */
export const DETAIL_LEVEL_PHRASES = {
  initials: "initials and a profile sheet",
  full: "full names and the CV pack",
} as const satisfies Record<EmployerShortlistDetailLevel, string>;

export const DECISION_LABELS = { interview: "Interview", maybe: "Maybe", not_suitable: "Not suitable" } as const satisfies Record<EmployerShortlistDecision, string>;
export const DECISION_TONE = { interview: "success", maybe: "warning", not_suitable: "neutral" } as const satisfies Record<EmployerShortlistDecision, ShortlistTone>;

export const CONSENT_METHOD_LABELS = {
  applied: "Applied for this job",
  phone: "Said yes on a call",
  whatsapp: "Said yes on WhatsApp",
  in_person: "Said yes at the office",
} as const satisfies Record<ShortlistConsentMethod, string>;

export const EVENT_KIND_LABELS = { opened: "Opened (approximate)", pack_downloaded: "PDF downloaded", answered: "Answers sent" } as const satisfies Record<EmployerShortlistEventKind, string>;

export const SHORTLIST_STATUS_VALUES = keysOf(SHORTLIST_STATUS_LABELS);
export const DETAIL_LEVEL_VALUES = keysOf(DETAIL_LEVEL_LABELS);
export const DECISION_VALUES = keysOf(DECISION_LABELS);
export const CONSENT_METHOD_VALUES = keysOf(CONSENT_METHOD_LABELS);
export const EVENT_KIND_VALUES = keysOf(EVENT_KIND_LABELS);

/** What the employer's link does now (expired is derived from expiresAt, closed from the requirement). */
export type LinkState = "draft" | "open" | "expired" | "stopped" | "closed";
export const LINK_STATE_LABELS = {
  draft: "Not shared yet",
  open: "Link open",
  expired: "Link expired",
  stopped: "Link stopped",
  closed: "Requirement closed",
} as const satisfies Record<LinkState, string>;
export const LINK_STATE_TONE = { draft: "neutral", open: "success", expired: "warning", stopped: "neutral", closed: "neutral" } as const satisfies Record<LinkState, ShortlistTone>;

/** People per shortlist. */
export const MAX_ITEMS = 25;
/** "Candidate N" numbers (CHECK employer_shortlist_items_number_chk). */
export const MAX_NUMBER = 999;
/** The token's own hard limit from when the link was issued: extending past it needs "Share again" (a new link). */
export const LINK_MAX_DAYS = 90;
/** Choices in the share and extend forms. */
export const LINK_DAY_OPTIONS = [3, 7, 14, 30, 60, 90] as const;
/** Setting employer_shortlists.link_days: default and allowed range (also in the settings catalogue). */
export const LINK_DAYS = { default: 14, min: 1, max: LINK_MAX_DAYS } as const;
/** An open from the same pseudonymous IP within this many minutes is not counted again. */
export const OPEN_DEDUPE_MINUTES = 30;
/** Rows in the staff activity list. */
export const ACTIVITY_LIMIT = 50;
/** One "answered" alert per shortlist per this many minutes (a double submit does not alert twice). */
export const ANSWER_ALERT_BUCKET_MINUTES = 10;

/** Rate limits: [requests, window in seconds]. */
export const RATE_LIMITS = {
  page: [120, 3600],
  answerPerIp: [20, 3600],
  answerPerShortlist: [30, 24 * 3600],
  employerPdf: [30, 3600],
  staffPdf: [60, 3600],
  email: [5, 24 * 3600],
} as const satisfies Record<string, readonly [number, number]>;

/** A link can be shared, extended or emailed only while the requirement is approved or in delivery. */
export const DELIVERING_STATUSES: readonly RequirementStatus[] = ["approved", "sourcing", "in_progress", "partially_filled"];
/** A filled, cancelled or closed requirement closes the employer's page; no new shortlists are made for it. */
export const CLOSED_REQUIREMENT_STATUSES: readonly RequirementStatus[] = ["filled", "cancelled", "closed"];

/** Resume-service requests whose resume never goes into the CV pack (the newest other one of the CV does). */
export const UNUSED_RESUME_STATUSES = ["cancelled"] as const satisfies readonly (typeof RESUME_REQUEST_STATUS_VALUES)[number][];

/** Field limits, the same as the CHECK constraints on the three tables. */
export const SHORTLIST_LIMITS = { title: 120, message: 1000, trade: 80, experience: 300, assessment: 300, note: 500, respondent: 120, token: 512, search: 100 } as const;

/** Shown wherever staff write texts the employer reads. */
export const NO_CONTACT_HINT = "Do not write names, phone numbers, emails or addresses in these boxes: the employer reads them.";

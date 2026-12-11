/**
 * Employer interviewer score sheets: labels, value lists, paths and fixed limits (client-safe: the staff pages, the
 * employer pages, the schemas and the services share them). Decision values are the interview-day results
 * (SLOT_BOOKING_OUTCOMES), shown to the employer as Selected / Hold / Not selected, so applying one is a direct call to
 * the bookings service.
 */
import type { FeatureKey } from "@/config/features";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { SlotBookingOutcome } from "@/db/schema/bookings";
import type { InterviewScoreCriterion, InterviewScoreSource } from "@/db/schema/interview-scores";
import { BOOKINGS_ADMIN_PATH, BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";

export type ScoreTone = "neutral" | "info" | "success" | "warning" | "danger";

export const SCORES_FEATURE = "ops.interview_scores" as const satisfies FeatureKey;
/** Score sheets live on interview days, so every surface needs that switch too. */
export const INTERVIEW_DAYS_FEATURE = "ops.interview_days" as const satisfies FeatureKey;
export const SCORES_FEATURES = [SCORES_FEATURE, INTERVIEW_DAYS_FEATURE] as const satisfies readonly FeatureKey[];

/** The interview day page's permission: set up, share, view, print, type in paper sheets and apply results. */
export const SCORES_PERMISSION = BOOKINGS_PERMISSION;
/** Employer Portal members who may score (the same permission as ATS interviews). */
export const PORTAL_PERMISSION = "employer.interviews.manage" as const;
/** The Employer Portal requirement pages (where the score sheets card is). Hiring Managers and Recruiters lack it. */
export const PORTAL_REQUIREMENTS_PERMISSION = "employer.requirements.manage" as const;

export const scoresAdminPath = (slotId: string) => `${BOOKINGS_ADMIN_PATH}/${slotId}/scores`;
export const scoresPrintPath = (slotId: string, blank: boolean) => `${scoresAdminPath(slotId)}/print${blank ? "?blank=1" : ""}`;
export const portalSheetPath = (requirementId: string, sheetId: string) => `/employer/requirements/${requirementId}/interview-scores/${sheetId}`;

/** The criteria staff pick from (labels fixed, so results stay comparable across days); custom ones are typed. */
export const CRITERIA_LIBRARY = [
  { key: "trade_skill", label: "Trade skill" },
  { key: "safety", label: "Safety" },
  { key: "experience", label: "Relevant experience" },
  { key: "communication", label: "Communication" },
  { key: "attitude", label: "Attitude and discipline" },
] as const satisfies readonly InterviewScoreCriterion[];
export type LibraryCriterionKey = (typeof CRITERIA_LIBRARY)[number]["key"];
export const LIBRARY_KEYS = CRITERIA_LIBRARY.map((c) => c.key) as LibraryCriterionKey[];
export const CUSTOM_KEYS = ["custom_1", "custom_2", "custom_3"] as const;
export const CRITERION_KEYS: readonly string[] = [...LIBRARY_KEYS, ...CUSTOM_KEYS];

/** CHECK interview_score_sheets_criteria_chk: 1 to 8 criteria. */
export const MAX_CRITERIA = 8;
export const MAX_CUSTOM = CUSTOM_KEYS.length;

export const SCORE_VALUES = [1, 2, 3, 4, 5] as const;
export const SCORE_LABELS = { 1: "Poor", 2: "Fair", 3: "Good", 4: "Very good", 5: "Excellent" } as const satisfies Record<(typeof SCORE_VALUES)[number], string>;

export const DECISION_LABELS = { selected: "Selected", waitlisted: "Hold", not_selected: "Not selected" } as const satisfies Record<SlotBookingOutcome, string>;
export const DECISION_TONE = { selected: "success", waitlisted: "warning", not_selected: "neutral" } as const satisfies Record<SlotBookingOutcome, ScoreTone>;
export const DECISION_VALUES = Object.keys(DECISION_LABELS) as [SlotBookingOutcome, ...SlotBookingOutcome[]];

export const SOURCE_LABELS = { employer_link: "Employer (link)", employer_portal: "Employer Portal", staff: "Typed in by staff" } as const satisfies Record<InterviewScoreSource, string>;

/** What the employer's link does now (expired is derived from expiresAt, cancelled from the day). */
export type SheetState = "draft" | "live" | "expired" | "stopped" | "cancelled";
export const SHEET_STATE_LABELS = {
  draft: "Not shared yet",
  live: "Link open",
  expired: "Link expired",
  stopped: "Link stopped",
  cancelled: "Day cancelled",
} as const satisfies Record<SheetState, string>;
export const SHEET_STATE_TONE = { draft: "neutral", live: "success", expired: "warning", stopped: "neutral", cancelled: "danger" } as const satisfies Record<SheetState, ScoreTone>;

/** Whether a person's employer decision still needs applying to the booking's result. */
export type ApplyState = "none" | "apply" | "changed" | "done";

/** The token's own hard limit after it was issued. */
export const LINK_MAX_DAYS = 30;
/** Setting interview_scores.link_days_after (also bounded in the settings catalogue). */
export const LINK_DAYS_AFTER = { default: 3, min: 0, max: 14 } as const;
/** Setting interview_scores.keep_months. */
export const KEEP_MONTHS = { default: 24, min: 3, max: 120 } as const;
/** "Candidate N" numbers (CHECK interview_scores_number_chk). */
export const MAX_NUMBER = 999;
/** An open from the same pseudonymous IP within this many minutes is not counted again. */
export const OPEN_DEDUPE_MINUTES = 30;
/** One staff alert per sheet per this many minutes (a panel scoring 30 people sends one or two). */
export const ALERT_BUCKET_MINUTES = 10;
/** Decisions waiting to be applied are listed for interview days in the last this many days. */
export const UNAPPLIED_DAYS = 30;

/** Rate limits: [requests, window in seconds]. */
export const RATE_LIMITS = {
  page: [60, 600],
  savePerIp: [120, 3600],
  savePerSheet: [300, 3600],
} as const satisfies Record<string, readonly [number, number]>;

/** Field limits, the same as the CHECK constraints. */
export const SCORE_LIMITS = { note: 500, interviewer: 120, criterionLabel: 60 } as const;

/** "Also move the CV to Selected" only from these stages (never backwards from medical, visa, travel…). */
export const CV_MOVE_FROM: readonly CvSubmissionStatus[] = ["received", "contacted", "trade_test", "on_hold"];

/** Shown on every employer page and sheet. */
export const EMPLOYER_PRIVACY_LINE = "Your scores are shared only with Venkat Sai Global staff, never with the workers.";
export const NO_FEES_LINE = "Venkat Sai Global never charges workers a placement fee.";
export const SCALE_HINT = "Score each person from 1 (poor) to 5 (excellent).";

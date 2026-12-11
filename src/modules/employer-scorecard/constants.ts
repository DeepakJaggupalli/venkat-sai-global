/**
 * Employer scorecard labels, value lists and limits (client-safe: pages, components, rules and queries share them).
 * The signal is advice for staff only. It is worked out live from our own records and never stored.
 */
import type { Tone } from "@/components/shared/tones";
import type { FeatureKey } from "@/config/features";
import type { SettingKey } from "@/config/settings";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { HelpRequestKind } from "@/db/schema/help-requests";
import type { PlacementStatus } from "@/db/schema/recruitment";

const keysOf = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as [T, ...T[]];

export const EMPLOYER_SCORECARD_PATH = "/admin/employer-scorecard";

/** Concern first. "Not enough history" is used instead of calling an employer Good without a placement. */
export const SIGNAL_LABELS = { concern: "Concern", watch: "Watch", good: "Good", no_history: "Not enough history" } as const;
export type ScorecardSignal = keyof typeof SIGNAL_LABELS;
export const SCORECARD_SIGNALS = keysOf(SIGNAL_LABELS);
export const SIGNAL_TONE = { concern: "danger", watch: "warning", good: "success", no_history: "neutral" } as const satisfies Record<ScorecardSignal, Tone>;
/** Higher sorts first when the list is sorted by signal (descending). */
export const SIGNAL_RANK = { concern: 3, watch: 2, good: 1, no_history: 0 } as const satisfies Record<ScorecardSignal, number>;

/** Tabs of the list page: every employer, then one tab per signal. */
export const SCORECARD_TAB_LABELS = { all: "All", ...SIGNAL_LABELS } as const;
export type ScorecardTab = keyof typeof SCORECARD_TAB_LABELS;
export const SCORECARD_TABS = keysOf(SCORECARD_TAB_LABELS);

/** Sort keys of the list (whitelisted with parseSort). */
export const SCORECARD_SORTS = ["signal", "name", "placed", "lastPlaced", "problems"] as const;
export type ScorecardSort = (typeof SCORECARD_SORTS)[number];

/**
 * Where the records come from. Each follows its own switch (SOURCE_FEATURES); a source that is off is left out of the
 * page, the rule and its text. Requirements and invoices are core records and always count.
 */
export const SCORECARD_SOURCE_LABELS = {
  watch: "Employer watch list",
  help: "Help requests",
  contract: "Contract checks",
  checkin: "Safety check-ins",
  salary: "Salary checks",
  feedback: "Employer feedback",
  reviews: "Reviews from workers",
  returns: "Returning workers",
} as const;
export type ScorecardSource = keyof typeof SCORECARD_SOURCE_LABELS;
export const SCORECARD_SOURCES = keysOf(SCORECARD_SOURCE_LABELS);

/** Switches each source needs (all of them). Contract and salary checks are asked through the safety check-ins. */
export const SOURCE_FEATURES = {
  watch: ["ops.employer_watch"],
  help: ["ops.help_requests"],
  contract: ["ops.worker_checkins", "ops.contract_checks"],
  checkin: ["ops.worker_checkins"],
  salary: ["ops.worker_checkins", "ops.salary_checks"],
  feedback: ["ops.employer_feedback"],
  reviews: ["site.worker_reviews"],
  returns: ["ops.returning_workers"],
} as const satisfies Record<ScorecardSource, readonly FeatureKey[]>;

/** Sources whose records can make a worker "a worker with a problem" (each worker counts once across them). */
export const PROBLEM_SOURCES = ["help", "contract", "checkin", "salary"] as const satisfies readonly ScorecardSource[];
/** Sources that can change the signal; the others (feedback, reviews, returns) are shown for information only. */
export const SIGNAL_SOURCES = ["watch", ...PROBLEM_SOURCES] as const satisfies readonly ScorecardSource[];

/**
 * Help request kinds that are about the employer. Health, other and lost contact are not necessarily the employer's
 * doing, so they never count (rules.test.ts lists them, so the decision stays visible when a kind is added).
 */
export const EMPLOYER_PROBLEM_HELP_KINDS = ["unsafe", "salary", "passport", "conditions"] as const satisfies readonly HelpRequestKind[];

/** A placement through the hiring pipeline counts as "placed" once the worker joined. */
export const PLACED_PIPELINE_STATUSES = ["joined", "completed", "replacement_required"] as const satisfies readonly PlacementStatus[];
export const IN_PROGRESS_PIPELINE_STATUSES = ["pending_joining", "mobilising"] as const satisfies readonly PlacementStatus[];
/** Send your CV journeys on the way to the employer (Departed counts as placed). */
export const IN_PROGRESS_CV_STATUSES = ["selected", "medical", "visa", "ticket"] as const satisfies readonly CvSubmissionStatus[];

/** Defaults and bounds of the four settings (Settings, Recruitment); rules.test.ts keeps them equal to the catalogue. */
export const SCORECARD_DEFAULTS = { lookbackMonths: 24, concernWorkers: 3, overdueWatchDays: 30, overdueConcernDays: 90 } as const;
export const SCORECARD_BOUNDS = {
  lookbackMonths: { min: 3, max: 120 },
  concernWorkers: { min: 2, max: 50 },
  overdueWatchDays: { min: 1, max: 365 },
  overdueConcernDays: { min: 2, max: 730 },
} as const satisfies Record<keyof typeof SCORECARD_DEFAULTS, { min: number; max: number }>;
export const SCORECARD_SETTING_KEYS = {
  lookbackMonths: "employer_scorecard.lookback_months",
  concernWorkers: "employer_scorecard.concern_workers",
  overdueWatchDays: "employer_scorecard.overdue_watch_days",
  overdueConcernDays: "employer_scorecard.overdue_concern_days",
} as const satisfies Record<keyof typeof SCORECARD_DEFAULTS, SettingKey>;

/** employers: most employers on the list; recent: latest rows per detail list; reviews: latest texts shown. */
export const SCORECARD_LIMITS = { employers: 2000, pageSize: 50, maxPageSize: 100, recent: 10, requirements: 15, reviews: 3, watchHistory: 50 } as const;

/**
 * Employer watch list labels and value lists (client-safe: forms, badges, banners and services share them).
 * Value lists are derived from the label maps; `satisfies` keeps them identical to the schema enums
 * (src/db/schema/employer-watch.ts, checked again in rules.test.ts).
 */
import type { EmployerWatchLevel, EmployerWatchReason, EmployerWatchSource } from "@/db/schema/employer-watch";

const keysOf = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as [T, ...T[]];

export const EMPLOYER_WATCH_PATH = "/admin/employer-watch";

export const WATCH_LEVEL_LABELS = { watch: "Watch", do_not_send: "Do not send" } as const satisfies Record<EmployerWatchLevel, string>;
export const WATCH_LEVEL_TONE = { watch: "warning", do_not_send: "danger" } as const satisfies Record<EmployerWatchLevel, "warning" | "danger">;
/** Higher wins when an employer has several active flags. */
export const WATCH_LEVEL_RANK = { watch: 1, do_not_send: 2 } as const satisfies Record<EmployerWatchLevel, number>;
export const WATCH_LEVELS = keysOf(WATCH_LEVEL_LABELS);

export const WATCH_REASON_LABELS = {
  late_pay: "Late pay",
  unpaid_wages: "Unpaid wages",
  contract_switching: "Contract switching (different job or pay)",
  poor_accommodation: "Poor accommodation",
  unsafe_work: "Unsafe work",
  abuse: "Abuse or harassment",
  other: "Other",
} as const satisfies Record<EmployerWatchReason, string>;
export const WATCH_REASONS = keysOf(WATCH_REASON_LABELS);

export const WATCH_SOURCE_LABELS = {
  staff: "Staff report",
  checkin: "Worker's check-in",
  help_request: "Worker's help request",
} as const satisfies Record<EmployerWatchSource, string>;
export const WATCH_SOURCES = keysOf(WATCH_SOURCE_LABELS);

/** What an "Allow anyway" covers: one requirement, one worker in the hiring pipeline, or one CV. */
export const WATCH_SUBJECT_NOUNS = { requirement: "this requirement", candidate: "this worker", cv_submission: "this worker" } as const;
export type WatchSubjectKind = keyof typeof WATCH_SUBJECT_NOUNS;
export const WATCH_SUBJECT_KINDS = keysOf(WATCH_SUBJECT_NOUNS);

/** Tabs of the list page: active Do not send flags, active Watch flags, cleared flags (history). */
export const WATCH_TAB_LABELS = { do_not_send: "Do not send", watch: "Watch", cleared: "Cleared" } as const;
export type WatchTab = keyof typeof WATCH_TAB_LABELS;
export const WATCH_TABS = keysOf(WATCH_TAB_LABELS);

/** Limits shared by the zod schemas and the database CHECKs. */
export const WATCH_DETAILS_MAX = 1000;
export const WATCH_REASON_TEXT_MAX = 500;

/** Error code thrown by the do-not-send guard (staff actions only). */
export const DO_NOT_SEND_CODE = "employer_do_not_send";

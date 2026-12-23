/**
 * Care after flying: the kinds, which questions each check-in asks and the English admin words (client-safe: types
 * only from the schema, no server imports). Worker-facing words live in the `worker-care` catalogue (en/hi/te); the
 * classic check-in words stay in `checkin`.
 */
import type { FeatureKey } from "@/config/features";
import type { SettingKey } from "@/config/settings";
import type { CareCheckinKind } from "@/db/schema/worker-checkins";

/** The worker's private check-in page (the code is the credential). */
export function checkinPath(code: string): string {
  return `/checkin/${code}`;
}

/** The yes / no questions a check-in can ask (column names in worker_checkins). */
export type CheckinQuestion = "reachedSafely" | "accommodationOk" | "paidOnTime" | "treatedWell";

/** In the order they are made after travel. */
export const CARE_KINDS_IN_ORDER = ["arrival", "month_1", "month_3", "month_6"] as const satisfies readonly CareCheckinKind[];

export const CARE_KIND_LABELS: Record<CareCheckinKind, string> = {
  arrival: "Arrival",
  month_1: "Month 1",
  month_3: "Month 3",
  month_6: "Month 6",
};

/** Each kind's own switch (parent care.after_flying). */
export const CARE_KIND_FEATURES: Record<CareCheckinKind, FeatureKey> = {
  arrival: "care.arrival",
  month_1: "care.month_1",
  month_3: "care.month_3",
  month_6: "care.month_6",
};

/** Each kind's day after travel (Settings, Care after flying). */
export const CARE_KIND_DAY_SETTINGS = {
  arrival: "care.arrival_day",
  month_1: "care.month1_day",
  month_3: "care.month3_day",
  month_6: "care.month6_day",
} as const satisfies Record<CareCheckinKind, SettingKey>;

const CLASSIC_QUESTIONS: readonly CheckinQuestion[] = ["reachedSafely", "paidOnTime", "treatedWell"];

/**
 * The questions a check-in asks: classic (no kind) the three as always; arrival "reached safely" and, when switched on,
 * "accommodation OK"; month 1, 3 and 6 "safe and well", accommodation, salary on time and treated well.
 */
export function checkinQuestions(kind: CareCheckinKind | null, askAccommodation: boolean): CheckinQuestion[] {
  if (!kind) return [...CLASSIC_QUESTIONS];
  const accommodation: CheckinQuestion[] = askAccommodation ? ["accommodationOk"] : [];
  if (kind === "arrival") return ["reachedSafely", ...accommodation];
  return ["reachedSafely", ...accommodation, "paidOnTime", "treatedWell"];
}

/** Month check-ins ask about the salary (and may link to the salary question). */
export function isMonthKind(kind: CareCheckinKind | null): boolean {
  return kind !== null && kind !== "arrival";
}

/** Admin filter on /admin/checkins: all, the classic check-ins, or one care kind. */
export const CHECKIN_KIND_FILTERS = [
  { key: "all", label: "All kinds" },
  { key: "classic", label: "Classic" },
  ...CARE_KINDS_IN_ORDER.map((k) => ({ key: k, label: CARE_KIND_LABELS[k] })),
] as const;
export type CheckinKindFilter = "all" | "classic" | CareCheckinKind;

export function parseKindFilter(value: string | undefined): CheckinKindFilter {
  return CHECKIN_KIND_FILTERS.find((f) => f.key === value)?.key ?? "all";
}

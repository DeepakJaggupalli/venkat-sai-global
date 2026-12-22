import type { Tone } from "@/components/shared/tones";
import { PARTNER_REFERRAL_OUTCOME_LABELS, PARTNER_REFERRAL_OUTCOME_TONES } from "@/modules/partner-trust/labels";
import { PARTNER_REFERRAL_OUTCOMES, type PartnerReferralOutcome } from "@/modules/partner-trust/rules";

/**
 * Stages of a submitted candidate on the Partner Portal (client-safe, pure). The stage itself is partner trust's
 * deriveReferralOutcome: this file only orders it for the stage strip and names it for partners.
 */

export type TrackerStage = PartnerReferralOutcome;

/** Every stage, in the order of the counts row and the filter. */
export const TRACKER_STAGES: readonly TrackerStage[] = PARTNER_REFERRAL_OUTCOMES;

/** The main road, from submission to travel. */
export const TRACKER_STEPS = ["submitted", "applied", "interviewed", "selected", "departed"] as const satisfies readonly TrackerStage[];
type MainStep = (typeof TRACKER_STEPS)[number];

/** Short names of the steps on the strip. */
const STEP_LABELS: Record<MainStep, string> = {
  submitted: "Submitted",
  applied: "Applied",
  interviewed: "Interviewed",
  selected: "Selected",
  departed: "Departed",
};

/** What each stage means, for the counts row and the "How the stages work" list. */
export const TRACKER_STAGE_HINTS: Record<TrackerStage, string> = {
  submitted: "Venkat Sai has not decided on the submission yet",
  not_accepted: "Not taken forward by Venkat Sai",
  withdrawn: "Your agency withdrew the submission",
  applied: "Accepted by Venkat Sai, so an application was made",
  interviewed: "Reached the interview stage or later",
  not_selected: "The application closed without a selection",
  selected: "Placed with an employer",
  departed: "Travelled to the job",
};

export function trackerStageLabel(stage: TrackerStage): string {
  return PARTNER_REFERRAL_OUTCOME_LABELS[stage];
}

export function trackerStageTone(stage: TrackerStage): Tone {
  return PARTNER_REFERRAL_OUTCOME_TONES[stage];
}

export function isTrackerStage(value: unknown): value is TrackerStage {
  return typeof value === "string" && (TRACKER_STAGES as readonly string[]).includes(value);
}

export const TRACKER_STAGE_OPTIONS = TRACKER_STAGES.map((stage) => ({ value: stage, label: trackerStageLabel(stage) }));

export type StripStep = {
  key: string;
  label: string;
  state: "done" | "current" | "upcoming";
  /** The road ended here (not accepted, withdrawn or not selected). */
  ended: boolean;
};

/**
 * The strip of one candidate: the main steps reached are done, the stage now is current, the rest are upcoming. A
 * stage off the main road (not accepted, withdrawn, not selected) ends the strip after the last step reached.
 */
export function stageStrip(stage: TrackerStage, interviewed = false): StripStep[] {
  const main = (TRACKER_STEPS as readonly string[]).indexOf(stage);
  if (main >= 0) {
    return TRACKER_STEPS.map((key, i) => ({ key, label: STEP_LABELS[key], state: i < main ? "done" : i === main ? "current" : "upcoming", ended: false }));
  }
  // Last main step reached before the road ended.
  const reached = stage === "not_selected" ? (interviewed ? 2 : 1) : 0;
  return [
    ...TRACKER_STEPS.slice(0, reached + 1).map((key) => ({ key, label: STEP_LABELS[key], state: "done" as const, ended: false })),
    { key: stage, label: trackerStageLabel(stage), state: "current", ended: true },
  ];
}

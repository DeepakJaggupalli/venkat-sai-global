/**
 * Candidate pipeline board per requirement (ops.requirement_pipeline): the six columns, English staff labels and the
 * pure mapping rules (client-safe: type-only schema imports). The board adds no status: every column is read from
 * an existing record (CV status, interview-day booking result, application stage category, mobilisation record or
 * the medical and visa tracker), and every move calls an existing service.
 */
import type { PlatformPermission } from "@/config/permissions";
import type { SlotBookingOutcome } from "@/db/schema/bookings";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { MobilisationStatus, PlacementStatus, WorkflowStageCategory } from "@/db/schema/recruitment";
import type { TravelTrackStep } from "@/db/schema/travel-steps";

export const PIPELINE_FEATURE = "ops.requirement_pipeline" as const;
export const PIPELINE_MOVES_FEATURE = "ops.requirement_pipeline_moves" as const;
/** Open the board: the requirement and the workers' names. */
export const PIPELINE_VIEW_PERMISSIONS = ["requirements.view", "candidates.view"] as const satisfies readonly PlatformPermission[];
export const CV_MOVE_PERMISSION = "candidates.manage" as const satisfies PlatformPermission;
export const APPLICATION_MOVE_PERMISSION = "recruitment.manage" as const satisfies PlatformPermission;

export const MAX_CARDS_SETTING = "requirement_pipeline.max_cards" as const;
/** Same bounds as the settings catalog (used when a stored value is out of range). */
export const MAX_CARDS_DEFAULT = 300;
export const MAX_CARDS_MIN = 50;
export const MAX_CARDS_MAX = 1000;
/** Longest note to the worker a move may carry (the CV page's own limit). */
export const MOVE_NOTE_MAX = 500;

export function requirementPipelinePath(requirementId: string): string {
  return `/admin/requirements/${requirementId}/pipeline`;
}

/** A setting value kept inside the catalog bounds. */
export function clampMaxCards(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : MAX_CARDS_DEFAULT;
  return Math.min(MAX_CARDS_MAX, Math.max(MAX_CARDS_MIN, n));
}

// ---------------------------------------------------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------------------------------------------------

export const PIPELINE_STAGES = ["shortlisted", "interviewed", "selected", "medical", "visa", "travelled"] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const PIPELINE_STAGE_LABELS = {
  shortlisted: "Shortlisted",
  interviewed: "Interviewed",
  selected: "Selected",
  medical: "Medical",
  visa: "Visa",
  travelled: "Travelled",
} as const satisfies Record<PipelineStage, string>;

/** What puts someone in each column (the empty state of the column says it). */
export const PIPELINE_STAGE_HINTS = {
  shortlisted: "People on this requirement's shortlists, and shortlisted applications to its jobs.",
  interviewed: "People booked on this requirement's interview days, and applications at the interview stage.",
  selected: "CVs at Selected, interview results marked Selected, and applications selected or with an offer.",
  medical: "CVs at Medical, and placements whose medical is not done yet.",
  visa: "CVs at Visa or Ticket, and placements at visa, emigration clearance or ticket.",
  travelled: "CVs at Departed, and placements that travelled or joined.",
} as const satisfies Record<PipelineStage, string>;

export const PIPELINE_SOURCES = ["cv", "profile"] as const;
export type PipelineSource = (typeof PIPELINE_SOURCES)[number];
/** Cards from a booking that matched no CV or profile have the "booking" kind (no source filter value). */
export type PipelineCardKind = PipelineSource | "booking";

export const PIPELINE_SOURCE_LABELS = { cv: "Website CV", profile: "People Portal profile" } as const satisfies Record<PipelineSource, string>;

export function stageRank(stage: PipelineStage): number {
  return PIPELINE_STAGES.indexOf(stage);
}

/** The furthest of the given stages (one card per person: the furthest stage wins). */
export function furthestStage(stages: readonly PipelineStage[]): PipelineStage | null {
  let best: PipelineStage | null = null;
  for (const s of stages) if (!best || stageRank(s) > stageRank(best)) best = s;
  return best;
}

// ---------------------------------------------------------------------------------------------------------------------
// Website CVs (cv_submissions)
// ---------------------------------------------------------------------------------------------------------------------

/** CV stages that mean "not going ahead" (hidden unless the filter asks for them). */
export const CV_CLOSED_STATUSES = ["not_suitable", "on_hold"] as const satisfies readonly CvSubmissionStatus[];

export function isClosedCvStatus(status: CvSubmissionStatus): boolean {
  return (CV_CLOSED_STATUSES as readonly string[]).includes(status);
}

/**
 * The column a CV status gives on its own. Received, contacted and trade test give none (the shortlist or the
 * interview day places the card); not suitable and on hold give none either (see isClosedCvStatus).
 */
export function cvStatusStage(status: CvSubmissionStatus): PipelineStage | null {
  switch (status) {
    case "selected":
      return "selected";
    case "medical":
      return "medical";
    case "visa":
    case "ticket":
      return "visa";
    case "departed":
      return "travelled";
    default:
      return null;
  }
}

/** The CV status a board move sets for each target column (Travelled is the CV stage Departed). */
const CV_MOVE_FROM: Record<CvSubmissionStatus, { to: PipelineStage; status: CvSubmissionStatus } | null> = {
  received: { to: "selected", status: "selected" },
  contacted: { to: "selected", status: "selected" },
  trade_test: { to: "selected", status: "selected" },
  selected: { to: "medical", status: "medical" },
  medical: { to: "visa", status: "visa" },
  visa: { to: "travelled", status: "departed" },
  ticket: { to: "travelled", status: "departed" },
  departed: null,
  not_suitable: null,
  on_hold: null,
};

/** The one forward move a CV card offers (through setCvSubmissionStatus), or null. */
export function cvNextMove(status: CvSubmissionStatus): { to: PipelineStage; status: CvSubmissionStatus } | null {
  return CV_MOVE_FROM[status];
}

// ---------------------------------------------------------------------------------------------------------------------
// Interview days (slot_bookings on booking_slots of kind interview)
// ---------------------------------------------------------------------------------------------------------------------

/** A booking on the requirement's interview day: Interviewed, or Selected once the result says so. */
export function bookingStage(outcome: SlotBookingOutcome | null): PipelineStage {
  return outcome === "selected" ? "selected" : "interviewed";
}

// ---------------------------------------------------------------------------------------------------------------------
// Applications (People Portal profiles) and their placement
// ---------------------------------------------------------------------------------------------------------------------

export const CLOSED_APPLICATION_CATEGORIES = ["closed", "rejected", "withdrawn"] as const satisfies readonly WorkflowStageCategory[];

export function isClosedApplicationCategory(category: WorkflowStageCategory): boolean {
  return (CLOSED_APPLICATION_CATEGORIES as readonly string[]).includes(category);
}

/** Stage keys of the default workflow the board reads and moves to (with their category as the fallback). */
const SHORTLISTED_KEY = "shortlisted";
const SELECTED_KEY = "selected";

/**
 * The column of an application from its stage: shortlisted (the Shortlisted stage, the shortlist flag, or an
 * assessment), interview, decision (Selected, else still Interviewed), offer and pre-joining (Selected until a
 * mobilisation record says more), joined (Travelled). New and screening applications give none: they stay on the
 * application pipeline until someone shortlists them. Closed categories give none (see isClosedApplicationCategory).
 */
export function applicationStage(stage: { category: WorkflowStageCategory; key: string }, isShortlisted: boolean): PipelineStage | null {
  switch (stage.category) {
    case "applied":
    case "screening":
      return stage.key === SHORTLISTED_KEY || isShortlisted ? "shortlisted" : null;
    case "assessment":
      return "shortlisted";
    case "interview":
      return "interviewed";
    case "decision":
      return stage.key === SELECTED_KEY ? "selected" : "interviewed";
    case "offer":
    case "pre_joining":
      return "selected";
    case "joined":
      return "travelled";
    default:
      return null;
  }
}

/** Where an application board move goes: the default workflow's stage key, else the first stage of the category. */
export type ApplicationMoveTarget = { to: PipelineStage; stageKey: string; category: WorkflowStageCategory };

/**
 * The one forward move an application card offers (through the recruitment transition): Shortlisted to the interview
 * stage, Interviewed to Selected. From Selected on, medical, visa and travel are updated on the mobilisation record.
 */
export function applicationNextMove(stage: PipelineStage | null): ApplicationMoveTarget | null {
  if (stage === "shortlisted") return { to: "interviewed", stageKey: "interview_scheduled", category: "interview" };
  if (stage === "interviewed") return { to: "selected", stageKey: SELECTED_KEY, category: "decision" };
  return null;
}

/** Mobilisation statuses after the worker left. */
const TRAVELLED_MOBILISATION_STATUSES: readonly MobilisationStatus[] = ["departed", "arrived", "completed"];

/**
 * The column of a placement: travelled once the mobilisation says so (or the placement joined), else the current
 * tracker step (medical, or visa for visa, stamping, emigration and ticket). Null when it was cancelled.
 */
export function placementStage(placementStatus: PlacementStatus, mobilisationStatus: MobilisationStatus | null, step: TravelTrackStep | null): PipelineStage | null {
  if (placementStatus === "cancelled" || mobilisationStatus === "cancelled") return null;
  if (placementStatus === "joined" || placementStatus === "completed") return "travelled";
  if (mobilisationStatus && TRAVELLED_MOBILISATION_STATUSES.includes(mobilisationStatus)) return "travelled";
  if (!mobilisationStatus || !step) return "selected";
  return travelStepStage(step);
}

/** Medical, or Visa for every later step (the CV's Ticket stage shows as a badge in the Visa column). */
export function travelStepStage(step: TravelTrackStep): PipelineStage {
  return step === "medical" ? "medical" : "visa";
}

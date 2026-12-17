/**
 * Medical and visa tracker (ops.medical_visa_tracker): value lists, English staff labels and the pure rules
 * (client-safe: type-only schema imports, so forms and badges can use them without pulling Drizzle into the bundle).
 *
 * Two tracks share one vocabulary: website CVs (cv_travel_steps, edited here) and People Portal placements
 * (mobilisation_records, read here and edited only on /admin/mobilisation/<id>). The current step is the first step
 * that is not done; "not required" counts as done.
 */
import type { Tone } from "@/components/shared/tones";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { EmigrationClearanceStatus, MobilisationMedicalStatus, MobilisationStatus, MobilisationVisaStatus } from "@/db/schema/recruitment";
import type { TravelMedicalStatus, TravelStampingStatus, TravelTicketStatus, TravelTrackStep, TravelVisaStatus } from "@/db/schema/travel-steps";
import { CV_TRAVEL_STATUSES } from "@/modules/travel-documents/rules";

export const MEDICAL_VISA_PATH = "/admin/medical-visa";
export const MEDICAL_VISA_FEATURE = "ops.medical_visa_tracker" as const;
/** Edit the steps and open the board (the mobilisation permission, as for placements). */
export const TRAVEL_STEPS_PERMISSION = "recruitment.mobilisation" as const;
export const STUCK_DAYS_SETTING = "medical_visa.stuck_days" as const;
/** Same bounds as the settings catalog (used when a stored value is out of range). */
export const STUCK_DAYS_DEFAULT = 10;
export const STUCK_DAYS_MIN = 2;
export const STUCK_DAYS_MAX = 60;

export const TRAVEL_MEDICAL_VALUES = ["pending", "scheduled", "fit", "unfit", "repeat", "not_required"] as const satisfies readonly TravelMedicalStatus[];
export const TRAVEL_VISA_VALUES = ["not_started", "applied", "approved", "rejected", "not_required"] as const satisfies readonly TravelVisaStatus[];
export const TRAVEL_STAMPING_VALUES = ["not_started", "submitted", "stamped", "not_required"] as const satisfies readonly TravelStampingStatus[];
export const TRAVEL_EMIGRATION_VALUES = ["not_assessed", "not_required", "pending", "applied", "granted", "rejected"] as const satisfies readonly EmigrationClearanceStatus[];
export const TRAVEL_TICKET_VALUES = ["not_booked", "booked", "not_required"] as const satisfies readonly TravelTicketStatus[];
export const TRAVEL_STEP_VALUES = ["medical", "visa", "stamping", "emigration", "ticket", "ready"] as const satisfies readonly TravelTrackStep[];
/** The steps a worker goes through (ready is the end state, not a step). */
export const TRAVEL_WORK_STEPS = ["medical", "visa", "stamping", "emigration", "ticket"] as const satisfies readonly TravelTrackStep[];
export type TravelWorkStep = (typeof TRAVEL_WORK_STEPS)[number];

export const TRAVEL_STEP_LABELS = {
  medical: "Medical",
  visa: "Visa",
  stamping: "Visa stamping",
  emigration: "Emigration clearance (eMigrate)",
  ticket: "Ticket",
  ready: "Ready to travel",
} as const satisfies Record<TravelTrackStep, string>;

export const TRAVEL_MEDICAL_LABELS = {
  pending: "Not booked yet",
  scheduled: "Appointment booked",
  fit: "Fit",
  unfit: "Unfit",
  repeat: "Repeat test asked",
  not_required: "Not required",
} as const satisfies Record<TravelMedicalStatus, string>;

export const TRAVEL_VISA_LABELS = {
  not_started: "Not applied yet",
  applied: "Applied",
  approved: "Approved",
  rejected: "Rejected",
  not_required: "Not required",
} as const satisfies Record<TravelVisaStatus, string>;

export const TRAVEL_STAMPING_LABELS = {
  not_started: "Not sent yet",
  submitted: "Passport submitted",
  stamped: "Stamped",
  not_required: "Not required",
} as const satisfies Record<TravelStampingStatus, string>;

export const TRAVEL_EMIGRATION_LABELS = {
  not_assessed: "Not checked yet",
  not_required: "Not required (ECNR)",
  pending: "Pending",
  applied: "Applied on eMigrate",
  granted: "Granted",
  rejected: "Rejected",
} as const satisfies Record<EmigrationClearanceStatus, string>;

export const TRAVEL_TICKET_LABELS = {
  not_booked: "Not booked yet",
  booked: "Booked",
  not_required: "Not required",
} as const satisfies Record<TravelTicketStatus, string>;

export type TravelStepStatuses = {
  medicalStatus: TravelMedicalStatus;
  visaStatus: TravelVisaStatus;
  stampingStatus: TravelStampingStatus;
  emigrationStatus: EmigrationClearanceStatus;
  ticketStatus: TravelTicketStatus;
};

/** A new CV row before its first save (the column defaults). */
export const TRAVEL_STEP_DEFAULTS: TravelStepStatuses = {
  medicalStatus: "pending",
  visaStatus: "not_started",
  stampingStatus: "not_started",
  emigrationStatus: "not_assessed",
  ticketStatus: "not_booked",
};

/** Whether each step of a CV row is done ("not required" counts as done). */
export function doneSteps(row: TravelStepStatuses): Record<TravelWorkStep, boolean> {
  return {
    medical: row.medicalStatus === "fit" || row.medicalStatus === "not_required",
    visa: row.visaStatus === "approved" || row.visaStatus === "not_required",
    stamping: row.stampingStatus === "stamped" || row.stampingStatus === "not_required",
    emigration: row.emigrationStatus === "granted" || row.emigrationStatus === "not_required",
    ticket: row.ticketStatus === "booked" || row.ticketStatus === "not_required",
  };
}

/** The first step not yet done, in order; "ready" when every step is done or not required. */
export function currentStepOf(row: TravelStepStatuses): TravelTrackStep {
  const done = doneSteps(row);
  return TRAVEL_WORK_STEPS.find((step) => !done[step]) ?? "ready";
}

export type TravelBlock = "medical_unfit" | "visa_rejected";

export const TRAVEL_BLOCK_LABELS = { medical_unfit: "Medical unfit", visa_rejected: "Visa rejected" } as const satisfies Record<TravelBlock, string>;

/** Unfit or visa rejected: shown as "Blocked"; the CV stage is never changed automatically. */
export function blockOf(row: Pick<TravelStepStatuses, "medicalStatus" | "visaStatus">): TravelBlock | null {
  if (row.medicalStatus === "unfit") return "medical_unfit";
  if (row.visaStatus === "rejected") return "visa_rejected";
  return null;
}

const DAY_MS = 86_400_000;

/** Whole days since an instant (never negative). */
export function daysSince(at: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - at.getTime()) / DAY_MS));
}

/** A setting value kept inside the catalog bounds. */
export function clampStuckDays(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : STUCK_DAYS_DEFAULT;
  return Math.min(STUCK_DAYS_MAX, Math.max(STUCK_DAYS_MIN, n));
}

/** The current step has not moved for more than `stuckDays` days (never for "ready"). */
export function isStuck(step: TravelTrackStep, since: Date, now: Date, stuckDays: number): boolean {
  return step !== "ready" && now.getTime() - since.getTime() > stuckDays * DAY_MS;
}

export function stepTone(step: TravelTrackStep): Tone {
  return step === "ready" ? "success" : "brand";
}

// ---------------------------------------------------------------------------------------------------------------------
// CV stage suggestions (a button for staff, never automatic)
// ---------------------------------------------------------------------------------------------------------------------

/** CV stages that show the card and accept edits: Selected to Ticket, and Departed (read back after travel). */
export const TRACKED_CV_STATUSES = [...CV_TRAVEL_STATUSES, "departed"] as const satisfies readonly CvSubmissionStatus[];

export function isTrackedCvStatus(status: CvSubmissionStatus): boolean {
  return (TRACKED_CV_STATUSES as readonly string[]).includes(status);
}

/** CV stages a suggestion may move to. */
export const SUGGESTED_CV_STATUSES = ["medical", "visa", "ticket"] as const satisfies readonly CvSubmissionStatus[];
export type SuggestedCvStatus = (typeof SUGGESTED_CV_STATUSES)[number];

const CV_ORDER: readonly CvSubmissionStatus[] = CV_TRAVEL_STATUSES;

/**
 * The CV stage that matches the tracker, when it is ahead of the CV: a booked (or repeat) medical → Medical; visa,
 * stamping or emigration → Visa; ticket or ready → Ticket. Nothing while blocked or outside Selected to Ticket.
 */
export function suggestedCvMove(cvStatus: CvSubmissionStatus, row: TravelStepStatuses): SuggestedCvStatus | null {
  const from = CV_ORDER.indexOf(cvStatus);
  if (from < 0 || blockOf(row)) return null;
  const step = currentStepOf(row);
  let target: SuggestedCvStatus | null;
  if (step === "medical") target = row.medicalStatus === "scheduled" || row.medicalStatus === "repeat" ? "medical" : null;
  else if (step === "ticket" || step === "ready") target = "ticket";
  else target = "visa";
  return target && CV_ORDER.indexOf(target) > from ? target : null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Placements (mobilisation_records): the same steps, read only
// ---------------------------------------------------------------------------------------------------------------------

export type PlacementStepInput = {
  status: MobilisationStatus;
  medicalStatus: MobilisationMedicalStatus;
  visaStatus: MobilisationVisaStatus;
  emigrationClearanceStatus: EmigrationClearanceStatus;
  travelDate: string | null;
};

/**
 * The current step of a placement's mobilisation. Mobilisation has no separate stamping status (an issued visa is
 * stamped), so stamping is never the step; the ticket is done once a travel date is set or travel is booked.
 */
export function placementStepOf(m: PlacementStepInput): TravelTrackStep {
  if (m.medicalStatus !== "fit" && m.medicalStatus !== "not_required") return "medical";
  if (m.visaStatus !== "approved" && m.visaStatus !== "issued" && m.visaStatus !== "not_required") return "visa";
  if (m.emigrationClearanceStatus !== "granted" && m.emigrationClearanceStatus !== "not_required") return "emigration";
  if (!m.travelDate && m.status !== "travel_booked") return "ticket";
  return "ready";
}

export function placementBlockOf(m: Pick<PlacementStepInput, "medicalStatus" | "visaStatus">): TravelBlock | null {
  if (m.medicalStatus === "unfit") return "medical_unfit";
  if (m.visaStatus === "rejected") return "visa_rejected";
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Board filters
// ---------------------------------------------------------------------------------------------------------------------

export const BOARD_TRACKS = ["cv", "placement"] as const;
export type BoardTrack = (typeof BOARD_TRACKS)[number];

/** "poster:<uuid>" (a CV's requirement poster) or "job:<uuid>" (a placement's job). */
export function requirementKey(kind: "poster" | "job", id: string): string {
  return `${kind}:${id}`;
}

/** Rows per track the board reads (a notice says when there were more). */
export const BOARD_LIMIT = 500;

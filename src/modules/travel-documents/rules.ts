/**
 * Travel documents checklist for workers (pure, client-safe): which mobilisations and CVs count as a journey being
 * prepared, which checklist items need the worker, progress over the required items, and the CV-track visa file
 * worked out from the documents already received. No data access here (tested in rules.test.ts).
 *
 * The lists are typed against the schema enums with `satisfies` instead of being imported, so this file pulls no
 * Drizzle code into client bundles; rules.test.ts keeps them in step with the schema and with the default
 * mobilisation checklist.
 */
import type { Tone } from "@/components/shared/tones";
import type { CandidateDocumentType } from "@/db/schema/candidates";
import type { CvSubmissionDocumentKind, CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { MobilisationChecklistStatus, MobilisationResponsibleParty, MobilisationStatus } from "@/db/schema/recruitment";

/** Keys of the standard checklist items (defaultMobilisationChecklist): translated by key in the worker's language. */
export const TRAVEL_ITEM_KEYS = [
  "passport_validity",
  "medical_fitness",
  "employment_visa",
  "emigration_clearance",
  "pre_departure_orientation",
  "employment_contract",
  "travel_ticket",
  "insurance",
] as const;
export type TravelItemKey = (typeof TRAVEL_ITEM_KEYS)[number];

export function isTravelItemKey(key: string | null | undefined): key is TravelItemKey {
  return !!key && (TRAVEL_ITEM_KEYS as readonly string[]).includes(key);
}

/**
 * Mobilisations shown on the travel page: everything except completed and cancelled. Departed and arrived stay, so
 * the worker can still open the visa and ticket copies.
 */
export const OPEN_MOBILISATION_STATUSES = [
  "not_started",
  "documents_pending",
  "medical",
  "visa_processing",
  "emigration_clearance",
  "travel_booked",
  "departed",
  "arrived",
  "on_hold",
] as const satisfies readonly MobilisationStatus[];

/** Whether the travel page lists this journey (links to the page only appear while it does). */
export function isOpenMobilisationStatus(status: MobilisationStatus): boolean {
  return (OPEN_MOBILISATION_STATUSES as readonly string[]).includes(status);
}

/** A trip still being prepared (the home card counts only these). */
export const PRE_DEPARTURE_STATUSES = [
  "not_started",
  "documents_pending",
  "medical",
  "visa_processing",
  "emigration_clearance",
  "travel_booked",
  "on_hold",
] as const satisfies readonly MobilisationStatus[];

export function isPreDepartureStatus(status: MobilisationStatus): boolean {
  return (PRE_DEPARTURE_STATUSES as readonly string[]).includes(status);
}

/** Badge tone of a journey's status: on hold stands out, departed and arrived are done, the rest are in progress. */
export function mobilisationTone(status: MobilisationStatus): Tone {
  if (status === "on_hold") return "warning";
  if (status === "departed" || status === "arrived" || status === "completed") return "success";
  if (status === "cancelled") return "neutral";
  return "brand";
}

/** CV stages at which the visa file is being put together. */
export const CV_TRAVEL_STATUSES = ["selected", "medical", "visa", "ticket"] as const satisfies readonly CvSubmissionStatus[];

export function isCvTravelStatus(status: CvSubmissionStatus): boolean {
  return (CV_TRAVEL_STATUSES as readonly string[]).includes(status);
}

/** The visa file needs these (one file each: a new upload replaces the previous one). */
export const CV_FILE_REQUIRED_KINDS = ["passport_cover", "passport_first_page", "passport_last_page", "photo"] as const satisfies readonly CvSubmissionDocumentKind[];

/** Sent when the worker has them. */
export const CV_FILE_HELPFUL_KINDS = ["certificate", "licence"] as const satisfies readonly CvSubmissionDocumentKind[];

/** Profile documents (candidate_documents) that matter for travel. */
export const TRAVEL_PROFILE_DOCUMENT_TYPES = [
  "passport",
  "photo",
  "education_certificate",
  "experience_letter",
  "police_clearance",
  "medical",
  "visa",
] as const satisfies readonly CandidateDocumentType[];

type ChecklistLike = { responsibleParty: MobilisationResponsibleParty; status: MobilisationChecklistStatus };

const DONE: readonly MobilisationChecklistStatus[] = ["verified", "not_applicable"];

/** The worker must act: their own item, not sent yet or returned to them. */
export function needsWorker(item: ChecklistLike): boolean {
  return item.responsibleParty === "candidate" && (item.status === "pending" || item.status === "rejected");
}

export type TravelProgress = { done: number; total: number; yourTurn: number; beingChecked: number };

/**
 * done / total: progress over the REQUIRED items (optional ones are "only if needed" and never hold the trip back);
 * done = verified or not applicable. yourTurn = all of the worker's own items still to send or to send again, and
 * beingChecked = all items sent and waiting, required or not: an optional item staff asked the worker for still shows
 * a Send button, so the page must not say that nothing is needed.
 */
export function travelProgress(items: readonly (ChecklistLike & { isRequired: boolean })[]): TravelProgress {
  const required = items.filter((i) => i.isRequired);
  return {
    done: required.filter((i) => DONE.includes(i.status)).length,
    total: required.length,
    yourTurn: items.filter(needsWorker).length,
    beingChecked: items.filter((i) => i.status === "submitted").length,
  };
}

const CHECKLIST_TONE: Record<MobilisationChecklistStatus, Tone> = {
  pending: "neutral",
  submitted: "info",
  verified: "success",
  not_applicable: "neutral",
  rejected: "danger",
};

export function checklistTone(status: MobilisationChecklistStatus): Tone {
  return CHECKLIST_TONE[status];
}

export type CvRequiredKind = (typeof CV_FILE_REQUIRED_KINDS)[number];
export type CvHelpfulKind = (typeof CV_FILE_HELPFUL_KINDS)[number];

export type CvTravelFile = {
  /** `receivedAt`: the latest upload of the kind (null when the caller passes kinds without dates). */
  required: { kind: CvRequiredKind; received: boolean; receivedAt: Date | null }[];
  helpful: { kind: CvHelpfulKind; count: number }[];
  done: number;
  total: number;
  complete: boolean;
};

/**
 * The CV-track visa file from the documents already received: each required kind received (latest date) or needed,
 * and how many certificates and licences arrived. A kind received twice counts once.
 */
export function cvTravelFile(documents: readonly { kind: CvSubmissionDocumentKind; receivedAt?: Date | null }[]): CvTravelFile {
  const latest = new Map<CvSubmissionDocumentKind, Date | null>();
  const counts = new Map<CvSubmissionDocumentKind, number>();
  for (const d of documents) {
    const seen = latest.get(d.kind) ?? null;
    const at = d.receivedAt ?? null;
    latest.set(d.kind, at && (!seen || at > seen) ? at : seen);
    counts.set(d.kind, (counts.get(d.kind) ?? 0) + 1);
  }
  const required = CV_FILE_REQUIRED_KINDS.map((kind) => ({ kind, received: counts.has(kind), receivedAt: latest.get(kind) ?? null }));
  const done = required.filter((r) => r.received).length;
  return {
    required,
    helpful: CV_FILE_HELPFUL_KINDS.map((kind) => ({ kind, count: counts.get(kind) ?? 0 })),
    done,
    total: required.length,
    complete: done === required.length,
  };
}

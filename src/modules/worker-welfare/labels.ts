/**
 * English labels and tones of worker insurance, PDOT and emergency cases (client-safe): Command Centre pages, staff
 * notifications. Worker-facing text lives in the worker-welfare i18n namespace instead.
 */
import type { Tone } from "@/components/shared/tones";
import type { EmergencyCaseKind, EmergencyCaseStatus, EmergencyUpdateKind, PdotStatus, WorkerInsuranceScheme } from "@/db/schema/worker-welfare";

export const INSURANCE_SCHEME_LABELS: Record<WorkerInsuranceScheme, string> = {
  pbby: "PBBY (Pravasi Bharatiya Bima Yojana)",
  other: "Another policy (employer's or private)",
};

export const PDOT_STATUS_LABELS: Record<PdotStatus, string> = {
  pending: "Not booked yet",
  booked: "Booked",
  attended: "Attended",
  not_needed: "Not needed (staff decided)",
};

export const PDOT_STATUS_TONE: Record<PdotStatus, Tone> = {
  pending: "warning",
  booked: "info",
  attended: "success",
  not_needed: "neutral",
};

export const EMERGENCY_KIND_LABELS: Record<EmergencyCaseKind, string> = {
  hospital: "In hospital",
  legal: "Legal problem",
  death: "Death and repatriation",
  missing: "Missing",
  other: "Other emergency",
};

export const EMERGENCY_KIND_TONE: Record<EmergencyCaseKind, Tone> = {
  hospital: "danger",
  legal: "warning",
  death: "danger",
  missing: "danger",
  other: "neutral",
};

export const EMERGENCY_STATUS_LABELS: Record<EmergencyCaseStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  closed: "Closed",
};

export const EMERGENCY_STATUS_TONE: Record<EmergencyCaseStatus, Tone> = {
  open: "danger",
  in_progress: "info",
  closed: "success",
};

export const EMERGENCY_UPDATE_LABELS: Record<EmergencyUpdateKind, string> = {
  note: "Note",
  step: "Checklist step",
  status: "Status",
  contact: "Contact made",
};

/** Policy state on cards and the list. */
export type PolicyState = "none" | "active" | "ending" | "ended";

export const POLICY_STATE_LABELS: Record<PolicyState, string> = {
  none: "No policy recorded",
  active: "Policy recorded",
  ending: "Policy ends soon",
  ended: "Policy ended",
};

export const POLICY_STATE_TONE: Record<PolicyState, Tone> = {
  none: "warning",
  active: "success",
  ending: "warning",
  ended: "danger",
};

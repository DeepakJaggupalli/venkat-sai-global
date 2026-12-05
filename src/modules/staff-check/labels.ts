import type { Tone } from "@/components/shared/tones";
import { STAFF_IDENTIFIER_KINDS, type StaffIdentifierKind } from "@/db/schema/staff-verifications";

import { STAFF_IDENTIFIER_LABELS } from "./rules";
import type { StaffVerificationState } from "./types";

/** Command Centre wording of "Verify our staff" (client-safe, English). */

export const STAFF_VERIFICATION_STATE_LABELS: Record<StaffVerificationState, string> = {
  shown: "Shown",
  hidden: "Hidden",
  not_active: "Not active staff",
};

export const STAFF_VERIFICATION_STATE_TONES: Record<StaffVerificationState, Tone> = {
  shown: "success",
  hidden: "neutral",
  not_active: "warning",
};

export const STAFF_VERIFICATION_STATE_HINTS: Record<StaffVerificationState, string> = {
  shown: "The public check confirms this person's name and role for the contacts below.",
  hidden: "Hidden: the public check answers \"Not found\" for these contacts. Show the person again when needed.",
  not_active: "The staff account is suspended, closed or no longer staff, so the public check answers \"Not found\". Remove the entry or reactivate the account.",
};

/** "2 phone numbers · 1 staff ID" (kinds with none are left out). */
export function confirmsSummary(counts: Record<StaffIdentifierKind, number>): string {
  const parts = STAFF_IDENTIFIER_KINDS.filter((k) => counts[k] > 0).map((k) => `${counts[k]} ${counts[k] === 1 ? STAFF_IDENTIFIER_LABELS[k].one : STAFF_IDENTIFIER_LABELS[k].many}`);
  return parts.length ? parts.join(" · ") : "No contacts";
}

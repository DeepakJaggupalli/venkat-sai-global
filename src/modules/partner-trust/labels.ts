import type { Tone } from "@/components/shared/tones";

import type { PartnerCheckState, PartnerReferralOutcome, ReferralFunnelStep } from "./rules";

/** Command Centre wording of "Sourcing partner trust" (client-safe, English). */

export const PARTNER_CHECK_STATE_LABELS: Record<PartnerCheckState | "none", string> = {
  shown: "Shown on the public check",
  hidden: "Hidden",
  not_verified: "Not a verified partner",
  none: "Not on the public check",
};

export const PARTNER_CHECK_STATE_TONES: Record<PartnerCheckState | "none", Tone> = {
  shown: "success",
  hidden: "neutral",
  not_verified: "warning",
  none: "neutral",
};

export const PARTNER_CHECK_STATE_HINTS: Record<PartnerCheckState | "none", string> = {
  shown: "Workers who type one of these contacts on the Verify our staff page see the public name and area below.",
  hidden: "Hidden: the public check answers \"Not found\" for these contacts. Show the partner again when needed.",
  not_verified: "The organisation is not a verified recruitment partner at the moment (suspended, expired or removed), so the public check answers \"Not found\". It is confirmed again once it is verified.",
  none: "Workers cannot check this partner on the Verify our staff page yet. Add the partner's official contacts, with the partner's agreement.",
};

export const PARTNER_REFERRAL_OUTCOME_LABELS: Record<PartnerReferralOutcome, string> = {
  submitted: "Waiting for our review",
  not_accepted: "Not accepted",
  withdrawn: "Withdrawn",
  applied: "Applied",
  interviewed: "Interviewed",
  not_selected: "Not selected",
  selected: "Selected",
  departed: "Departed",
};

export const PARTNER_REFERRAL_OUTCOME_TONES: Record<PartnerReferralOutcome, Tone> = {
  submitted: "info",
  not_accepted: "neutral",
  withdrawn: "neutral",
  applied: "info",
  interviewed: "brand",
  not_selected: "neutral",
  selected: "success",
  departed: "success",
};

export const REFERRAL_FUNNEL_LABELS: Record<ReferralFunnelStep, { label: string; hint: string }> = {
  referred: { label: "Referred", hint: "Submissions, not counting withdrawn ones" },
  applied: { label: "Applied", hint: "Accepted by us, so an application was made" },
  interviewed: { label: "Interviewed", hint: "Reached the interview stage or later" },
  selected: { label: "Selected", hint: "Placed with an employer" },
  departed: { label: "Departed", hint: "Travelled to the job" },
};

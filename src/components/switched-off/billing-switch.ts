import type { FeatureKey } from "@/config/features";
import type { OrgType } from "@/db/schema/_constants";

/** The portal Billing switch (Settings, Modules) for each organisation type (the Travel Agency Portal follows employer.billing). */
export const BILLING_SWITCH = {
  employer: "employer.billing",
  recruitment_partner: "partner.billing",
  institution: "institution.billing",
} as const satisfies Record<OrgType, FeatureKey>;

import type { ReactNode } from "react";

import type { FeatureKey } from "@/config/features";
import { featureOn } from "@/modules/settings/feature-gate";

/** Shows its children only while the feature is switched on in Settings, Modules (server components only). */
export async function IfFeature({ feature, children }: { feature: FeatureKey; children: ReactNode }) {
  return (await featureOn(feature)) ? children : null;
}

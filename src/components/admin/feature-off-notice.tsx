import { PowerOff } from "lucide-react";
import Link from "next/link";

import { FEATURES, type FeatureKey } from "@/config/features";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * Shown at the top of a Command Centre page when its feature is switched off: staff can still work on it, but
 * visitors and portal users do not see it. One click to the Modules page to switch it back on.
 */
export async function FeatureOffNotice({ feature }: { feature: FeatureKey }) {
  if (!(await featureOff(feature))) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm text-warning-strong" data-testid="feature-off-notice">
      <PowerOff aria-hidden="true" className="size-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <strong>{FEATURES[feature].name}</strong> is switched off. You can still work here, but people on the website and in the portals do not see it.
      </span>
      <Link href="/admin/settings/modules" className="font-semibold underline underline-offset-4">
        Switch it on in Modules
      </Link>
    </div>
  );
}

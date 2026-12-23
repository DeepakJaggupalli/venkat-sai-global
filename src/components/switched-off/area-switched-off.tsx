import { PowerOff } from "lucide-react";
import Link from "next/link";

import { featureShortName } from "@/config/feature-meta";
import type { FeatureKey } from "@/config/features";
import { SETTINGS } from "@/config/settings";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";

type Props = {
  feature: FeatureKey;
  /** Org portals (English): the portal home ("/employer", "/agency", "/recruiter", "/institution"). Leave out in the Command Centre. */
  portalHome?: string;
};

/**
 * Page body for a Command Centre area or an org portal page whose own switch (Settings, Modules) is off. Rendered by
 * the area's layout instead of its pages: no data is read and nothing is changed. Command Centre staff holding
 * settings.flags get a link to switch it back on; portal members see the "switched off" message from the settings and
 * a link to their portal home. Not the same as FeatureOffNotice (staff can still work on a page whose website or
 * portal part is off).
 */
export async function AreaSwitchedOff({ feature, portalHome }: Props) {
  const name = featureShortName(feature);
  const message = portalHome ? (await getSetting("features.off_message")).trim() || SETTINGS["features.off_message"].default : null;
  const canSwitch = portalHome ? false : staffCan(await getStaffContext(), "settings.flags");

  return (
    <div role="status" className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm text-warning-strong sm:p-5" data-testid="area-switched-off">
      <PowerOff aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 flex-1 space-y-2">
        <h1 className="font-heading text-base font-semibold">{name} is switched off</h1>
        {message ? <p>{message}</p> : null}
        <p>
          Nothing was deleted.{" "}
          {portalHome ? "Your records are kept and come back when it is switched on again." : "An owner can switch it back on in Settings, Modules."}
        </p>
        {portalHome ? (
          <Link href={portalHome} className="inline-block font-semibold underline underline-offset-4">
            Go to the portal home
          </Link>
        ) : canSwitch ? (
          <Link href="/admin/settings/modules" className="inline-block font-semibold underline underline-offset-4">
            Switch it on in Modules
          </Link>
        ) : null}
      </div>
    </div>
  );
}

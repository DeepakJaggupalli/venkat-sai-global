"use client";

import { ToggleSwitch } from "@/app/admin/settings/_components/toggle-switch";
import { setFlagEnabledAction } from "@/app/admin/settings/modules/actions";
import type { FeatureKey } from "@/config/features";

/** On/off for one job site's copy of the feed, through the audited Settings, Modules action (settings.flags). */
export function JobFeedSiteSwitch({ feature, label, checked, disabled }: { feature: FeatureKey; label: string; checked: boolean; disabled?: boolean }) {
  return <ToggleSwitch checked={checked} label={`${label} copy of the job feed`} disabled={disabled} action={(enabled) => setFlagEnabledAction({ key: feature, enabled })} testId={`job-feed-site-${feature}`} />;
}

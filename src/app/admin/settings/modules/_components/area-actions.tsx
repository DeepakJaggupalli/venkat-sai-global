import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { FEATURE_AREAS, featureDescendants, featureShortName, type FeatureAreaId } from "@/config/feature-meta";
import type { FeatureKey } from "@/config/features";

import { setAreaEnabledAction } from "../actions";
import type { FlagState } from "./flag-row";

function NameList({ keys }: { keys: readonly FeatureKey[] }) {
  return (
    <ul className="max-h-56 list-disc space-y-0.5 overflow-y-auto pl-5 text-sm text-foreground">
      {keys.map((k) => (
        <li key={k}>{featureShortName(k)}</li>
      ))}
    </ul>
  );
}

/** "Turn all on" / "Turn all off" for one area, each with a confirm dialog listing exactly what changes. */
export function AreaActions({ area, flags, byKey }: { area: FeatureAreaId; flags: readonly FlagState[]; byKey: Map<FeatureKey, FlagState> }) {
  const label = FEATURE_AREAS[area].label;
  const toOn = flags.filter((f) => !f.enabled).map((f) => f.key);
  const toOff = flags.filter((f) => f.enabled).map((f) => f.key);
  const inArea = new Set(flags.map((f) => f.key));
  const alsoStopping = [...new Set(toOff.flatMap(featureDescendants))].filter((k) => !inArea.has(k) && byKey.get(k)?.enabled);
  const hasPortal = toOff.some((k) => k.startsWith("portal."));

  return (
    <div className="flex flex-wrap gap-2">
      <ConfirmDialog
        trigger={
          <Button variant="outline" size="sm" disabled={!toOn.length}>
            Turn all on<span className="sr-only"> in {label}</span>
          </Button>
        }
        title={`Turn on every switch in ${label}?`}
        description="These switches will be turned on. Switches that need keys or an ID only work once those are set."
        confirmLabel="Turn all on"
        onConfirm={setAreaEnabledAction.bind(null, { area, enabled: true })}
      >
        <NameList keys={toOn} />
      </ConfirmDialog>
      <ConfirmDialog
        trigger={
          <Button variant="outline" size="sm" disabled={!toOff.length}>
            Turn all off<span className="sr-only"> in {label}</span>
          </Button>
        }
        title={`Turn off every switch in ${label}?`}
        description={
          hasPortal
            ? "Everyone using these portals loses access straight away. Their data is kept and returns when you switch them back on. These switches will be turned off:"
            : "These switches will be turned off. Data is kept and returns when you switch them back on:"
        }
        confirmLabel="Turn all off"
        variant="destructive"
        onConfirm={setAreaEnabledAction.bind(null, { area, enabled: false })}
      >
        <NameList keys={toOff} />
        {alsoStopping.length ? (
          <>
            <p className="text-sm text-muted-foreground">These switches in other areas need one of them and stop working too (their own switches stay as they are):</p>
            <NameList keys={alsoStopping} />
          </>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}

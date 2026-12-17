import Link from "next/link";
import { Settings2, SlidersHorizontal } from "lucide-react";

import { ActionForm } from "@/components/admin/action-form";
import { DateText } from "@/components/shared/date-text";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { FEATURE_META, featureChildren, featureDescendants, featureParents, featureShortName } from "@/config/feature-meta";
import type { FeatureKey } from "@/config/features";
import { PORTALS } from "@/db/schema/_constants";
import { humanize } from "@/lib/format";
import type { listFeatureFlags } from "@/modules/settings";

import { ToggleSwitch } from "../../_components/toggle-switch";
import { saveFlagRulesAction, toggleFlagAction } from "../actions";
import { CONTROL_LABELS, controlCount, type FeatureControls } from "../_lib/controls";

export type FlagState = Awaited<ReturnType<typeof listFeatureFlags>>[number];

export const PORTAL_LABELS: Record<string, string> = {
  public: "Public website",
  talent: "People Portal",
  employer: "Employer Portal",
  recruiter: "Partner Portal",
  institution: "Institution Portal",
  admin: "Command Centre",
};
const portalOptions = PORTALS.map((p) => ({ value: p, label: PORTAL_LABELS[p] ?? humanize(p) }));

type Rules = { portals?: string[]; orgIds?: string[]; staffOnly?: boolean };

function describeRules(rules: Rules): string[] {
  const out: string[] = [];
  if (rules.staffOnly) out.push("Staff only");
  if (rules.portals?.length) out.push(`Only in ${rules.portals.map((p) => PORTAL_LABELS[p] ?? p).join(", ")}`);
  if (rules.orgIds?.length) out.push(`Limited to ${rules.orgIds.length} organisation${rules.orgIds.length === 1 ? "" : "s"}`);
  return out;
}

export function joinNames(keys: readonly FeatureKey[]): string {
  return keys.map(featureShortName).join(", ");
}

function FlagLinks({ label, keys }: { label: string; keys: readonly FeatureKey[] }) {
  if (!keys.length) return null;
  return (
    <p className="text-xs text-muted-foreground">
      {label}{" "}
      {keys.map((k, i) => (
        <span key={k}>
          {i ? ", " : null}
          <a href={`#flag-${k}`} className="font-medium text-teal-strong underline-offset-2 hover:underline">
            {featureShortName(k)}
          </a>
        </span>
      ))}
    </p>
  );
}

function ControlsList({ controls }: { controls: FeatureControls }) {
  const total = controlCount(controls);
  if (!total) return null;
  return (
    <details className="text-xs">
      <summary className="w-fit cursor-pointer rounded font-medium text-teal-strong underline-offset-2 hover:underline">What it controls ({total})</summary>
      <dl className="mt-2 grid gap-3 sm:grid-cols-2">
        {CONTROL_LABELS.filter(({ key }) => controls[key].length).map(({ key, label }) => (
          <div key={key} className="min-w-0">
            <dt className="font-medium text-foreground">{label}</dt>
            <dd>
              <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                {controls[key].map((item) => (
                  <li key={item} className="break-words">
                    {key === "pages" ? <code>{item}</code> : item}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** One switch: plain description, state, who changed it, parents and children, what it controls, Rules and Settings. */
export function FlagRow({
  flag,
  byKey,
  controls,
  changedBy,
  canEdit,
  timeZone,
}: {
  flag: FlagState;
  byKey: Map<FeatureKey, FlagState>;
  controls: FeatureControls;
  changedBy: string | null;
  canEdit: boolean;
  timeZone: string;
}) {
  const meta = FEATURE_META[flag.key];
  const short = featureShortName(flag.key);
  const rules = (flag.rules ?? {}) as Rules;
  const ruleText = describeRules(rules);
  const parents = featureParents(flag.key);
  const offParents = parents.filter((p) => !byKey.get(p)?.effective);
  const stopping = featureDescendants(flag.key).filter((k) => byKey.get(k)?.enabled);
  const isPortal = flag.key.startsWith("portal.");
  const confirmParts = [
    isPortal ? "Everyone using this portal loses access straight away. Their data is kept and returns when you switch it back on." : "",
    stopping.length ? `These stop working while it is off: ${joinNames(stopping)}. Their own switches stay as they are.` : "",
  ].filter(Boolean);

  return (
    <li id={`flag-${flag.key}`} className="scroll-mt-24 px-5 py-4" data-testid={`flag-${flag.key}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <h3 className="font-medium text-foreground">{short}</h3>
          <p className="text-sm text-pretty text-muted-foreground">{meta.description}</p>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <code className="rounded bg-surface-subtle px-1 py-0.5">{flag.key}</code>
            {flag.isDefault ? (
              <span>Default setting</span>
            ) : flag.updatedAt ? (
              <span>
                Changed{changedBy ? ` by ${changedBy}` : ""} on <DateText value={flag.updatedAt} mode="datetime" timeZone={timeZone} />
              </span>
            ) : null}
            {flag.enabled && offParents.length ? (
              <StatusBadge tone="warning" size="sm">
                Off because {joinNames(offParents)} {offParents.length === 1 ? "is" : "are"} off
              </StatusBadge>
            ) : null}
            {ruleText.map((r) => (
              <StatusBadge key={r} tone="info" size="sm">
                {r}
              </StatusBadge>
            ))}
          </p>
          <FlagLinks label="Needs:" keys={parents} />
          <FlagLinks label="Switches that need this one:" keys={featureChildren(flag.key)} />
          <ControlsList controls={controls} />
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
          {meta.settingsHref ? (
            <Button asChild variant="ghost" size="sm">
              <Link href={meta.settingsHref}>
                <Settings2 aria-hidden className="size-4" /> Settings<span className="sr-only"> for {short}</span>
              </Link>
            </Button>
          ) : null}
          {canEdit ? (
            <ResponsiveDialog
              title={`Rules for ${flag.name}`}
              description="Rules narrow where an enabled feature applies. With no rules it applies everywhere."
              trigger={
                <Button variant="ghost" size="sm">
                  <SlidersHorizontal aria-hidden className="size-4" /> Rules<span className="sr-only"> for {short}</span>
                </Button>
              }
            >
              <ActionForm
                action={saveFlagRulesAction}
                hidden={{ key: flag.key }}
                fields={[
                  { name: "portals", label: "Only in these portals", kind: "multi", options: portalOptions, defaultValues: rules.portals ?? [], hint: "Leave empty for every portal." },
                  { name: "staffOnly", label: "Staff only (pilot with the Venkat Sai team first)", kind: "checkbox", defaultValue: rules.staffOnly === true },
                ]}
                submitLabel="Save rules"
              />
            </ResponsiveDialog>
          ) : null}
          <span className="w-8 text-right text-sm text-muted-foreground" aria-hidden>
            {flag.enabled ? "On" : "Off"}
          </span>
          <ToggleSwitch
            checked={flag.enabled}
            label={`${flag.name}: ${flag.enabled ? "on" : "off"}`}
            disabled={!canEdit}
            action={toggleFlagAction.bind(null, flag.key)}
            confirmOff={confirmParts.length ? { title: isPortal ? `Switch off the ${flag.name}?` : `Switch off ${short}?`, description: confirmParts.join(" ") } : undefined}
            testId={`toggle-${flag.key}`}
          />
        </div>
      </div>
    </li>
  );
}

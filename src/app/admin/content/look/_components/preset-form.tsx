"use client";

import "@/app/(public)/theme-presets.css";

import { useRouter } from "next/navigation";
import { useActionState, useId, useState } from "react";

import { FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import { StatusBadge } from "@/components/shared/status-badge";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { saveThemePresetAction } from "@/modules/site-look/actions";
import { formatRatio, presetChecks, presetSelectable, STANDARD_THEME_PRESET, THEME_PRESETS, type ThemePresetKey } from "@/modules/site-look/presets";

/**
 * The colour sets as radio cards. Each card draws its own samples (the `.theme-swatch-<key>` classes carry the same
 * values as the public site) and lists the contrast of every pairing the website uses, computed from the colours.
 * A set that fails a check cannot be chosen. Read-only without content.publish.
 */
export function PresetForm({ current, canChange }: { current: ThemePresetKey; canChange: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const router = useRouter();
  const [selected, setSelected] = useState<ThemePresetKey>(current);
  const [state, formAction] = useActionState(saveThemePresetAction, null);
  useActionToast(state, { onSuccess: () => router.refresh() });

  return (
    <form action={formAction} className="space-y-4" data-testid="site-look-preset-form">
      <FormErrorAlert state={state} />
      <fieldset disabled={!canChange}>
        <legend className="sr-only">Colour set for the public website</legend>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {THEME_PRESETS.map((preset) => {
            const id = `${uid}-${preset.key}`;
            const checks = presetChecks(preset);
            const selectable = presetSelectable(preset);
            return (
              <div key={preset.key} className={cn("rounded-lg border bg-card p-3", selected === preset.key ? "border-foreground" : "border-border")}>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="radio"
                    id={id}
                    name="preset"
                    value={preset.key}
                    checked={selected === preset.key}
                    onChange={() => setSelected(preset.key)}
                    disabled={!selectable}
                    aria-describedby={`${id}-checks`}
                    className="size-4 accent-foreground"
                  />
                  <Label htmlFor={id} className="font-semibold">
                    {preset.label}
                  </Label>
                  {current === preset.key ? (
                    <StatusBadge tone="success" size="sm">
                      In use
                    </StatusBadge>
                  ) : null}
                </div>

                {/* Samples only: the same words are in the contrast list below for screen readers. */}
                <div aria-hidden="true" className={cn("mt-3 space-y-2 rounded-md border border-border bg-white p-3", preset.key !== STANDARD_THEME_PRESET && `theme-swatch-${preset.key}`)}>
                  <p className="flex items-center gap-2 text-sm">
                    <span className="size-4 shrink-0 rounded-full bg-teal" />
                    <span className="font-semibold text-teal-strong underline underline-offset-4">A link on white</span>
                  </p>
                  <p className="rounded bg-teal-soft px-2 py-1 text-sm font-medium text-teal-strong">Text on the tint</p>
                  <p className="rounded bg-navy px-2 py-1 text-xs font-semibold tracking-wide text-[var(--pub-on-ink-accent)] uppercase">Label on black</p>
                </div>

                <ul id={`${id}-checks`} className="mt-3 space-y-1 text-xs" aria-label={`Contrast of ${preset.label}`}>
                  {checks.map((check) => (
                    <li key={check.label} className="flex justify-between gap-2">
                      <span className="text-muted-foreground">{check.label}</span>
                      <span className={cn("font-medium tabular-nums", check.passes ? "text-success-strong" : "text-warning-strong")}>
                        {formatRatio(check.ratio)} {check.passes ? "passes" : "below"} {formatRatio(check.min)}
                      </span>
                    </li>
                  ))}
                </ul>
                {preset.key === STANDARD_THEME_PRESET ? (
                  <p className="mt-2 text-xs text-muted-foreground">Today&apos;s colours, kept exactly as they are. The other sets can only be chosen when they pass every check.</p>
                ) : null}
              </div>
            );
          })}
        </div>
      </fieldset>
      {canChange ? <SubmitButton pendingLabel="Saving…">Save colours</SubmitButton> : null}
    </form>
  );
}

"use client";

import { Check } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { STEP_INDEX, WIZARD_STEPS, type WizardStepId } from "./steps";

/** One step of the form. Inactive steps are only hidden, so their fields stay in the posted FormData. */
export function StepPanel({ id, active, children }: { id: WizardStepId; active: boolean; children: ReactNode }) {
  const step = WIZARD_STEPS[STEP_INDEX[id]]!;
  return (
    <section data-step={id} hidden={!active} aria-labelledby={`step-${id}-heading`} className="space-y-6">
      <header className="space-y-1">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Step {STEP_INDEX[id] + 1} of {WIZARD_STEPS.length}
        </p>
        <h2 id={`step-${id}-heading`} data-step-heading tabIndex={-1} className="font-heading text-2xl font-bold tracking-tight text-foreground outline-none">
          {step.title}
        </h2>
        <p className="text-sm text-muted-foreground">{step.hint}</p>
      </header>
      {children}
    </section>
  );
}

/** A labelled checkbox posting `value` (default "true") under `name`. */
export function CheckOption({
  name,
  label,
  value = "true",
  checked,
  defaultChecked,
  onChange,
}: {
  name: string;
  label: string;
  value?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
}) {
  const id = `wiz-${name}-${value}`.replace(/[^a-z0-9-]/gi, "-");
  return (
    <div className="flex min-h-11 items-center gap-3 rounded-lg border border-border bg-background px-3 has-[:checked]:border-teal-strong has-[:checked]:bg-teal-soft">
      <input
        id={id}
        type="checkbox"
        name={name}
        value={value}
        checked={checked}
        defaultChecked={defaultChecked}
        onChange={onChange ? (e) => onChange(e.target.checked) : undefined}
        className="size-4 shrink-0 accent-[var(--color-navy)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />
      <label htmlFor={id} className="flex-1 py-2 text-sm leading-5">
        {label}
      </label>
    </div>
  );
}

/**
 * The step list. Steps already reached are buttons (going forward checks the current step first); the rest are
 * plain text. Phones see "Step 2 of 9" with a thin bar instead of the full list.
 */
export function StepList({
  current,
  furthest,
  withErrors,
  onSelect,
}: {
  current: WizardStepId;
  furthest: number;
  withErrors: ReadonlySet<WizardStepId>;
  onSelect: (id: WizardStepId) => void;
}) {
  const index = STEP_INDEX[current];
  return (
    <nav aria-label="Requirement steps" className="lg:sticky lg:top-24">
      <div className="space-y-2 lg:hidden">
        <p className="text-sm">
          <span className="text-muted-foreground">
            Step {index + 1} of {WIZARD_STEPS.length}:
          </span>{" "}
          <span className="font-semibold text-foreground">{WIZARD_STEPS[index]!.title}</span>
        </p>
        <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-border">
          <svg className="block h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 1">
            <rect width={((index + 1) / WIZARD_STEPS.length) * 100} height="1" className="fill-foreground" />
          </svg>
        </div>
      </div>
      <ol className="hidden space-y-0.5 lg:block">
        {WIZARD_STEPS.map((step, i) => {
          const state = i === index ? "current" : i <= furthest ? "reached" : "upcoming";
          const marker = (
            <span
              aria-hidden="true"
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full border text-[0.7rem] font-semibold tabular-nums",
                state === "current" && "border-foreground bg-foreground text-background",
                state === "reached" && "border-foreground text-foreground",
                state === "upcoming" && "border-border text-muted-foreground",
              )}
            >
              {state === "reached" && i < index ? <Check className="size-3" strokeWidth={3} /> : i + 1}
            </span>
          );
          const text = (
            <span className="min-w-0 flex-1">
              <span className={cn("block text-sm", state === "current" ? "font-semibold text-foreground" : state === "reached" ? "text-foreground" : "text-muted-foreground")}>
                {step.title}
              </span>
              {withErrors.has(step.id) ? <span className="block text-xs font-medium text-danger-strong">Needs a fix</span> : null}
            </span>
          );
          return (
            <li key={step.id} aria-current={state === "current" ? "step" : undefined}>
              {state === "upcoming" ? (
                <div className="flex items-center gap-3 rounded-lg px-2 py-2">
                  {marker}
                  {text}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelect(step.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-ring",
                    state === "current" && "bg-surface-subtle",
                  )}
                >
                  {marker}
                  {text}
                  {state === "current" ? <span className="sr-only"> (current step)</span> : null}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

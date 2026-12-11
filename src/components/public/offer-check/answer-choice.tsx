"use client";

import { useId } from "react";

/** Real radio buttons styled as pills: the ticked one is filled, keyboard focus is visible, the text says which is chosen. */
const PILL =
  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-white px-4 text-sm font-medium text-foreground transition-colors hover:border-[#c9cdd5] has-checked:border-foreground has-checked:bg-foreground has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring";

/**
 * One question of the offer checker as an accessible radio group (fieldset + legend, a hint by aria-describedby).
 * Used for the offer points (clear / unclear / missing) and the warning signs (yes / no / not sure).
 */
export function AnswerChoice<T extends string>({
  name,
  legend,
  hint,
  options,
  value,
  onChange,
  testId,
}: {
  name: string;
  legend: string;
  hint?: string;
  options: readonly { value: T; label: string }[];
  value: T | undefined;
  onChange: (value: T) => void;
  testId?: string;
}) {
  const id = useId();
  return (
    <fieldset className="space-y-2 border-b border-border py-4 last:border-b-0" aria-describedby={hint ? `${id}-hint` : undefined} data-testid={testId}>
      <legend className="text-base font-semibold text-foreground">{legend}</legend>
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2 pt-1">
        {options.map((option) => (
          <label key={option.value} className={PILL}>
            <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} className="sr-only" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

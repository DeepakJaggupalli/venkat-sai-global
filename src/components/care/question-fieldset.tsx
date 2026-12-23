/**
 * One yes / no question of a check-in: a fieldset with two large radio tiles (the look of the classic check-in form).
 * Required, so the browser asks for an answer before sending.
 */
export function YesNoFieldset({ name, legend, yes, no }: { name: string; legend: string; yes: string; no: string }) {
  return (
    <fieldset className="rounded-3xl border border-border bg-white p-5">
      <legend className="px-1 font-semibold text-foreground">{legend}</legend>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {(
          [
            ["yes", yes],
            ["no", no],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-border text-base font-semibold has-checked:border-teal has-checked:bg-teal-soft">
            <input type="radio" name={name} value={value} required className="size-4 accent-[var(--brand-teal)]" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

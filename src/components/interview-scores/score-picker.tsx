import { SCORE_LABELS, SCORE_VALUES } from "@/modules/interview-scores/constants";
import { scoreField } from "@/modules/interview-scores/rules";

type Props = {
  criterionKey: string;
  label: string;
  value: number | null;
  errors?: string[];
};

/**
 * One criterion's 1 to 5 radio group (the employer-feedback scale): the legend is the criterion, each option shows
 * its number and word, targets are large, and an error is announced and tied to the group. Posts as `score_<key>`.
 */
export function ScorePicker({ criterionKey, label, value, errors }: Props) {
  const name = scoreField(criterionKey);
  const errorId = `${name}-error`;
  const invalid = Boolean(errors?.length);
  return (
    <fieldset
      className="rounded-2xl border border-border bg-white p-4 aria-invalid:border-danger"
      data-field-name={name}
      aria-invalid={invalid || undefined}
      aria-describedby={invalid ? errorId : undefined}
      data-testid={`score-picker-${criterionKey}`}
    >
      <legend className="px-1 font-semibold text-foreground">{label}</legend>
      <div className="mt-2 grid grid-cols-5 gap-2">
        {SCORE_VALUES.map((n) => (
          <label
            key={n}
            className="flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border border-border text-sm has-checked:border-teal has-checked:bg-teal-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
          >
            <input type="radio" name={name} value={n} defaultChecked={value === n} className="sr-only" />
            <span className="text-lg font-bold tabular-nums">{n}</span>
            <span className="text-xs text-muted-foreground">{SCORE_LABELS[n]}</span>
          </label>
        ))}
      </div>
      {invalid ? (
        <p id={errorId} className="mt-2 text-sm font-medium text-danger-strong">
          {errors![0]}
        </p>
      ) : null}
    </fieldset>
  );
}

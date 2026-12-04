import { cn } from "@/lib/utils";

import type { ContractQuestionLabels } from "./labels";

/**
 * "Is your job and pay the same as your contract?" with Yes / No / Not sure and an optional comment. No hooks, so it
 * renders inside the client check-in form and the People Portal form alike. Posts `contractMatch` and
 * `contractComment` (see contractAnswerFields in src/modules/contract-checks/schemas.ts).
 */
export function ContractQuestion({ labels, required = false, idPrefix = "contract", className }: { labels: ContractQuestionLabels; required?: boolean; idPrefix?: string; className?: string }) {
  const hintId = `${idPrefix}-hint`;
  const commentId = `${idPrefix}-comment`;
  const options = [
    { value: "yes", label: labels.yes },
    { value: "no", label: labels.no },
    { value: "not_sure", label: labels.notSure },
  ] as const;
  return (
    <fieldset aria-describedby={hintId} className={cn("space-y-3 rounded-3xl border border-border bg-white p-5", className)} data-testid="contract-question">
      <legend className="px-1 font-semibold text-foreground">{labels.question}</legend>
      <p id={hintId} className="text-sm text-muted-foreground">
        {labels.hint}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {options.map((o) => (
          <label key={o.value} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-border px-3 py-2 text-center text-base font-semibold has-checked:border-teal has-checked:bg-teal-soft">
            <input type="radio" name="contractMatch" value={o.value} required={required} className="size-4 shrink-0 accent-[var(--brand-teal)]" />
            {o.label}
          </label>
        ))}
      </div>
      <div className="space-y-2">
        <label htmlFor={commentId} className="block font-medium text-foreground">
          {labels.comment}
        </label>
        <textarea id={commentId} name="contractComment" rows={2} maxLength={1000} placeholder={labels.commentPlaceholder} className="w-full rounded-xl border border-input px-3 py-2 text-base" />
      </div>
      <p className="text-sm text-muted-foreground">{labels.private}</p>
    </fieldset>
  );
}

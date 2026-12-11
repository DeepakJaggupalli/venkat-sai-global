import type { SalaryCheckAnswer } from "@/db/schema/salary-checks";
import { cn } from "@/lib/utils";

import type { SalaryQuestionLabels } from "./labels";

const ANSWERS = ["on_time", "late", "not_paid", "paid_less"] as const satisfies readonly SalaryCheckAnswer[];

/**
 * "Did you receive your full salary for <month> on time?" with four answers and an optional note. No hooks, so it
 * renders inside the worker's salary page form and the People Portal card alike. Posts `salaryAnswer` and
 * `salaryComment` (see src/modules/salary-checks/schemas.ts). Amounts are never asked for.
 */
export function SalaryQuestion({ labels, idPrefix = "salary", className }: { labels: SalaryQuestionLabels; idPrefix?: string; className?: string }) {
  const hintId = `${idPrefix}-hint`;
  const commentId = `${idPrefix}-comment`;
  const commentHintId = `${idPrefix}-comment-hint`;
  return (
    <fieldset aria-describedby={hintId} className={cn("space-y-3 rounded-3xl border border-border bg-white p-5", className)} data-testid="salary-question">
      <legend className="px-1 font-semibold text-foreground">{labels.question}</legend>
      <p id={hintId} className="text-sm text-muted-foreground">
        {labels.hint}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {ANSWERS.map((value) => (
          <label key={value} className="flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl border border-border px-3 py-2 text-base font-semibold has-checked:border-teal has-checked:bg-teal-soft">
            <input type="radio" name="salaryAnswer" value={value} required className="size-4 shrink-0 accent-[var(--brand-teal)]" />
            {labels.answers[value]}
          </label>
        ))}
      </div>
      <div className="space-y-2">
        <label htmlFor={commentId} className="block font-medium text-foreground">
          {labels.comment}
        </label>
        <p id={commentHintId} className="text-sm text-muted-foreground">
          {labels.commentHint}
        </p>
        <textarea id={commentId} name="salaryComment" rows={2} maxLength={500} aria-describedby={commentHintId} className="w-full rounded-xl border border-input px-3 py-2 text-base" />
      </div>
      <p className="text-sm text-muted-foreground">{labels.private}</p>
    </fieldset>
  );
}

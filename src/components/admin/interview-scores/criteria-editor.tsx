"use client";

import { ArrowDown, ArrowUp, Lock, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

import { fieldErrorsFor, FormErrorAlert, SubmitButton } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Button } from "@/components/ui/button";
import type { InterviewScoreCriterion } from "@/db/schema/interview-scores";
import { saveCriteriaAction } from "@/modules/interview-scores/actions";
import { CRITERIA_LIBRARY, MAX_CRITERIA, SCORE_LIMITS } from "@/modules/interview-scores/constants";
import { nextCustomKey } from "@/modules/interview-scores/rules";

type Props = {
  slotId: string;
  /** The sheet's criteria, or the ones a new sheet starts from. */
  initial: readonly InterviewScoreCriterion[];
  /** True once anyone on the sheet has a score: the list is shown, not edited. */
  locked: boolean;
  /** No sheet yet: the button says "Set up score sheet". */
  isNew: boolean;
  /** A cancelled day cannot change. */
  disabled: boolean;
};

const isLibrary = (key: string) => CRITERIA_LIBRARY.some((c) => c.key === key);

/**
 * What the employer scores: tick criteria from the library, add up to three of your own (no phone numbers or emails:
 * the employer reads them) and put them in order. Frozen once anyone is scored, so results stay comparable.
 */
export function CriteriaEditor({ slotId, initial, locked, isNew, disabled }: Props) {
  const router = useRouter();
  const id = useId();
  const [list, setList] = useState<InterviewScoreCriterion[]>(() => initial.map((c) => ({ ...c })));
  const [state, formAction] = useActionState(saveCriteriaAction, null);
  const handled = useRef<typeof state>(null);

  useEffect(() => {
    if (!state?.ok || handled.current === state) return;
    handled.current = state;
    if (state.message) toast.success(state.message);
    router.refresh();
  }, [state, router]);

  if (locked || disabled) {
    return (
      <div className="space-y-3" data-testid="criteria-locked">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-foreground">
          {initial.map((c) => (
            <li key={c.key}>{c.label}</li>
          ))}
        </ol>
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {disabled ? "This interview day was cancelled, so the criteria cannot change." : "Scores were saved on this sheet, so the criteria cannot change. Results stay comparable that way."}
        </p>
      </div>
    );
  }

  const toggle = (key: string, on: boolean) => {
    const library = CRITERIA_LIBRARY.find((c) => c.key === key)!;
    setList((prev) => (on ? [...prev, { ...library }] : prev.filter((c) => c.key !== key)));
  };
  const move = (index: number, by: -1 | 1) =>
    setList((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item!);
      return next;
    });
  const rename = (key: string, label: string) => setList((prev) => prev.map((c) => (c.key === key ? { ...c, label } : c)));
  const addCustom = () => {
    const key = nextCustomKey(list);
    if (key) setList((prev) => [...prev, { key, label: "" }]);
  };
  const canAdd = nextCustomKey(list) !== null && list.length < MAX_CRITERIA;
  const errors = fieldErrorsFor(state, "criteria");

  return (
    <form action={formAction} onResetCapture={keepFormValues} className="space-y-4" data-testid="criteria-editor">
      <input type="hidden" name="slotId" value={slotId} />
      <input type="hidden" name="criteria:json" value={JSON.stringify(list.map((c) => ({ key: c.key, label: c.label })))} />
      <FormErrorAlert state={state} />

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-foreground">From the list</legend>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {CRITERIA_LIBRARY.map((c) => (
            <label key={c.key} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm has-checked:border-teal has-checked:bg-teal-soft">
              <input type="checkbox" checked={list.some((l) => l.key === c.key)} onChange={(e) => toggle(c.key, e.target.checked)} className="size-4 accent-[var(--brand-teal)]" data-testid={`criterion-${c.key}`} />
              {c.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-2">
        <h3 id={`${id}-order`} className="text-sm font-medium text-foreground">
          On the sheet, in this order ({list.length} of {MAX_CRITERIA})
        </h3>
        {list.length ? (
          <ol className="space-y-2" aria-labelledby={`${id}-order`} data-testid="criteria-order">
            {list.map((c, i) => (
              <li key={c.key} className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-white px-3 py-2">
                <span className="w-6 text-sm tabular-nums text-muted-foreground">{i + 1}.</span>
                {isLibrary(c.key) ? (
                  <span className="min-w-0 flex-1 text-sm text-foreground">{c.label}</span>
                ) : (
                  <span className="min-w-0 flex-1">
                    <label htmlFor={`${id}-${c.key}`} className="sr-only">
                      Your own criterion {i + 1}
                    </label>
                    <input
                      id={`${id}-${c.key}`}
                      value={c.label}
                      onChange={(e) => rename(c.key, e.target.value)}
                      maxLength={SCORE_LIMITS.criterionLabel}
                      placeholder="e.g. Reads drawings"
                      className="h-10 w-full rounded-md border border-input px-2 text-sm"
                      data-testid={`criterion-label-${c.key}`}
                    />
                  </span>
                )}
                <span className="flex gap-1">
                  <Button type="button" variant="ghost" size="icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${c.label || "this criterion"} up`}>
                    <ArrowUp aria-hidden="true" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={`Move ${c.label || "this criterion"} down`}>
                    <ArrowDown aria-hidden="true" />
                  </Button>
                  {isLibrary(c.key) ? null : (
                    <Button type="button" variant="ghost" size="icon" onClick={() => setList((prev) => prev.filter((l) => l.key !== c.key))} aria-label={`Remove ${c.label || "this criterion"}`}>
                      <Trash2 aria-hidden="true" />
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">Choose at least one thing to score.</p>
        )}
        {errors ? (
          <ul className="list-disc space-y-1 pl-5 text-sm font-medium text-danger-strong" data-testid="criteria-errors">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        ) : null}
        {canAdd ? (
          <Button type="button" variant="outline" size="sm" onClick={addCustom} data-testid="criterion-add-custom">
            <Plus aria-hidden="true" />
            Add your own criterion
          </Button>
        ) : null}
        <p className="text-xs text-muted-foreground">Up to 3 of your own, {SCORE_LIMITS.criterionLabel} characters each. The employer reads them: no phone numbers or emails.</p>
      </div>

      <SubmitButton pendingLabel="Saving…" data-testid="criteria-save">
        {isNew ? "Set up score sheet" : "Save criteria"}
      </SubmitButton>
    </form>
  );
}

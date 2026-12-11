"use client";

import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef } from "react";

import { fieldErrorsFor, FormErrorAlert, SubmitButton } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import type { SlotBookingOutcome } from "@/db/schema/bookings";
import type { InterviewScoreCriterion } from "@/db/schema/interview-scores";
import type { ActionResult, ActionState } from "@/lib/actions";
import { DECISION_LABELS, DECISION_VALUES, SCORE_LIMITS, SCALE_HINT } from "@/modules/interview-scores/constants";
import { candidateLabel, scoreField } from "@/modules/interview-scores/rules";
import type { ScoreSaveResult } from "@/modules/interview-scores/schemas";

import { ScorePicker } from "./score-picker";

export type ScoreFormPerson = {
  number: number;
  name: string;
  trade: string;
  tokenNumber: number | null;
  scores: Record<string, number>;
  decision: SlotBookingOutcome | null;
  note: string | null;
  interviewerName: string | null;
  /** ISO time of the last save (the optimistic check), or null. */
  scoredAt: string | null;
};

type Props = {
  action: (prev: ActionState<ScoreSaveResult>, formData: FormData) => Promise<ActionResult<ScoreSaveResult>>;
  /** The credential or target of the save: `{ token }` for the link, `{ sheetId }` for the portal and staff. */
  hidden: Record<string, string>;
  criteria: readonly InterviewScoreCriterion[];
  person: ScoreFormPerson;
  /** The link asks for the interviewer's name; the portal and staff fall back to the account name. */
  nameRequired: boolean;
  /** Staff typing in a paper sheet: the name field asks for the interviewer written on the sheet, not the person typing. */
  paperSheet?: boolean;
  /** The list page and the base of each person's page (`${personBase}/<number>`); without them no "Save and next". */
  listHref?: string;
  personBase?: string;
  /** The staff dialog closes after a save (and shows the success message itself, since this form goes with it). */
  onSaved?: (message: string | undefined) => void;
};

const fieldClass = "w-full rounded-xl border border-input bg-white px-3 text-base aria-invalid:border-danger";

/**
 * One person's score sheet, used by the employer's link, the Employer Portal and staff typing in a paper sheet: a 1 to
 * 5 group per criterion, the decision (Selected / Hold / Not selected, or not decided yet), a short note and who scored.
 * "Save and next" opens the next person. The last save time travels with the form, so a save over someone else's newer
 * save is refused with a clear message instead of overwriting it. What was typed stays after an error.
 */
export function ScoreSheetForm({ action, hidden, criteria, person, nameRequired, paperSheet = false, listHref, personBase, onSaved }: Props) {
  const router = useRouter();
  const id = useId();
  const [state, formAction] = useActionState(action, null);
  const handled = useRef<typeof state>(null);
  const expectedScoredAt = state?.ok && state.data ? state.data.scoredAt : person.scoredAt;
  const nameLabel = paperSheet ? "Interviewer's name on the sheet" : "Your name";

  useEffect(() => {
    if (!state?.ok || handled.current === state) return;
    handled.current = state;
    const goTo = state.data?.goTo;
    if (goTo === "list" && listHref) router.push(listHref);
    else if (typeof goTo === "number" && personBase) router.push(`${personBase}/${goTo}`);
    else {
      router.refresh();
      onSaved?.(state.message);
    }
  }, [state, router, listHref, personBase, onSaved]);

  const labels: Record<string, string> = Object.fromEntries(criteria.map((c) => [scoreField(c.key), c.label]));
  labels.decision = "Decision";
  labels.note = "Note";
  labels.interviewerName = nameLabel;
  const decisionErrors = fieldErrorsFor(state, "decision");
  const noteErrors = fieldErrorsFor(state, "note");
  const nameErrors = fieldErrorsFor(state, "interviewerName");

  return (
    <form action={formAction} onResetCapture={keepFormValues} className="space-y-5" data-testid="score-sheet-form" noValidate>
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <input type="hidden" name="number" value={person.number} />
      <input type="hidden" name="expectedScoredAt" value={expectedScoredAt ?? ""} />

      <FormErrorAlert state={state} fieldLabels={labels} showSummary />
      {state?.ok && state.message && state.data?.goTo === null ? (
        <p className="flex items-center gap-2 rounded-2xl bg-success-soft p-4 font-semibold text-success-strong" role="status" data-testid="score-saved">
          <CheckCircle2 aria-hidden="true" className="size-5 shrink-0" />
          {state.message}
        </p>
      ) : null}

      <p className="text-sm text-muted-foreground">{SCALE_HINT} Give every score before you choose a decision.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {criteria.map((c) => (
          <ScorePicker key={c.key} criterionKey={c.key} label={c.label} value={person.scores[c.key] ?? null} errors={fieldErrorsFor(state, scoreField(c.key))} />
        ))}
      </div>

      <fieldset
        className="rounded-2xl border border-border bg-white p-4 aria-invalid:border-danger"
        data-field-name="decision"
        aria-invalid={decisionErrors ? true : undefined}
        aria-describedby={decisionErrors ? `${id}-decision-error` : undefined}
      >
        <legend className="px-1 font-semibold text-foreground">Decision for {candidateLabel(person.number)}</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-4">
          {[...DECISION_VALUES, null].map((value) => (
            <label
              key={value ?? "none"}
              className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border border-border px-3 text-sm font-medium has-checked:border-teal has-checked:bg-teal-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
            >
              <input type="radio" name="decision" value={value ?? ""} defaultChecked={person.decision === value} className="size-4 accent-[var(--brand-teal)]" />
              {value ? DECISION_LABELS[value] : "Not decided yet"}
            </label>
          ))}
        </div>
        {decisionErrors ? (
          <p id={`${id}-decision-error`} className="mt-2 text-sm font-medium text-danger-strong">
            {decisionErrors[0]}
          </p>
        ) : null}
      </fieldset>

      <div className="grid gap-4 rounded-2xl border border-border bg-white p-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-1" data-field-name="note">
          <label htmlFor={`${id}-note`} className="text-sm font-medium text-foreground">
            Note (optional)
          </label>
          <textarea
            id={`${id}-note`}
            name="note"
            rows={3}
            maxLength={SCORE_LIMITS.note}
            defaultValue={person.note ?? ""}
            aria-invalid={noteErrors ? true : undefined}
            aria-describedby={`${id}-note-hint${noteErrors ? ` ${id}-note-error` : ""}`}
            className={`${fieldClass} py-2`}
          />
          <p id={`${id}-note-hint`} className="text-xs text-muted-foreground">
            Up to {SCORE_LIMITS.note} characters. Only Venkat Sai Global staff read it, never the worker.
          </p>
          {noteErrors ? (
            <p id={`${id}-note-error`} className="text-sm font-medium text-danger-strong">
              {noteErrors[0]}
            </p>
          ) : null}
        </div>
        <div className="space-y-1" data-field-name="interviewerName">
          <label htmlFor={`${id}-name`} className="text-sm font-medium text-foreground">
            {nameLabel}
            {nameRequired ? null : " (optional)"}
          </label>
          <input
            id={`${id}-name`}
            name="interviewerName"
            maxLength={SCORE_LIMITS.interviewer}
            defaultValue={person.interviewerName ?? ""}
            autoComplete={paperSheet ? "off" : "name"}
            required={nameRequired}
            aria-required={nameRequired || undefined}
            aria-invalid={nameErrors ? true : undefined}
            aria-describedby={nameErrors ? `${id}-name-error` : undefined}
            className={`${fieldClass} h-11`}
          />
          {nameErrors ? (
            <p id={`${id}-name-error`} className="text-sm font-medium text-danger-strong">
              {nameErrors[0]}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton size="lg" name="next" value="" pendingLabel="Saving…" data-testid="score-save">
          Save
        </SubmitButton>
        {personBase && listHref ? (
          <SubmitButton size="lg" variant="outline" name="next" value="1" pendingLabel="Saving…" data-testid="score-save-next">
            Save and next
          </SubmitButton>
        ) : null}
        {listHref ? (
          <Link href={listHref} className="inline-flex min-h-11 items-center text-sm font-medium text-teal-strong underline underline-offset-4">
            Back to the list
          </Link>
        ) : null}
      </div>
    </form>
  );
}
